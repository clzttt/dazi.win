import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "../api/password";

describe("password", () => {
  it("verifies the password it hashed, and only that", async () => {
    const hash = await hashPassword("Passw0rd!");
    expect(hash).toMatch(/^pbkdf2-sha256\$100000\$[^$]+\$[^$]+$/);
    expect(await verifyPassword({ hash, password: "Passw0rd!" })).toBe(true);
    expect(await verifyPassword({ hash, password: "passw0rd!" })).toBe(false);
  });

  it("salts every hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("rejects a hash it didn't make", async () => {
    expect(await verifyPassword({ hash: "scrypt:abc", password: "x" })).toBe(
      false,
    );
  });
});
