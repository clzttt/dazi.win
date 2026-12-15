import { DBSchema, IDBPDatabase, openDB } from "idb";
import { createSignal } from "solid-js";
import { z } from "zod";

import { CompletedResult } from "../states/test";

/**
 * Results kept in this browser (IndexedDB) when there is no backend: the
 * history, personal bests and averages of the offline build come from here.
 */

const LocalResultSchema = z.object({
  timestamp: z.number(),
  mode: z.string(),
  mode2: z.string(),
  language: z.string(),
  punctuation: z.boolean(),
  numbers: z.boolean(),
  difficulty: z.string(),
  lazyMode: z.boolean(),
  funbox: z.array(z.string()),
  wpm: z.number(),
  rawWpm: z.number(),
  acc: z.number(),
  consistency: z.number(),
  testDuration: z.number(),
  charStats: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  /** counts for personal bests (no funbox that forbids it, not bailed out...) */
  pbEligible: z.boolean(),
});

export type LocalResult = z.infer<typeof LocalResultSchema>;

/** The fields a personal best or an average is kept apart by. */
export type LocalResultFilter = {
  mode: string;
  mode2: string;
  language: string;
  punctuation: boolean;
  numbers: boolean;
  difficulty: string;
  lazyMode: boolean;
};

const EXPORT_FORMAT = "dazi.win-results";
const ExportFileSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(1),
  results: z.array(LocalResultSchema),
});

type LocalResultsDB = DBSchema & {
  results: { key: number; value: LocalResult };
};

let dbPromise: Promise<IDBPDatabase<LocalResultsDB>> | undefined;

async function getDb(): Promise<IDBPDatabase<LocalResultsDB>> {
  dbPromise ??= openDB<LocalResultsDB>("dazi-local-results", 1, {
    upgrade(db) {
      db.createObjectStore("results", { keyPath: "timestamp" });
    },
  });
  return dbPromise;
}

// oldest first
const [localResults, setLocalResults] = createSignal<LocalResult[]>([]);
const [localResultsLoaded, setLocalResultsLoaded] = createSignal(false);
export { localResults, localResultsLoaded };

/** Loads the saved results into memory. Call once at startup. */
export async function loadLocalResults(): Promise<void> {
  try {
    const db = await getDb();
    const all = await db.getAll("results");
    setLocalResults(all.sort((a, b) => a.timestamp - b.timestamp));
  } catch (e) {
    console.error("Failed to load local results", e);
  } finally {
    setLocalResultsLoaded(true);
  }
}

export function toLocalResult(
  result: CompletedResult,
  pbEligible: boolean,
): LocalResult {
  return {
    timestamp: result.timestamp,
    mode: result.mode,
    mode2: result.mode2,
    language: result.language,
    punctuation: result.punctuation,
    numbers: result.numbers,
    difficulty: result.difficulty,
    lazyMode: result.lazyMode,
    funbox: [...result.funbox],
    wpm: result.wpm,
    rawWpm: result.rawWpm,
    acc: result.acc,
    consistency: result.consistency,
    testDuration: result.testDuration,
    charStats: [...result.charStats],
    pbEligible,
  };
}

export async function addLocalResult(result: LocalResult): Promise<void> {
  setLocalResults((prev) => [...prev, result]);
  try {
    const db = await getDb();
    await db.put("results", result);
  } catch (e) {
    console.error("Failed to save the result locally", e);
  }
}

export async function clearLocalResults(): Promise<void> {
  setLocalResults([]);
  const db = await getDb();
  await db.clear("results");
}

function matches(result: LocalResult, filter: LocalResultFilter): boolean {
  return (
    result.mode === filter.mode &&
    result.mode2 === filter.mode2 &&
    result.language === filter.language &&
    result.punctuation === filter.punctuation &&
    result.numbers === filter.numbers &&
    result.difficulty === filter.difficulty &&
    result.lazyMode === filter.lazyMode
  );
}

/** The best eligible result for these settings. */
export function getLocalBest(
  filter: LocalResultFilter,
): LocalResult | undefined {
  let best: LocalResult | undefined;
  for (const result of localResults()) {
    if (!result.pbEligible || !matches(result, filter)) continue;
    if (best === undefined || result.wpm > best.wpm) best = result;
  }
  return best;
}

/** Average speed and accuracy of the last 10 results with these settings. */
export function getLocalAverage10(
  filter: LocalResultFilter,
): { wpm: number; acc: number } | undefined {
  const last10 = localResults()
    .filter((result) => matches(result, filter))
    .slice(-10);
  if (last10.length === 0) return undefined;
  const sum = (pick: (r: LocalResult) => number): number =>
    last10.reduce((total, r) => total + pick(r), 0);
  return {
    wpm: sum((r) => r.wpm) / last10.length,
    acc: sum((r) => r.acc) / last10.length,
  };
}

export function exportLocalResults(): string {
  return JSON.stringify(
    { format: EXPORT_FORMAT, version: 1, results: localResults() },
    null,
    2,
  );
}

/**
 * Adds the results of an export file (merged by timestamp: importing the same
 * file twice changes nothing). Returns how many were new.
 */
export async function importLocalResults(json: string): Promise<number> {
  const file = ExportFileSchema.parse(JSON.parse(json));
  const known = new Set(localResults().map((r) => r.timestamp));
  const added = file.results.filter((r) => !known.has(r.timestamp));
  if (added.length === 0) return 0;

  const db = await getDb();
  const tx = db.transaction("results", "readwrite");
  await Promise.all([...added.map(async (r) => tx.store.put(r)), tx.done]);
  setLocalResults((prev) =>
    [...prev, ...added].sort((a, b) => a.timestamp - b.timestamp),
  );
  return added.length;
}
