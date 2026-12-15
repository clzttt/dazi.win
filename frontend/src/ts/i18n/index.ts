import { zh } from "./zh";

/**
 * The Chinese text for an English UI string, or the string itself when it has
 * no translation. Command line paths ("theme > nord") translate per segment.
 */
export function t(text: string): string {
  const exact = zh[text] ?? zh[text.toLowerCase()];
  if (exact !== undefined) return exact;
  if (text.includes(" > ")) {
    return text
      .split(" > ")
      .map((part) => t(part))
      .join(" > ");
  }
  return text;
}

/** `t` for text that may be JSX: only plain strings are translated. */
export function tMaybe<T>(value: T): T | string {
  return typeof value === "string" ? t(value) : value;
}
