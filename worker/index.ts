/**
 * Runs in front of the static build (wrangler.jsonc: `run_worker_first`
 * sends it page requests only; scripts, styles, fonts and word lists are
 * served straight from the assets).
 *
 * - the API: /api/* goes to worker/api (Hono), before anything below, so
 *   OAuth callbacks (Apple's is a POST) are never redirected
 * - https and one host: http:// and www.dazi.win redirect to
 *   https://dazi.win (301), the API included (308 for its POSTs, which keep
 *   their method); localhost stays as it is
 * - no framing: pages can't be put in another site's iframe (clickjacking);
 *   the pages' own iframes (AdSense, Turnstile) are unaffected
 * - real 404s: unknown paths get 404.html with a 404 status, not the app
 * - README badges: /badge/<username>.svg, the user's best result
 *   (worker/badge.ts)
 * - Markdown for agents: a page requested with `Accept: text/markdown` is
 *   answered with its Markdown copy (`/about` -> `/about.md`, built by
 *   frontend/vite-plugins/seo.ts)
 * - headers: charset, security headers, `X-Robots-Tag` for pages that
 *   shouldn't be indexed, `Link` to the Markdown copy or the canonical page
 */

import { api } from "./api/app";
import { type Env, isSet } from "./api/env";
import { BADGE_PATH, badgeResponse } from "./badge";

const HOST = "dazi.win";
const SITE = `https://${HOST}`;

/** Pages that exist but shouldn't be in search results. */
const NOINDEX = new Set(["/history", "/404", "/email-handler"]);

/** The account pages: no prerendered HTML of their own, the app shell
 * (index.html) serves them, once the account API is configured; without
 * it (an offline build) they stay 404s, as the app sends them home. */
const ACCOUNT_PAGE =
  /^\/(?:login|account|account-settings|leaderboards|friends|profile(?:\/[^/]+)?)$/;

/** Pages only online builds have (content/*.md `onlineOnly`): prerendered
 * like the other pages, and 404s where the account API isn't configured. */
const ONLINE_ONLY_PAGE = /^\/pricing(?:\.md)?$/;

/** What agents may do with the content (contentsignals.org). */
const CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=yes";

const SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  // no other site may frame the pages (clickjacking); the CSP for browsers
  // that know it, X-Frame-Options for the rest
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "frame-ancestors 'none'",
};

/** dazi.win or a subdomain (www): not localhost or workers.dev. */
const isSiteHost = (hostname: string): boolean =>
  hostname === HOST || hostname.endsWith(`.${HOST}`);

const hasExtension = (pathname: string): boolean =>
  /\.[a-z0-9]+$/i.test(pathname);

const markdownPath = (pathname: string): string =>
  pathname === "/" ? "/index.md" : `${pathname}.md`;

/** True when the client ranks text/markdown above text/html. */
function prefersMarkdown(accept: string | null): boolean {
  if (accept === null || !accept.includes("text/markdown")) return false;
  const quality = (type: string): number => {
    for (const part of accept.split(",")) {
      const [mediaType, ...params] = part.trim().split(";");
      if (mediaType?.trim() !== type) continue;
      const q = params.find((it) => it.trim().startsWith("q="));
      return q === undefined ? 1 : Number(q.trim().slice(2));
    }
    return -1;
  };
  return quality("text/markdown") >= quality("text/html");
}

function withHeaders(
  response: Response,
  headers: Record<string, string>,
  status?: number,
): Response {
  const result = new Response(response.body, {
    status: status ?? response.status,
    statusText: status === undefined ? response.statusText : "",
    headers: response.headers,
  });
  for (const [name, value] of Object.entries(headers)) {
    result.headers.set(name, value);
  }
  return result;
}

async function notFound(env: Env, url: URL): Promise<Response> {
  if (hasExtension(url.pathname) && !url.pathname.endsWith(".html")) {
    return new Response("Not Found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        ...SECURITY_HEADERS,
      },
    });
  }
  const page = await env.ASSETS.fetch(new URL("/404", url));
  return withHeaders(
    page,
    {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
      ...SECURITY_HEADERS,
    },
    404,
  );
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.protocol === "http:" && isSiteHost(url.hostname)) {
      // a 301 turns a POST into a GET; 308 keeps it
      const status = ["GET", "HEAD"].includes(request.method) ? 301 : 308;
      return Response.redirect(`${SITE}${url.pathname}${url.search}`, status);
    }

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }

    if (url.hostname !== HOST && isSiteHost(url.hostname)) {
      return Response.redirect(`${SITE}${url.pathname}${url.search}`, 301);
    }
    // one URL per page: /privacy-policy.html -> /privacy-policy (the assets
    // would answer with a temporary 307)
    if (url.pathname.endsWith(".html")) {
      const pathname = url.pathname.replace(/(?:index)?\.html$/, "");
      return Response.redirect(`${SITE}${pathname || "/"}${url.search}`, 301);
    }
    // and /about/ -> /about
    if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
      const pathname = url.pathname.replace(/\/+$/, "") || "/";
      return Response.redirect(`${SITE}${pathname}${url.search}`, 301);
    }

    const badge = BADGE_PATH.exec(url.pathname);
    if (badge !== null && ["GET", "HEAD"].includes(request.method)) {
      // accounts only exist where the account API is configured
      if (!isSet(env.BETTER_AUTH_SECRET)) return notFound(env, url);
      return badgeResponse(env, url, badge[1] ?? "", SECURITY_HEADERS);
    }

    if (!isSet(env.BETTER_AUTH_SECRET) && ONLINE_ONLY_PAGE.test(url.pathname)) {
      return notFound(env, url);
    }

    const isPage = !hasExtension(url.pathname);
    if (isPage && prefersMarkdown(request.headers.get("Accept"))) {
      const markdown = await env.ASSETS.fetch(
        new URL(markdownPath(url.pathname), url),
      );
      if (markdown.ok) {
        return withHeaders(markdown, {
          "Content-Type": "text/markdown; charset=utf-8",
          Vary: "Accept",
          Link: `<${SITE}${url.pathname}>; rel="canonical"`,
          "Content-Signal": CONTENT_SIGNAL,
          ...SECURITY_HEADERS,
        });
      }
    }

    if (isSet(env.BETTER_AUTH_SECRET) && ACCOUNT_PAGE.test(url.pathname)) {
      const shell = await env.ASSETS.fetch(new URL("/", url));
      return withHeaders(shell, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache",
        "X-Robots-Tag": "noindex",
        ...SECURITY_HEADERS,
      });
    }

    const response = await env.ASSETS.fetch(request);
    if (response.status === 404) return notFound(env, url);
    if (!response.ok) return response; // redirects, 304s

    const type = response.headers.get("Content-Type") ?? "";
    if (type.startsWith("text/markdown")) {
      // a page's Markdown copy: the HTML page is the one to index
      const pagePath =
        url.pathname === "/index.md" ? "/" : url.pathname.slice(0, -3);
      return withHeaders(response, {
        "Content-Type": "text/markdown; charset=utf-8",
        Link: `<${SITE}${pagePath}>; rel="canonical"`,
        "Content-Signal": CONTENT_SIGNAL,
        ...SECURITY_HEADERS,
      });
    }
    if (!type.startsWith("text/html")) {
      // robots.txt, llms.txt, sitemap.xml: utf-8, for the Chinese in them
      const charset: Record<string, string> =
        /^(text\/plain|application\/xml)$/.test(type)
          ? { "Content-Type": `${type}; charset=utf-8` }
          : {};
      return withHeaders(response, { ...charset, ...SECURITY_HEADERS });
    }

    const pathname = url.pathname;
    const headers: Record<string, string> = {
      "Content-Type": "text/html; charset=utf-8",
      Vary: "Accept",
      "Content-Signal": CONTENT_SIGNAL,
      ...SECURITY_HEADERS,
    };
    if (NOINDEX.has(pathname)) {
      headers["X-Robots-Tag"] = "noindex";
    } else if (isPage) {
      headers["Link"] =
        `<${SITE}${markdownPath(pathname)}>; rel="alternate"; type="text/markdown"`;
    }
    return withHeaders(response, headers);
  },
};
