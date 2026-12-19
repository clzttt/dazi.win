import { envConfig } from "virtual:env-config";
import { z } from "zod";

import { LocalStorageWithSchema } from "../utils/local-storage-with-schema";
import { localResults } from "./store";
import { tr } from "../i18n";

/**
 * Moving the results kept in this browser to the signed in account
 * (POST /api/results/import). The server skips what it has, so syncing
 * again, or after saving a result to the account, adds nothing twice.
 */

/** The server's most per request. */
const BATCH_SIZE = 500;

/** Per account: the newest of this browser's results (by `timestamp`) it has
 * synced or declined. Newer results (a guest again) are offered again, also
 * after the history here was cleared. */
const handledLS = new LocalStorageWithSchema({
  key: "localResultsSyncedAt",
  schema: z.record(z.string(), z.number()),
  fallback: {},
});

/** The newest result timestamp the account has dealt with; 0 for none. */
export function getHandledUntil(uid: string): number {
  return handledLS.get()[uid] ?? 0;
}

/** Marks this browser's results as dealt with for the account. */
export function markHandled(uid: string): void {
  // a loop, not Math.max(...): the history can be long
  const newest = localResults().reduce(
    (max, r) => Math.max(max, r.timestamp),
    getHandledUntil(uid),
  );
  handledLS.set({ ...handledLS.get(), [uid]: newest });
}

/** Results in this browser the account hasn't synced or declined. */
export function countUnsynced(uid: string): number {
  const handledUntil = getHandledUntil(uid);
  return localResults().filter((r) => r.timestamp > handledUntil).length;
}

export type SyncOutcome = {
  imported: number;
  duplicates: number;
  rejected: number;
};

const ImportAnswerSchema = z.object({
  data: z.object({
    imported: z.number(),
    duplicates: z.number(),
    rejected: z.number(),
  }),
});

/** Sends every result in this browser to the account, in batches. Throws
 * with the server's message when a batch fails. */
export async function syncLocalResults(): Promise<SyncOutcome> {
  const results = localResults();
  const total: SyncOutcome = { imported: 0, duplicates: 0, rejected: 0 };
  for (let start = 0; start < results.length; start += BATCH_SIZE) {
    const response = await fetch(`${envConfig.backendUrl}/results/import`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        results: results.slice(start, start + BATCH_SIZE),
      }),
    });
    const body: unknown = await response.json().catch(() => undefined);
    const answer = ImportAnswerSchema.safeParse(body);
    if (!response.ok || !answer.success) {
      const message = z.object({ message: z.string() }).safeParse(body);
      throw new Error(
        message.success
          ? message.data.message
          : tr(
              `服务器错误（${response.status}）`,
              `Server error (${response.status})`,
            ),
      );
    }
    total.imported += answer.data.data.imported;
    total.duplicates += answer.data.data.duplicates;
    total.rejected += answer.data.data.rejected;
  }
  return total;
}
