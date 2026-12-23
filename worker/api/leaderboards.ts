/**
 * Leaderboards (@monkeytype/contracts leaderboards paths,
 * /api/leaderboards): public, read only. A board is one language and test
 * length over a period (`period`: the last 7 days, which the site shows
 * first, or all time), ranked by each user's best result with the plain
 * settings (no punctuation or numbers, normal difficulty, no lazy mode but
 * in pinyin). Only results that may be a personal best and passed the
 * server's checks (results.ts) count; banned users are left out. English as
 * upstream, and Chinese and pinyin.
 */
import { type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { createDb, type Db } from "./auth";
import { CONFIGURATION } from "./configuration";
import {
  type AppEnv,
  ApiError,
  jsonQuery,
  premiumSql,
  requireUser,
} from "./common";

export const LEADERBOARD_LANGUAGES = [
  "english",
  "chinese_simplified",
  "pinyin",
] as const;
export const LEADERBOARD_MODE2 = ["15", "60"] as const;
/** The contract's LeaderboardPeriod (packages/schemas). */
const LEADERBOARD_PERIODS = ["last7Days", "allTime"] as const;
type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];
/** Boards that take lazy mode too: pinyin is typed without tones by default
 * (the app turns lazy mode on for it), so most of its results are lazy. */
export const LAZY_MODE_LANGUAGES = ["pinyin"] as const;

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

type Board = {
  language: (typeof LEADERBOARD_LANGUAGES)[number];
  mode2: (typeof LEADERBOARD_MODE2)[number];
  period: LeaderboardPeriod;
};

const BoardSchema = z.object({
  language: z.enum(LEADERBOARD_LANGUAGES),
  mode: z.literal("time"),
  mode2: z.enum(LEADERBOARD_MODE2),
  period: z.enum(LEADERBOARD_PERIODS).default("allTime"),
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
 * What a period's boards rank, as `r`: the personal bests of all time, or
 * the last 7 days' results that may be one (someone's best of the week needn't
 * be their personal best).
 */
function periodSource(
  period: LeaderboardPeriod,
  now: number,
): { table: SQL; raw: SQL; filter: SQL } {
  return period === "allTime"
    ? { table: sql`personal_bests`, raw: sql`r.raw`, filter: sql`true` }
    : {
        table: sql`results`,
        raw: sql`r.raw_wpm`,
        filter: sql`r.pb_eligible = 1 and r.flagged = 0
          and r.timestamp >= ${now - SEVEN_DAYS_MS}`,
      };
}

/**
 * A period's entries, one per user and board (their best: a pinyin typist
 * can have a lazy and a non-lazy one): `filter` narrows them (one
 * board, the mode2s and languages to rank across). Users with less typing
 * time than the site's minimum are left out: all their typing time, as their
 * profile shows it (getTypingStats: time away from the keyboard doesn't
 * count). It's summed once a user, after their best is picked.
 */
function boardEntries(period: LeaderboardPeriod, filter: SQL): SQL {
  const now = Date.now();
  const source = periodSource(period, now);
  const minTime = CONFIGURATION.leaderboards.minTimeTyping;
  return sql`select best.*, ${premiumSql(sql`best.user_id`, now)} as is_premium
    from (
      select r.user_id, u.username as name, r.mode2, r.language,
        r.wpm, r.acc, ${source.raw} as raw, r.consistency, r.timestamp,
        row_number() over (partition by r.user_id, r.mode2, r.language
          order by r.wpm desc, r.acc desc, r.timestamp asc) as nth
      from ${source.table} r join users u on u.id = r.user_id
      where r.mode = 'time' and r.punctuation = 0 and r.numbers = 0
        and r.difficulty = 'normal' and u.banned = 0
        and ${source.filter}
        and (r.lazy_mode = 0 or r.language in (select value
          from json_each(${JSON.stringify(LAZY_MODE_LANGUAGES)})))
        and ${filter}
    ) best
    where best.nth = 1
      and (${minTime} = 0 or (select coalesce(sum(t.test_duration
          + coalesce(t.data_json ->> '$.incompleteTestSeconds', 0)
          - coalesce(t.data_json ->> '$.afkDuration', 0)), 0)
        from results t where t.user_id = best.user_id) >= ${minTime})`;
}

const oneBoard = (board: Board): SQL =>
  sql`r.mode2 = ${board.mode2} and r.language = ${board.language}`;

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
  const entries = boardEntries(board.period, oneBoard(board));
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

/** Where the user is on the period's boards `filter` picks, each with its size. One
 * query: each board ranked, then the user's rows. */
async function findRanks(
  db: Db,
  userId: string,
  period: LeaderboardPeriod,
  filter: SQL,
): Promise<RankRow[]> {
  return db.all<RankRow>(
    sql`select * from (
        select *,
          row_number() over (partition by mode2, language ${RANKING}) as rank,
          count(*) over (partition by mode2, language) as count
        from (${boardEntries(period, filter)})
      ) where user_id = ${userId}`,
  );
}

/** The user's entry on a board, or null when they're not on it. */
export async function getRank(
  db: Db,
  userId: string,
  board: Board,
): Promise<(LeaderboardEntry & { count: number }) | null> {
  const [row] = await findRanks(db, userId, board.period, oneBoard(board));
  return row === undefined
    ? null
    : { ...toEntry(row, row.rank), count: row.count };
}

/**
 * The user's ranks on every board of a period (`allTimeLbs` and
 * `last7DaysLbs` of the user and their profile): mode2 -> language -> rank and board size.
 */
export async function getBoardRanks(
  db: Db,
  userId: string,
  period: LeaderboardPeriod,
): Promise<{
  time: Record<string, Record<string, { rank: number; count: number }>>;
}> {
  const rows = await findRanks(
    db,
    userId,
    period,
    sql`r.mode2 in (select value from json_each(${JSON.stringify(LEADERBOARD_MODE2)}))
      and r.language in (select value from json_each(${JSON.stringify(LEADERBOARD_LANGUAGES)}))`,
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
