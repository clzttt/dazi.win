/**
 * Cross-site request checks for the account endpoints. Cookies ride along
 * on requests other sites make, so a change must come from the site itself.
 * Better Auth (/api/auth/*) checks origins on its own.
 */

/** The account endpoints. External callbacks and webhooks (signed by their
 * sender, not sent by the site: /api/billing/webhook/creem) must stay out
 * of this list. */
const GUARDED_PATHS = [
  "/api/users",
  "/api/configs",
  "/api/presets",
  "/api/results",
  "/api/billing/checkout",
  "/api/billing/portal",
];

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** GETs with a side effect: never from another site. */
const SENDING_PATHS = new Set(["/api/users/verificationEmail"]);

export function isGuardedPath(path: string): boolean {
  return GUARDED_PATHS.some(
    (guarded) => path === guarded || path.startsWith(`${guarded}/`),
  );
}

/** Whether the request comes from the site: its `Origin`, or without one,
 * the browser's `Sec-Fetch-Site`. */
export function isSameOrigin(request: Request, siteUrl: string): boolean {
  const origin = request.headers.get("Origin");
  if (origin !== null) return origin === siteUrl;
  const site = request.headers.get("Sec-Fetch-Site");
  return site === "same-origin" || site === "none";
}

/** Why the request is refused, or undefined to let it through. */
export function checkRequestOrigin(
  request: Request,
  path: string,
  siteUrl: string,
): string | undefined {
  if (!isGuardedPath(path)) return undefined;
  if (!SAFE_METHODS.has(request.method)) {
    return isSameOrigin(request, siteUrl) ? undefined : "请求来源不被允许";
  }
  if (
    SENDING_PATHS.has(path) &&
    request.headers.get("Sec-Fetch-Site") === "cross-site"
  ) {
    return "请求来源不被允许";
  }
  return undefined;
}
