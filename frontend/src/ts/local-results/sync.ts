import { envConfig } from "virtual:env-config";
import { z } from "zod";

import { LocalStorageWithSchema } from "../utils/local-storage-with-schema";
import { localResults } from "./store";

/**
 * Moving the results kept in this browser to the signed in account
 * (POST /api/results/import). The server skips what it has, so syncing
 * again, or after saving a result to the account, adds nothing twice.
 */

/** The server's most per request. */
const BATCH_SIZE = 500;

/** Per account: how many of this browser's results it has synced or
 * declined. More results since (a guest again) are offered again. */
const handledLS = new LocalStorageWithSchema({
  key: "localResultsSynced",
  schema: z.record(z.string(), z.number().int().nonnegative()),
  fallback: {},
});

export function getHandledCount(uid: string): number {
  return handledLS.get()[uid] ?? 0;
}

/** Marks this browser's results as dealt with for the account. */
export function markHandled(uid: string): void {
  handledLS.set({ ...handledLS.get(), [uid]: localResults().length });
}

/** Results in this browser the account hasn't synced or declined. */
export function countUnsynced(uid: string): number {
  return Math.max(0, localResults().length - getHandledCount(uid));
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
          : `服务器错误（${response.status}）`,
      );
    }
    total.imported += answer.data.data.imported;
    total.duplicates += answer.data.data.duplicates;
    total.rejected += answer.data.data.rejected;
  }
  return total;
}
