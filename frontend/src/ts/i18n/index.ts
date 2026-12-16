import { zh } from "./zh";

/**
 * The Chinese text for an English UI string, or the string itself when it has
 * no translation. Command line paths ("theme > nord") translate per segment.
 */
export function t(text: string): string {
  const exact = zh[text] ?? zh[text.toLowerCase()];
  if (exact !== undefined) return exact;
  // "Theme...", "custom..." : the title with its ellipsis
  if (text.endsWith("...") && text.length > 3) {
    const base = t(text.slice(0, -3));
    if (base !== text.slice(0, -3)) return `${base}...`;
  }
  if (text.includes(" > ")) {
    return text
      .split(" > ")
      .map((part) => t(part))
      .join(" > ");
  }
  // "Failed to sign in: <the server's reason>": the known prefix
  const colon = text.indexOf(": ");
  if (colon > 0) {
    const prefix = text.slice(0, colon);
    const translated = t(prefix);
    if (translated !== prefix) return `${translated}：${text.slice(colon + 2)}`;
  }
  return text;
}

/** A command's display text: names (themes, fonts...) stay as they are. */
export function tCommand(command: {
  display: string;
  noTranslate?: boolean;
}): string {
  return command.noTranslate === true ? command.display : t(command.display);
}

/** `t` for text that may be JSX: only plain strings are translated. */
export function tMaybe<T>(value: T): T | string {
  return typeof value === "string" ? t(value) : value;
}
