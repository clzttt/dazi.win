/**
 * Password hashing with the runtime's own PBKDF2 (Web Crypto). Better
 * Auth's default, scrypt in JavaScript, takes more CPU time than a Workers
 * request gets; 100 000 iterations is the most Workers allow.
 *
 * Stored as `pbkdf2-sha256$<iterations>$<salt base64>$<hash base64>`.
 */

const ITERATIONS = 100_000;
const PREFIX = "pbkdf2-sha256";

const toBase64 = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes));

const fromBase64 = (text: string): Uint8Array =>
  Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

async function derive(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password.normalize("NFKC")),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  return `${PREFIX}$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword({
  hash,
  password,
}: {
  hash: string;
  password: string;
}): Promise<boolean> {
  const [prefix, iterations, salt, expected] = hash.split("$");
  if (
    prefix !== PREFIX ||
    iterations === undefined ||
    salt === undefined ||
    expected === undefined
  ) {
    return false;
  }
  const actual = await derive(password, fromBase64(salt), Number(iterations));
  const wanted = fromBase64(expected);
  if (actual.length !== wanted.length) return false;
  // constant time
  let difference = 0;
  for (let i = 0; i < actual.length; i++) {
    difference |= (actual[i] as number) ^ (wanted[i] as number);
  }
  return difference === 0;
}
