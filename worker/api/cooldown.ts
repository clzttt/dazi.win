/**
 * Account emails, one a minute per key: a row in auth_verifications marks
 * the send (Better Auth's own tokens are JWTs, not rows); one insert claims
 * it, so two requests at once can't both send. A failed send gives the
 * claim back.
 */
import { and, eq, lte } from "drizzle-orm";

import * as schema from "../db/schema";
import type { Db } from "./auth";

export const SEND_COOLDOWN_MS = 60 * 1000;

/** Claims the key's next send: false while the last is under a minute old. */
export async function claimSend(
  db: Db,
  id: string,
  now = Date.now(),
): Promise<boolean> {
  await db
    .delete(schema.authVerifications)
    .where(
      and(
        eq(schema.authVerifications.id, id),
        lte(schema.authVerifications.expiresAt, new Date(now)),
      ),
    );
  const claimed = await db
    .insert(schema.authVerifications)
    .values({
      id,
      identifier: id,
      value: "sent",
      expiresAt: new Date(now + SEND_COOLDOWN_MS),
      createdAt: new Date(now),
      updatedAt: new Date(now),
    })
    .onConflictDoNothing()
    .returning({ id: schema.authVerifications.id });
  return claimed.length > 0;
}

/** Gives the claim back, after a send that failed. */
export async function releaseSend(db: Db, id: string): Promise<void> {
  await db
    .delete(schema.authVerifications)
    .where(eq(schema.authVerifications.id, id));
}

/** An email address as accounts compare them. */
export const normalizeEmail = (email: string): string =>
  email.trim().toLowerCase();

/** The password reset emails' key for an address, registered or not: its
 * SHA-256, so the table holds no address. */
export async function passwordResetCooldownId(email: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalizeEmail(email)),
  );
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `password-reset-sent:${hex}`;
}
