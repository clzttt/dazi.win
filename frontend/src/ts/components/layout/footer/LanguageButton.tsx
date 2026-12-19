import { JSXElement } from "solid-js";

import { isEnglishUi, setUiLanguage } from "../../../i18n";
import { Fa } from "../../common/Fa";

/** Switches the interface between Chinese and English. Shows the language it
 * switches to, so each audience reads its own: "English" on the Chinese
 * site, "中文" on the English one. */
export function LanguageButton(): JSXElement {
  const target = isEnglishUi() ? "zh" : "en";
  const label = target === "en" ? "English" : "中文";
  return (
    <button
      type="button"
      class="textButton"
      aria-label={`${label} — Language / 语言`}
      lang={target === "en" ? "en" : "zh-CN"}
      onClick={() => setUiLanguage(target)}
    >
      <Fa icon="fa-globe" fixedWidth />
      <div class="text">{label}</div>
    </button>
  );
}
