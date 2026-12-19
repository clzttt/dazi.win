import { Link } from "@tanstack/solid-router";
import { JSXElement } from "solid-js";

import { tr } from "../../../i18n";
import { getRoutePage } from "../../../states/router";
import { isFocusMode } from "../../../states/test";
import { restartTest } from "../../../test/test-logic";
import { cn } from "../../../utils/cn";

export function Logo(): JSXElement {
  return (
    <Link
      to="/"
      class="group/logo -ml-1 flex h-8 w-max shrink-0 items-center gap-2.5 rounded-[0.5rem] px-1"
      style={{
        "font-family":
          '"Lexend Deca", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif',
      }}
      data-ui-element="logo"
      onClick={() => {
        if (getRoutePage() === "test") void restartTest();
      }}
    >
      <div
        aria-hidden="true"
        class={cn("aspect-square h-7 w-7 shrink-0 bg-main transition-colors", {
          "bg-sub": isFocusMode(),
        })}
        style={{
          mask: "url(/images/logo-mark.svg) center / contain no-repeat",
          "-webkit-mask":
            "url(/images/logo-mark.svg) center / contain no-repeat",
        }}
      ></div>
      {/* the link's name where the text below is hidden; no aria-label, which
      would hide the visible text from voice control */}
      <span class="sr-only sm:hidden">{tr("打字赢 首页", "打字赢 home")}</span>
      <div class="hidden items-center sm:flex">
        {/* not the h1: each page has its own (vite-plugins/seo.ts) */}
        <div
          // chinese can break between any two characters: keep it on one line
          class={cn(
            "m-0 text-[1.35rem] leading-none font-semibold tracking-[0.04em] whitespace-nowrap text-text transition-colors duration-250",
            {
              "text-sub": isFocusMode(),
            },
          )}
          data-ui-element="logoText"
        >
          打字赢
        </div>
      </div>
    </Link>
  );
}
