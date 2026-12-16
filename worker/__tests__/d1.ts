/**
 * A D1 binding over Node's SQLite, in memory, with the migrations applied:
 * enough of D1 for drizzle (prepare, bind, all, raw, run, batch).
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const MIGRATIONS = join(import.meta.dirname, "../migrations");

export function createTestD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(MIGRATIONS)
    .filter((it) => it.endsWith(".sql"))
    .sort()) {
    for (const statement of readFileSync(join(MIGRATIONS, file), "utf8").split(
      "--> statement-breakpoint",
    )) {
      sqlite.exec(statement);
    }
  }

  const prepare = (query: string, params: SQLInputValue[] = []): unknown => ({
    bind: (...values: SQLInputValue[]) => prepare(query, values),
    all: async () => ({
      results: sqlite.prepare(query).all(...params),
      success: true,
      meta: {},
    }),
    raw: async () => {
      const statement = sqlite.prepare(query);
      statement.setReturnArrays(true);
      return statement.all(...params);
    },
    first: async () => sqlite.prepare(query).get(...params) ?? null,
    run: async () => {
      const result = sqlite.prepare(query).run(...params);
      return {
        results: [],
        success: true,
        meta: { changes: result.changes, last_row_id: result.lastInsertRowid },
      };
    },
  });

  return {
    prepare: (query: string) => prepare(query),
    batch: async (statements: { all: () => Promise<unknown> }[]) =>
      Promise.all(statements.map(async (statement) => statement.all())),
    exec: async (query: string) => {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;
}
