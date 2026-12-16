/**
 * Tags (@monkeytype/contracts users paths, /api/users/tags): the user's
 * labels for results, each with its own personal bests. A result's tags are
 * in result_tags; only the user's own tags are ever linked (see
 * `findOwnTagIds`), so no one tags another's results or reads their tags.
 */
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";

import * as schema from "../db/schema";
import type { Db } from "./auth";
import { checkItemName } from "./names";
import {
  type AppEnv,
  ApiError,
  getMembership,
  isUniqueViolation,
  PB_MODES,
  type PersonalBest,
  type PersonalBests,
  readJson,
  requireProfile,
} from "./common";

/** The most tags a user keeps: a member gets more. */
export const MAX_TAGS = { regular: 10, pro: 50 } as const;

type TagRow = typeof schema.tags.$inferSelect;
type ResultRow = typeof schema.results.$inferSelect;

const emptyPersonalBests = (): PersonalBests => ({
  time: {},
  words: {},
  quote: {},
  custom: {},
  zen: {},
});

function parsePersonalBests(json: string): PersonalBests {
  try {
    return {
      ...emptyPersonalBests(),
      ...(JSON.parse(json) as Partial<PersonalBests>),
    };
  } catch {
    return emptyPersonalBests();
  }
}

/** A tag as the client keeps it (`UserTag`). */
export function toTag(row: TagRow): {
  _id: string;
  name: string;
  personalBests: PersonalBests;
} {
  return {
    _id: row.id,
    name: row.name,
    personalBests: parsePersonalBests(row.personalBestsJson),
  };
}

export async function listTags(db: Db, userId: string): Promise<TagRow[]> {
  return db
    .select()
    .from(schema.tags)
    .where(eq(schema.tags.userId, userId))
    .orderBy(asc(schema.tags.createdAt), asc(schema.tags.name));
}

/** The ids among `tagIds` that are the user's tags, each once. */
export async function findOwnTagIds(
  db: Db,
  userId: string,
  tagIds: readonly string[],
): Promise<string[]> {
  const unique = [...new Set(tagIds)];
  if (unique.length === 0) return [];
  // no user has more: and a bound parameter each stays under D1's 100
  if (unique.length > MAX_TAGS.pro) throw new ApiError(422, "标签太多");
  const rows = await db
    .select({ id: schema.tags.id })
    .from(schema.tags)
    .where(
      and(eq(schema.tags.userId, userId), inArray(schema.tags.id, unique)),
    );
  const own = new Set(rows.map((row) => row.id));
  return unique.filter((id) => own.has(id));
}

/**
 * Makes `result` the personal best of each of the user's `tagIds` it beats
 * (faster, or as fast and more accurate), as for the user's own. Returns
 * those tags. Two queries, however many tags.
 */
export async function offerTagPersonalBests(
  db: Db,
  userId: string,
  result: ResultRow,
  tagIds: readonly string[],
): Promise<string[]> {
  const mode = PB_MODES.find((it) => it === result.mode);
  if (!result.pbEligible || result.flagged || mode === undefined) return [];
  if (tagIds.length === 0) return [];
  const rows = await db
    .select()
    .from(schema.tags)
    .where(
      and(eq(schema.tags.userId, userId), inArray(schema.tags.id, [...tagIds])),
    );

  const entry: PersonalBest = {
    acc: result.acc,
    consistency: result.consistency,
    difficulty: result.difficulty,
    lazyMode: result.lazyMode,
    language: result.language,
    punctuation: result.punctuation,
    numbers: result.numbers,
    raw: result.rawWpm,
    wpm: result.wpm,
    timestamp: result.timestamp,
  };
  const updates: { id: string; json: string }[] = [];
  for (const row of rows) {
    const pbs = parsePersonalBests(row.personalBestsJson);
    const list = (pbs[mode][result.mode2] ??= []);
    const index = list.findIndex(
      (pb) =>
        pb.language === entry.language &&
        pb.punctuation === entry.punctuation &&
        pb.numbers === entry.numbers &&
        pb.difficulty === entry.difficulty &&
        pb.lazyMode === entry.lazyMode,
    );
    const old = list[index];
    if (old === undefined) {
      list.push(entry);
    } else if (
      entry.wpm > old.wpm ||
      (entry.wpm === old.wpm && entry.acc > old.acc)
    ) {
      list[index] = entry;
    } else {
      continue;
    }
    updates.push({ id: row.id, json: JSON.stringify(pbs) });
  }
  if (updates.length > 0) {
    const changes = JSON.stringify(updates);
    await db.run(
      sql`update tags set personal_bests_json = (
          select value ->> 'json' from json_each(${changes})
          where value ->> 'id' = tags.id)
        where user_id = ${userId}
          and id in (select value ->> 'id' from json_each(${changes}))`,
    );
  }
  // in the order asked
  const won = new Set(updates.map((it) => it.id));
  return tagIds.filter((id) => won.has(id));
}

/**
 * The tags of results, by result id: of the user's results, or only of
 * `resultIds` (one query either way).
 */
export async function getResultTagIds(
  db: Db,
  userId: string,
  resultIds?: readonly string[],
): Promise<Map<string, string[]>> {
  const rows = await db.all<{ result_id: string; tag_id: string }>(
    resultIds === undefined
      ? sql`select rt.result_id, rt.tag_id from result_tags rt
          join results r on r.id = rt.result_id where r.user_id = ${userId}
          order by rt.rowid`
      : sql`select rt.result_id, rt.tag_id from result_tags rt
          join results r on r.id = rt.result_id
          where r.user_id = ${userId}
            and rt.result_id in (select value from json_each(${JSON.stringify(resultIds)}))
          order by rt.rowid`,
  );
  const byResult = new Map<string, string[]>();
  for (const row of rows) {
    const list = byResult.get(row.result_id);
    if (list === undefined) byResult.set(row.result_id, [row.tag_id]);
    else list.push(row.tag_id);
  }
  return byResult;
}

/** Sets a result's tags: `tagIds`, all the user's own (`findOwnTagIds`). */
export async function setResultTags(
  db: Db,
  resultId: string,
  tagIds: readonly string[],
  replace: boolean,
): Promise<void> {
  if (replace) {
    await db
      .delete(schema.resultTags)
      .where(eq(schema.resultTags.resultId, resultId));
  }
  if (tagIds.length === 0) return;
  await db
    .insert(schema.resultTags)
    .values(tagIds.map((tagId) => ({ resultId, tagId })))
    .onConflictDoNothing();
}

/** A tag of the user's, or a 404. */
function notFound(): never {
  throw new ApiError(404, "标签不存在");
}

export const tagsRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { user, db } = await requireProfile(c);
    const tags = await listTags(db, user.id);
    return c.json({ message: "Tags retrieved", data: tags.map(toTag) });
  })
  .post("/", async (c) => {
    const { user, db } = await requireProfile(c);
    const body = await readJson(c);
    const name = checkItemName(body["tagName"], "标签名");
    const [membership, existing] = await Promise.all([
      getMembership(db, user.id),
      db
        .select({ count: count() })
        .from(schema.tags)
        .where(eq(schema.tags.userId, user.id))
        .get(),
    ]);
    const max = membership.isPro ? MAX_TAGS.pro : MAX_TAGS.regular;
    if ((existing?.count ?? 0) >= max) {
      throw new ApiError(409, `最多只能创建 ${max} 个标签`);
    }
    try {
      const [created] = await db
        .insert(schema.tags)
        .values({
          id: crypto.randomUUID().replaceAll("-", ""),
          userId: user.id,
          name,
        })
        .returning();
      if (created === undefined) throw new Error("tag not inserted");
      return c.json({ message: "Tag created", data: toTag(created) });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ApiError(409, "已有同名标签");
      throw error;
    }
  })
  .patch("/", async (c) => {
    const { user, db } = await requireProfile(c);
    const body = await readJson(c);
    const tagId = body["tagId"];
    if (typeof tagId !== "string") throw new ApiError(422, "请求格式错误");
    const name = checkItemName(body["newName"], "标签名");
    try {
      const renamed = await db
        .update(schema.tags)
        .set({ name })
        .where(and(eq(schema.tags.id, tagId), eq(schema.tags.userId, user.id)))
        .returning({ id: schema.tags.id });
      if (renamed.length === 0) notFound();
    } catch (error) {
      if (isUniqueViolation(error)) throw new ApiError(409, "已有同名标签");
      throw error;
    }
    return c.json({ message: "Tag updated", data: null });
  })
  .delete("/:tagId", async (c) => {
    const { user, db } = await requireProfile(c);
    // its links to results go with it (cascade)
    const deleted = await db
      .delete(schema.tags)
      .where(
        and(
          eq(schema.tags.id, c.req.param("tagId")),
          eq(schema.tags.userId, user.id),
        ),
      )
      .returning({ id: schema.tags.id });
    if (deleted.length === 0) notFound();
    return c.json({ message: "Tag deleted", data: null });
  })
  .delete("/:tagId/personalBest", async (c) => {
    const { user, db } = await requireProfile(c);
    const cleared = await db
      .update(schema.tags)
      .set({ personalBestsJson: "{}" })
      .where(
        and(
          eq(schema.tags.id, c.req.param("tagId")),
          eq(schema.tags.userId, user.id),
        ),
      )
      .returning({ id: schema.tags.id });
    if (cleared.length === 0) notFound();
    return c.json({ message: "Tag PB cleared", data: null });
  });
