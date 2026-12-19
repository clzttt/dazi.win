/**
 * README badges: GET /badge/<username>.svg, a shields.io-style SVG with the
 * user's best timed result ("打字赢 | 520 字/分 · 60秒"), for a GitHub
 * profile README or a blog, linked to their profile. It shows only what the
 * public profile shows (worker/api/profiles.ts): personal bests are already
 * public.
 *
 * - which result: the fastest time-mode personal best, 60 seconds first,
 *   then 30, 15, 120; `?mode2=15` picks the duration, `?lang=english` (a
 *   word list's name) the language
 * - unit: Chinese in characters (字/分, 5 × wpm, as the site shows it),
 *   others in WPM
 * - unknown, banned or not-yet-tested users get a grey placeholder with a
 *   200, so the README's image never breaks; cached shorter, so a new
 *   account's badge appears soon
 */
import { and, eq, sql } from "drizzle-orm";

import * as schema from "./db/schema";
import { createDb } from "./api/auth";
import type { Env } from "./api/env";

/** A username (worker/api/users.ts NAME_PATTERN) plus `.svg`. */
export const BADGE_PATH = /^\/badge\/([0-9a-zA-Z_.-]{1,16})\.svg$/;

/** Durations tried in this order when the badge doesn't name one. */
const TIME_MODES = ["60", "30", "15", "120"] as const;

const LABEL = "打字赢";
const COLORS = {
  label: "#333a45",
  value: "#f44c7f",
  placeholder: "#9f9f9f",
};

/** Seconds a badge may be cached: a result for an hour, a placeholder
 * five minutes. */
const MAX_AGE = { result: 3600, placeholder: 300 };

type Pb = { wpm: number; mode2: string; language: string };

/** The PB the badge shows: in `mode2` if given, else the first duration in
 * TIME_MODES that has one; the fastest there. */
function pickBest(pbs: Pb[], mode2: string | undefined): Pb | undefined {
  const modes = mode2 === undefined ? TIME_MODES : [mode2];
  for (const mode of modes) {
    const best = pbs
      .filter((pb) => pb.mode2 === mode)
      .sort((a, b) => b.wpm - a.wpm)[0];
    if (best !== undefined) return best;
  }
  return undefined;
}

/** "520 字/分 · 60秒" or "98 WPM · 60秒". */
function formatValue(pb: Pb): string {
  const speed = pb.language.startsWith("chinese_")
    ? `${Math.round(pb.wpm * 5)} 字/分`
    : `${Math.round(pb.wpm)} WPM`;
  return `${speed} · ${pb.mode2}秒`;
}

/**
 * Approximate width at 11px Verdana / DejaVu Sans, the badge's fonts; the
 * text is stretched to it (textLength), so a fallback font can't overflow.
 */
function textWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    if (/[\u2e80-\u9fff\uff00-\uffef]/.test(char)) width += 11;
    else if (char === " ") width += 3.9;
    else if (char === "·" || char === "." || char === "/") width += 4.5;
    else if (/[A-Z%]/.test(char)) width += 7.6;
    else width += 7;
  }
  return Math.ceil(width);
}

const escapeXml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[char] ?? char,
  );

/** The SVG: label on the left, value on the right, flat style. */
export function renderBadge(value: string, color: string): string {
  const pad = 6;
  const labelText = textWidth(LABEL);
  const valueText = textWidth(value);
  const labelWidth = labelText + pad * 2;
  const valueWidth = valueText + pad * 2;
  const width = labelWidth + valueWidth;
  const title = escapeXml(`${LABEL}: ${value}`);
  const text = (content: string, x: number, length: number): string =>
    [15, 14]
      .map(
        (y) =>
          `<text x="${x}" y="${y}"${y === 15 ? ' fill="#010101" fill-opacity=".3"' : ""} textLength="${length}" lengthAdjust="spacingAndGlyphs">${escapeXml(content)}</text>`,
      )
      .join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${title}">`,
    `<title>${title}</title>`,
    `<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>`,
    `<clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath>`,
    `<g clip-path="url(#r)">`,
    `<rect width="${labelWidth}" height="20" fill="${COLORS.label}"/>`,
    `<rect x="${labelWidth}" width="${valueWidth}" height="20" fill="${color}"/>`,
    `<rect width="${width}" height="20" fill="url(#s)"/>`,
    `</g>`,
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">`,
    text(LABEL, labelWidth / 2, labelText),
    text(value, labelWidth + valueWidth / 2, valueText),
    `</g></svg>`,
  ].join("");
}

/** The badge for `/badge/<name>.svg` (`name` from BADGE_PATH). */
export async function badgeResponse(
  env: Env,
  url: URL,
  name: string,
  securityHeaders: Record<string, string>,
): Promise<Response> {
  const mode2Query = url.searchParams.get("mode2") ?? undefined;
  const mode2 = TIME_MODES.find((mode) => mode === mode2Query);
  const language = url.searchParams.get("lang") ?? undefined;

  const db = createDb(env);
  const user = await db
    .select({ id: schema.users.id, banned: schema.users.banned })
    .from(schema.users)
    .where(sql`lower(${schema.users.username}) = ${name.toLowerCase()}`)
    .get();

  let pb: Pb | undefined;
  if (user !== undefined && !user.banned) {
    const pbs = await db
      .select({
        wpm: schema.personalBests.wpm,
        mode2: schema.personalBests.mode2,
        language: schema.personalBests.language,
      })
      .from(schema.personalBests)
      .where(
        and(
          eq(schema.personalBests.userId, user.id),
          eq(schema.personalBests.mode, "time"),
          language === undefined
            ? undefined
            : eq(schema.personalBests.language, language),
        ),
      );
    pb = pickBest(pbs, mode2);
  }

  const svg =
    pb !== undefined
      ? renderBadge(formatValue(pb), COLORS.value)
      : renderBadge(
          user === undefined || user.banned ? "未找到用户" : "暂无成绩",
          COLORS.placeholder,
        );
  const maxAge = pb !== undefined ? MAX_AGE.result : MAX_AGE.placeholder;
  return new Response(svg, {
    headers: {
      ...securityHeaders,
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}`,
      // embedded on other sites (README, blogs): no scripts, no requests
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "X-Robots-Tag": "noindex",
    },
  });
}

export const __testing = { pickBest, formatValue, textWidth };
