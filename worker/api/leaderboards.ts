/**
 * All-time leaderboards (@monkeytype/contracts leaderboards paths,
 * /api/leaderboards): public, read only. A board is one language and test
 * length, ranked by personal bests set with the plain settings (no
 * punctuation or numbers, normal difficulty, no lazy mode but in pinyin),
 * each user's best one. Personal bests come only from results that passed
 * the server's checks (results.ts); banned users are left out. English as
 * upstream, and Chinese and pinyin.
 */
import { type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { createDb, type Db } from "./auth";
import { CONFIGURATION } from "./configuration";
import { type AppEnv, ApiError, jsonQuery, requireUser } from "./common";

export const LEADERBOARD_LANGUAGES = [
  "english",
  "chinese_simplified",
  "pinyin",
] as const;
export const LEADERBOARD_MODE2 = ["15", "60"] as const;
/** Boards that take lazy mode too: pinyin is typed without tones by default
 * (the app turns lazy mode on for it), so most of its results are lazy. */
export const LAZY_MODE_LANGUAGES = ["pinyin"] as const;

type Board = {
  language: (typeof LEADERBOARD_LANGUAGES)[number];
  mode2: (typeof LEADERBOARD_MODE2)[number];
};

const BoardSchema = z.object({
  language: z.enum(LEADERBOARD_LANGUAGES),
  mode: z.literal("time"),
  mode2: z.enum(LEADERBOARD_MODE2),
});

const PageSchema = z.object({
  /** 0-based */
  page: z.coerce.number().int().min(0).max(100_000).default(0),
  pageSize: z.coerce.number().int().min(10).max(200).default(50),
});

type EntryRow = {
  user_id: string;
  name: string;
  wpm: number;
  acc: number;
  raw: number;
  consistency: number;
  timestamp: number;
  is_premium: number;
};

export type LeaderboardEntry = {
  uid: string;
  name: string;
  wpm: number;
  acc: number;
  raw: number;
  consistency: number;
  timestamp: number;
  rank: number;
  isPremium?: true;
};

/**
 * The boards' entries, one per user and board (their best: a pinyin typist
 * can have a lazy and a non-lazy personal best): `filter` narrows them (one
 * board, the mode2s and languages to rank across). Users with less typing
 * time than the site's minimum are left out: typing time as their profile
 * shows it (getTypingStats: time away from the keyboard doesn't count).
 */
function boardEntries(filter: SQL): SQL {
  const minTime = CONFIGURATION.leaderboards.minTimeTyping;
  return sql`select * from (
      select pb.user_id, u.username as name, pb.mode2, pb.language,
        pb.wpm, pb.acc, pb.raw, pb.consistency, pb.timestamp,
        exists (select 1 from subscriptions s where s.user_id = pb.user_id
          and s.status in ('active', 'trialing')
          and (s.current_period_end is null
            or s.current_period_end >= ${Date.now()})) as is_premium,
        row_number() over (partition by pb.user_id, pb.mode2, pb.language
          order by pb.wpm desc, pb.acc desc, pb.timestamp asc) as best
      from personal_bests pb join users u on u.id = pb.user_id
      where pb.mode = 'time' and pb.punctuation = 0 and pb.numbers = 0
        and pb.difficulty = 'normal' and u.banned = 0
        and (pb.lazy_mode = 0 or pb.language in (select value
          from json_each(${JSON.stringify(LAZY_MODE_LANGUAGES)})))
        and ${filter}
        and (${minTime} = 0 or (select coalesce(sum(r.test_duration
            + coalesce(r.data_json ->> '$.incompleteTestSeconds', 0)
            - coalesce(r.data_json ->> '$.afkDuration', 0)), 0)
          from results r where r.user_id = pb.user_id) >= ${minTime})
    ) where best = 1`;
}

const oneBoard = (board: Board): SQL =>
  sql`pb.mode2 = ${board.mode2} and pb.language = ${board.language}`;

/** Total: exact ties go by user id, so a page's ranks and findRanks agree. */
const RANKING = sql`order by wpm desc, acc desc, timestamp asc, user_id asc`;

function toEntry(row: EntryRow, rank: number): LeaderboardEntry {
  return {
    uid: row.user_id,
    name: row.name,
    wpm: row.wpm,
    acc: row.acc,
    raw: row.raw,
    consistency: row.consistency,
    timestamp: row.timestamp,
    rank,
    ...(row.is_premium === 1 ? { isPremium: true as const } : {}),
  };
}

/** A page of a board, and how many are on it. */
export async function getLeaderboard(
  db: Db,
  board: Board,
  page: number,
  pageSize: number,
): Promise<{ count: number; entries: LeaderboardEntry[] }> {
  const entries = boardEntries(oneBoard(board));
  const [total, rows] = await Promise.all([
    db.get<{ count: number }>(sql`select count(*) as count from (${entries})`),
    db.all<EntryRow>(
      sql`select * from (${entries}) ${RANKING}
        limit ${pageSize} offset ${page * pageSize}`,
    ),
  ]);
  return {
    count: total?.count ?? 0,
    entries: rows.map((row, i) => toEntry(row, page * pageSize + i + 1)),
  };
}

type RankRow = EntryRow & {
  mode2: string;
  language: string;
  rank: number;
  count: number;
};

/** Where the user is on the boards `filter` picks, each with its size. One
 * query: each board ranked, then the user's rows. */
async function findRanks(
  db: Db,
  userId: string,
  filter: SQL,
): Promise<RankRow[]> {
  return db.all<RankRow>(
    sql`select * from (
        select *,
          row_number() over (partition by mode2, language ${RANKING}) as rank,
          count(*) over (partition by mode2, language) as count
        from (${boardEntries(filter)})
      ) where user_id = ${userId}`,
  );
}

/** The user's entry on a board, or null when they're not on it. */
export async function getRank(
  db: Db,
  userId: string,
  board: Board,
): Promise<(LeaderboardEntry & { count: number }) | null> {
  const [row] = await findRanks(db, userId, oneBoard(board));
  return row === undefined
    ? null
    : { ...toEntry(row, row.rank), count: row.count };
}

/**
 * The user's ranks on every board (`allTimeLbs` of the user and their
 * profile): mode2 -> language -> rank and board size.
 */
export async function getAllTimeRanks(
  db: Db,
  userId: string,
): Promise<{
  time: Record<string, Record<string, { rank: number; count: number }>>;
}> {
  const rows = await findRanks(
    db,
    userId,
    sql`pb.mode2 in (select value from json_each(${JSON.stringify(LEADERBOARD_MODE2)}))
      and pb.language in (select value from json_each(${JSON.stringify(LEADERBOARD_LANGUAGES)}))`,
  );
  const time: Record<
    string,
    Record<string, { rank: number; count: number }>
  > = {};
  for (const row of rows) {
    (time[row.mode2] ??= {})[row.language] = {
      rank: row.rank,
      count: row.count,
    };
  }
  return { time };
}

function parseBoard(query: Record<string, string | undefined>): Board {
  const board = BoardSchema.safeParse(query);
  if (!board.success) throw new ApiError(404, "没有这个排行榜");
  return board.data;
}

export const leaderboardsRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const query = jsonQuery(c);
    const board = parseBoard(query);
    const paging = PageSchema.safeParse(query);
    if (!paging.success) throw new ApiError(422, "分页参数错误");
    const { page, pageSize } = paging.data;
    const { count, entries } = await getLeaderboard(
      createDb(c.env),
      board,
      page,
      pageSize,
    );
    return c.json({
      message: "Leaderboard retrieved",
      data: { count, pageSize, entries },
    });
  })
  .get("/rank", async (c) => {
    const board = parseBoard(jsonQuery(c));
    const user = await requireUser(c);
    const entry = await getRank(createDb(c.env), user.id, board);
    return c.json({ message: "Rank retrieved", data: entry });
  });
