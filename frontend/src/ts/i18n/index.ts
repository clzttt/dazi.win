import { zh } from "./zh";

/** The interface language: Chinese by default, English on request. The
 * typing test's word language is a separate setting (`language`). */
export type UiLanguage = "zh" | "en";

const STORAGE_KEY = "uiLanguage";

/** `?lang=en|zh` wins (an English link for reviewers), then the choice saved
 * in this browser, else Chinese. Never the browser's language: crawlers
 * browse in English and should keep seeing the Chinese site. */
export function resolveUiLanguage(
  search: string,
  stored: string | null,
): UiLanguage {
  const param = new URLSearchParams(search).get("lang");
  if (param === "en" || param === "zh") return param;
  return stored === "en" ? "en" : "zh";
}

function detectUiLanguage(): UiLanguage {
  try {
    const lang = resolveUiLanguage(
      window.location.search,
      window.localStorage.getItem(STORAGE_KEY),
    );
    if (new URLSearchParams(window.location.search).has("lang")) {
      window.localStorage.setItem(STORAGE_KEY, lang);
    }
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    return lang;
  } catch {
    return "zh";
  }
}

let current: UiLanguage = detectUiLanguage();

export function getUiLanguage(): UiLanguage {
  return current;
}

export function isEnglishUi(): boolean {
  return current === "en";
}

/** For tests: switch without saving or reloading. */
export function applyUiLanguage(lang: UiLanguage): void {
  current = lang;
}

/** Saves the choice and reloads: the interface reads the language once, when
 * it renders. Drops `?lang=` so the saved choice applies. */
export function setUiLanguage(lang: UiLanguage): void {
  window.localStorage.setItem(STORAGE_KEY, lang);
  const url = new URL(window.location.href);
  url.searchParams.delete("lang");
  window.location.replace(url.toString());
}

/** Text written for this fork in both languages: `tr("中文", "English")`. */
export function tr(zhText: string, enText: string): string {
  return current === "en" ? enText : zhText;
}

/**
 * The Chinese text for an English UI string, or the string itself when it has
 * no translation (or the interface is in English). Command line paths
 * ("theme > nord") translate per segment.
 */
export function t(text: string): string {
  if (current === "en") return text;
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
