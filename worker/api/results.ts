/**
 * Results (@monkeytype/contracts results paths): saving a finished test,
 * reading them back for the account page, and importing the results a guest
 * kept in their browser (POST /api/results/import, ours). Personal bests
 * follow from the results that may be one.
 *
 * Few queries a request: a free plan Worker gets 50 D1 queries per
 * invocation, so an import is a handful of set statements (json_each), not
 * a query a row.
 */
import { getFunbox } from "@monkeytype/funbox";
import { FunboxSchema } from "@monkeytype/schemas/configs";
import { CompletedEventSchema } from "@monkeytype/schemas/results";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import * as schema from "../db/schema";
import type { Db } from "./auth";
import {
  findOwnTagIds,
  getResultTagIds,
  offerTagPersonalBests,
  setResultTags,
} from "./tags";
import {
  type AppContext,
  type AppEnv,
  ApiError,
  getMembership,
  type Profile,
  readJson,
  requireProfile,
} from "./common";
import { CONFIGURATION } from "./configuration";

type ResultRow = typeof schema.results.$inferSelect;
type NewResult = typeof schema.results.$inferInsert;

/** The settings a personal best is kept apart by. */
export type PbKey = {
  mode: string;
  mode2: string;
  language: string;
  punctuation: boolean;
  numbers: boolean;
  difficulty: string;
  lazyMode: boolean;
};

// ---- plausibility

/** Fastest speed taken at face value, in wpm (5 characters a word). */
const MAX_WPM = 350;
/** Chinese is counted in the characters typed, the spaces between words
 * left out (packages/event-log, `excludeSpaces`): 150 wpm is 750 字/分, room
 * for a fast input method on a short (10 word) test. */
const MAX_WPM_CHINESE = 150;
/** The earliest result there can be (as the contract's query). */
export const EARLIEST_TIMESTAMP = 1589428800000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
/** A result saved right after its test: no older than this. */
const MAX_SAVE_AGE_MS = 2 * 24 * 60 * 60 * 1000;

type Checked = {
  wpm: number;
  rawWpm: number;
  acc: number;
  consistency: number;
  testDuration: number;
  timestamp: number;
  mode: string;
  mode2: string;
  language: string;
  bailedOut?: boolean;
  afkDuration?: number;
};

const isPercentage = (value: number): boolean => value >= 0 && value <= 100;

/**
 * Why the result can't be taken at face value, or undefined. Such a result
 * is kept, flagged: out of personal bests, and the client isn't told off.
 */
export function findImplausibility(
  result: Checked,
  options: { now: number; earliest: number },
): string | undefined {
  const maxWpm = result.language.startsWith("chinese_")
    ? MAX_WPM_CHINESE
    : MAX_WPM;
  if (result.wpm > maxWpm || result.rawWpm > maxWpm) return "speed";
  // raw counts every key, wpm only the right ones
  if (result.wpm > Math.max(result.rawWpm * 1.05, result.rawWpm + 1)) {
    return "wpm over raw";
  }
  if (!isPercentage(result.acc)) return "accuracy";
  if (!isPercentage(result.consistency)) return "consistency";
  if (!(result.testDuration >= 1)) return "duration";
  if (
    result.timestamp > options.now + CLOCK_SKEW_MS ||
    result.timestamp < options.earliest
  ) {
    return "timestamp";
  }
  if (result.mode === "time" && result.bailedOut !== true) {
    const limit = Number(result.mode2);
    const off = Math.abs(result.testDuration - limit);
    if (limit > 0 && off > Math.max(3, limit * 0.1)) return "duration";
  }
  if ((result.afkDuration ?? 0) > result.testDuration + 1) return "afk";
  return undefined;
}

/** Whether a result may be a personal best (as the client's check). */
function isPbEligible(result: {
  mode: string;
  funbox: z.infer<typeof FunboxSchema>;
  acc: number;
  bailedOut?: boolean;
  stopOnLetter?: boolean;
}): boolean {
  if (result.mode === "quote" || result.bailedOut === true) return false;
  // stop on letter changes nothing at 100% accuracy
  if (result.stopOnLetter === true && result.acc < 100) return false;
  return getFunbox(result.funbox).every((funbox) => funbox.canGetPb);
}

const newResultId = (): string => crypto.randomUUID().replaceAll("-", "");

// ---- personal bests

const PB_COLUMNS = `mode, mode2, language, punctuation, numbers, difficulty, lazy_mode`;

/**
 * Makes each of the user's best eligible results the personal best of its
 * settings, where it beats the one there (faster, or as fast and more
 * accurate). The results that became one are marked `is_pb`. Three queries,
 * however many settings.
 */
export async function refreshPersonalBests(
  db: Db,
  userId: string,
): Promise<string[]> {
  const best = await db.all<{
    id: string;
    mode: string;
    mode2: string;
    language: string;
    punctuation: number;
    numbers: number;
    difficulty: string;
    lazy_mode: number;
    wpm: number;
    acc: number;
    raw_wpm: number;
    consistency: number;
    timestamp: number;
  }>(
    sql`select * from (
      select id, ${sql.raw(PB_COLUMNS)}, wpm, acc, raw_wpm, consistency, timestamp,
        row_number() over (
          partition by ${sql.raw(PB_COLUMNS)}
          order by wpm desc, acc desc, timestamp asc
        ) as rank
      from results
      where user_id = ${userId} and pb_eligible = 1 and flagged = 0
    ) where rank = 1`,
  );
  if (best.length === 0) return [];

  const updated = await db.all<{ result_id: string }>(
    sql`insert into personal_bests (user_id, ${sql.raw(PB_COLUMNS)}, wpm, acc, raw, consistency, timestamp, result_id)
      select ${userId}, value ->> 'mode', value ->> 'mode2', value ->> 'language',
        value ->> 'punctuation', value ->> 'numbers', value ->> 'difficulty',
        value ->> 'lazy_mode', value ->> 'wpm', value ->> 'acc', value ->> 'raw_wpm',
        value ->> 'consistency', value ->> 'timestamp', value ->> 'id'
      from json_each(${JSON.stringify(best)}) where true
      on conflict (user_id, ${sql.raw(PB_COLUMNS)}) do update set
        wpm = excluded.wpm, acc = excluded.acc, raw = excluded.raw,
        consistency = excluded.consistency, timestamp = excluded.timestamp,
        result_id = excluded.result_id
      where excluded.wpm > personal_bests.wpm
        or (excluded.wpm = personal_bests.wpm and excluded.acc > personal_bests.acc)
      returning result_id`,
  );
  const ids = updated.map((row) => row.result_id);
  if (ids.length > 0) {
    await db.run(
      sql`update results set is_pb = 1
        where id in (select value from json_each(${JSON.stringify(ids)}))`,
    );
  }
  return ids;
}

/** Makes this result its settings' personal best if it beats the one
 * there. One query: the condition is in the upsert. */
async function offerPersonalBest(
  db: Db,
  userId: string,
  result: ResultRow,
): Promise<boolean> {
  const values = {
    userId,
    mode: result.mode,
    mode2: result.mode2,
    language: result.language,
    punctuation: result.punctuation,
    numbers: result.numbers,
    difficulty: result.difficulty,
    lazyMode: result.lazyMode,
    wpm: result.wpm,
    acc: result.acc,
    raw: result.rawWpm,
    consistency: result.consistency,
    timestamp: result.timestamp,
    resultId: result.id,
  };
  const pb = schema.personalBests;
  const changed = await db
    .insert(pb)
    .values(values)
    .onConflictDoUpdate({
      target: [
        pb.userId,
        pb.mode,
        pb.mode2,
        pb.language,
        pb.punctuation,
        pb.numbers,
        pb.difficulty,
        pb.lazyMode,
      ],
      set: {
        wpm: values.wpm,
        acc: values.acc,
        raw: values.raw,
        consistency: values.consistency,
        timestamp: values.timestamp,
        resultId: values.resultId,
      },
      setWhere: sql`${values.wpm} > ${pb.wpm} or (${values.wpm} = ${pb.wpm} and ${values.acc} > ${pb.acc})`,
    })
    .returning({ resultId: pb.resultId });
  return changed.length > 0;
}

// ---- reading

/** What the result list carries (`ResultMinified`), from the saved test. */
const LISTED_FIELDS = [
  "quoteLength",
  "restartCount",
  "incompleteTestSeconds",
  "afkDuration",
  "bailedOut",
  "blindMode",
  "funbox",
  "keyConsistency",
  "charStats",
] as const;

/** `tags`: the result's, from result_tags (they go when a tag does). */
function toListedResult(
  row: ResultRow,
  tags: readonly string[],
): Record<string, unknown> {
  const data = JSON.parse(row.dataJson) as Record<string, unknown>;
  const listed: Record<string, unknown> = {};
  for (const field of LISTED_FIELDS) {
    if (data[field] !== undefined) listed[field] = data[field];
  }
  return {
    keyConsistency: 0,
    charStats: [0, 0, 0, 0],
    funbox: [],
    ...listed,
    tags,
    _id: row.id,
    uid: row.userId,
    timestamp: row.timestamp,
    mode: row.mode,
    mode2: row.mode2,
    language: row.language,
    punctuation: row.punctuation,
    numbers: row.numbers,
    difficulty: row.difficulty,
    lazyMode: row.lazyMode,
    wpm: row.wpm,
    rawWpm: row.rawWpm,
    acc: row.acc,
    consistency: row.consistency,
    testDuration: row.testDuration,
    ...(row.isPb ? { isPb: true } : {}),
  };
}

/** A whole result (`Result`): with its chart and the user's name. */
async function toFullResult(
  db: Db,
  row: ResultRow,
  profile: Profile,
): Promise<Record<string, unknown>> {
  const data = JSON.parse(row.dataJson) as Record<string, unknown>;
  const tags = await getResultTagIds(db, row.userId, [row.id]);
  return {
    ...toListedResult(row, tags.get(row.id) ?? []),
    name: profile.username,
    // an imported result has none
    chartData: data["chartData"] ?? "toolong",
  };
}

/** The most results one request returns (the contract's limit, the
 * configuration's maxBatchSize): more are read a page at a time. */
const MAX_LIMIT = 1000;

/** How far back the list goes: the newest 1000 results, 10000 for Pro
 * (the configuration's results.limits). Past it, pages are empty. */
const historyLimit = (isPro: boolean): number =>
  isPro
    ? CONFIGURATION.results.limits.premiumUser
    : CONFIGURATION.results.limits.regularUser;

const QuerySchema = z.object({
  limit: z.coerce.number().int().min(0).max(MAX_LIMIT).default(MAX_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
  onOrAfterTimestamp: z.coerce.number().int().min(0).optional(),
});

// ---- import

/** A result kept in a guest's browser (frontend local-results/store.ts). */
const LocalResultSchema = z.object({
  timestamp: z.number().int().nonnegative(),
  mode: z.enum(["time", "words", "quote", "custom", "zen"]),
  mode2: z.string().regex(/^[a-zA-Z0-9_-]{1,20}$/),
  language: z.string().regex(/^[a-z0-9_]{1,50}$/),
  punctuation: z.boolean(),
  numbers: z.boolean(),
  difficulty: z.enum(["normal", "expert", "master"]),
  lazyMode: z.boolean(),
  funbox: FunboxSchema,
  wpm: z.number().nonnegative(),
  rawWpm: z.number().nonnegative(),
  acc: z.number(),
  consistency: z.number(),
  testDuration: z.number(),
  charStats: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  pbEligible: z.boolean(),
});
type LocalResult = z.infer<typeof LocalResultSchema>;

/** The most results one import takes. */
export const MAX_IMPORT_BATCH = 500;
/** An import body: 500 results with room to spare. */
const MAX_IMPORT_BYTES = 1024 * 1024;

const RESULT_COLUMNS = `id, user_id, timestamp, mode, mode2, language, punctuation, numbers, difficulty, lazy_mode, wpm, raw_wpm, acc, consistency, test_duration, flagged, pb_eligible, data_json`;

function fromLocalResult(
  userId: string,
  local: LocalResult,
  now: number,
): Record<string, unknown> {
  const flagged =
    findImplausibility(local, { now, earliest: EARLIEST_TIMESTAMP }) !==
    undefined;
  const { pbEligible, ...data } = local;
  return {
    id: newResultId(),
    user_id: userId,
    timestamp: local.timestamp,
    mode: local.mode,
    mode2: local.mode2,
    language: local.language,
    punctuation: local.punctuation ? 1 : 0,
    numbers: local.numbers ? 1 : 0,
    difficulty: local.difficulty,
    lazy_mode: local.lazyMode ? 1 : 0,
    wpm: local.wpm,
    raw_wpm: local.rawWpm,
    acc: local.acc,
    consistency: local.consistency,
    test_duration: local.testDuration,
    flagged: flagged ? 1 : 0,
    pb_eligible:
      !flagged && pbEligible && isPbEligible({ ...local, bailedOut: false })
        ? 1
        : 0,
    data_json: JSON.stringify({ ...data, imported: true }),
  };
}

// ---- routes

async function findResult(
  db: Db,
  userId: string,
  resultId: string,
): Promise<ResultRow | undefined> {
  return db
    .select()
    .from(schema.results)
    .where(
      and(eq(schema.results.userId, userId), eq(schema.results.id, resultId)),
    )
    .get();
}

async function saveResult(c: AppContext): Promise<Response> {
  const { user, db, profile } = await requireProfile(c);
  const body = await readJson(c);
  const parsed = CompletedEventSchema.safeParse(body["result"]);
  if (!parsed.success) throw new ApiError(422, "成绩数据格式错误");
  const result = parsed.data;
  const now = Date.now();
  // only the user's own tags: another's id, or a deleted tag, is dropped
  const tagIds = await findOwnTagIds(db, user.id, result.tags ?? []);

  const flagged =
    findImplausibility(result, {
      now,
      earliest: now - MAX_SAVE_AGE_MS,
    }) !== undefined;
  const row: NewResult = {
    id: newResultId(),
    userId: user.id,
    timestamp: result.timestamp,
    mode: result.mode,
    mode2: result.mode2,
    language: result.language,
    punctuation: result.punctuation,
    numbers: result.numbers,
    difficulty: result.difficulty,
    lazyMode: result.lazyMode,
    wpm: result.wpm,
    rawWpm: result.rawWpm,
    acc: result.acc,
    consistency: result.consistency,
    testDuration: result.testDuration,
    flagged,
    pbEligible: !flagged && isPbEligible(result),
    // the client's whole result, but whose it is: the session's
    dataJson: JSON.stringify({ ...result, uid: user.id, tags: tagIds }),
  };

  const inserted = await db
    .insert(schema.results)
    .values(row)
    .onConflictDoNothing()
    .returning();
  let saved = inserted[0];
  let isPb = false;
  let tagPbs: string[] = [];
  if (saved === undefined) {
    // saved before (a retry): the same answer
    saved = await db
      .select()
      .from(schema.results)
      .where(
        and(
          eq(schema.results.userId, user.id),
          eq(schema.results.timestamp, row.timestamp),
          eq(schema.results.mode, row.mode),
          eq(schema.results.mode2, row.mode2),
          eq(schema.results.wpm, row.wpm),
          eq(schema.results.acc, row.acc),
        ),
      )
      .get();
    if (saved === undefined) throw new Error("result neither saved nor found");
    isPb = saved.isPb;
  } else {
    if (saved.pbEligible && (await offerPersonalBest(db, user.id, saved))) {
      isPb = true;
      await db
        .update(schema.results)
        .set({ isPb: true })
        .where(eq(schema.results.id, saved.id));
    }
    await setResultTags(db, saved.id, tagIds, false);
    tagPbs = await offerTagPersonalBests(db, user.id, saved, tagIds);
  }

  return c.json({
    message: "Result saved",
    data: {
      insertedId: saved.id,
      isPb,
      tagPbs,
      xp: profile.xp,
      dailyXpBonus: false,
      xpBreakdown: {},
      streak: profile.streak,
    },
  });
}

async function importResults(c: AppContext): Promise<Response> {
  const { user, db } = await requireProfile(c);
  const body = await readJson(c, MAX_IMPORT_BYTES);
  const items = body["results"];
  if (!Array.isArray(items)) throw new ApiError(422, "请求格式错误");
  if (items.length > MAX_IMPORT_BATCH) {
    throw new ApiError(413, `每次最多同步 ${MAX_IMPORT_BATCH} 条成绩`);
  }

  const now = Date.now();
  const rows: Record<string, unknown>[] = [];
  let rejected = 0;
  for (const item of items) {
    const parsed = LocalResultSchema.safeParse(item);
    if (parsed.success) rows.push(fromLocalResult(user.id, parsed.data, now));
    else rejected++;
  }

  let imported = 0;
  if (rows.length > 0) {
    // one statement: duplicates (same test, imported or saved before) skip
    const inserted = await db.all<{ id: string }>(
      sql`insert or ignore into results (${sql.raw(RESULT_COLUMNS)})
        select ${sql.raw(
          RESULT_COLUMNS.split(", ")
            .map((column) => `value ->> '${column}'`)
            .join(", "),
        )}
        from json_each(${JSON.stringify(rows)})
        returning id`,
    );
    imported = inserted.length;
    if (imported > 0) await refreshPersonalBests(db, user.id);
  }

  return c.json({
    message: "Results imported",
    data: {
      imported,
      duplicates: rows.length - imported,
      rejected,
    },
  });
}

const UpdateTagsSchema = z
  .object({
    resultId: z.string().min(1),
    tagIds: z.array(z.string()),
  })
  .strict();

/** Sets a result's tags (PATCH /api/results/tags): the user's result, and
 * only their tags. The result may become a tag's personal best. */
async function updateResultTags(c: AppContext): Promise<Response> {
  const { user, db } = await requireProfile(c);
  const parsed = UpdateTagsSchema.safeParse(await readJson(c));
  if (!parsed.success) throw new ApiError(422, "请求格式错误");
  const { resultId, tagIds } = parsed.data;
  const result = await findResult(db, user.id, resultId);
  if (result === undefined) throw new ApiError(404, "未找到该成绩");
  const own = await findOwnTagIds(db, user.id, tagIds);
  if (own.length !== new Set(tagIds).size) {
    throw new ApiError(404, "标签不存在");
  }
  await setResultTags(db, result.id, own, true);
  const tagPbs = await offerTagPersonalBests(db, user.id, result, own);
  return c.json({ message: "Result tags updated", data: { tagPbs } });
}

export const resultsRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { user, db } = await requireProfile(c);
    const query = QuerySchema.safeParse(c.req.query());
    if (!query.success) throw new ApiError(422, "查询参数错误");
    const { offset, onOrAfterTimestamp } = query.data;
    const { isPro } = await getMembership(db, user.id);
    const limit = Math.min(query.data.limit, historyLimit(isPro) - offset);
    if (limit <= 0) return c.json({ message: "Results retrieved", data: [] });
    const rows = await db
      .select()
      .from(schema.results)
      .where(
        and(
          eq(schema.results.userId, user.id),
          onOrAfterTimestamp === undefined
            ? undefined
            : gte(schema.results.timestamp, onOrAfterTimestamp),
        ),
      )
      .orderBy(desc(schema.results.timestamp))
      .limit(limit)
      .offset(offset);
    const tags = await getResultTagIds(
      db,
      user.id,
      rows.map((row) => row.id),
    );
    return c.json({
      message: "Results retrieved",
      data: rows.map((row) => toListedResult(row, tags.get(row.id) ?? [])),
    });
  })
  .get("/last", async (c) => {
    const { user, db, profile } = await requireProfile(c);
    const row = await db
      .select()
      .from(schema.results)
      .where(eq(schema.results.userId, user.id))
      .orderBy(desc(schema.results.timestamp))
      .get();
    if (row === undefined) throw new ApiError(404, "还没有成绩");
    return c.json({
      message: "Result retrieved",
      data: await toFullResult(db, row, profile),
    });
  })
  .get("/id/:resultId", async (c) => {
    const { user, db, profile } = await requireProfile(c);
    const row = await findResult(db, user.id, c.req.param("resultId"));
    if (row === undefined) throw new ApiError(404, "未找到该成绩");
    return c.json({
      message: "Result retrieved",
      data: await toFullResult(db, row, profile),
    });
  })
  .post("/", saveResult)
  .patch("/tags", updateResultTags)
  .post("/import", importResults);
