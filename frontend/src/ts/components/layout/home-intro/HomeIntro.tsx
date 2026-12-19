import { JSXElement, Show } from "solid-js";
import { homeHtml } from "virtual:seo-content";

import { isEnglishUi } from "../../../i18n";

/**
 * The home page text (content/index.md), below the first screen of the
 * test page. Crawlers without JavaScript get the same text prerendered in
 * index.html (vite-plugins/seo.ts). The text is Chinese only, so the
 * English interface leaves it out.
 */
export function HomeIntro(): JSXElement {
  return (
    <Show when={!isEnglishUi()}>
      <section
        aria-label="关于打字赢"
        class={[
          "content-grid pt-8 pb-24 font-reading leading-[1.85] text-sub",
          "[&_code]:font-mono [&_pre]:font-mono",
          "[&_a]:text-main [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-text",
          "[&_h1]:mb-4 [&_h1]:text-[1.75rem] [&_h1]:leading-snug [&_h1]:text-main",
          "[&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:text-main",
          "[&_h3]:mt-6 [&_h3]:mb-1 [&_h3]:text-base [&_h3]:text-text",
          "[&_strong]:font-normal [&_strong]:text-text",
          "[&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6",
          "[&_table]:my-4 [&_table]:w-full [&_table]:border-collapse",
          "[&_td]:border [&_td]:border-sub-alt [&_td]:px-3 [&_td]:py-2",
          "[&_th]:border [&_th]:border-sub-alt [&_th]:bg-sub-alt [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-normal [&_th]:text-text",
        ].join(" ")}
      >
        {/* oxlint-disable-next-line solid/no-innerhtml -- built from our own Markdown */}
        <div class="max-w-[52rem]" innerHTML={homeHtml}></div>
      </section>
    </Show>
  );
}
