import { Link } from "@tanstack/solid-router";
import { JSXElement } from "solid-js";

import { getRoutePage } from "../../../states/router";
import { isFocusMode } from "../../../states/test";
import { restartTest } from "../../../test/test-logic";
import { cn } from "../../../utils/cn";
import { isDevEnvironment } from "../../../utils/env";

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
      <span class="sr-only sm:hidden">打字赢 首页</span>
      <div class="hidden items-baseline gap-2 sm:flex">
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
        <span
          class={cn(
            "text-[0.8rem] leading-none font-normal tracking-[0.03em] whitespace-nowrap text-sub transition-colors duration-125 group-focus-visible/logo:text-transparent",
            {
              "text-transparent": isFocusMode(),
            },
          )}
          style={{
            "font-family": '"Roboto Mono", monospace',
          }}
          data-ui-element="logoSubtext"
        >
          {isDevEnvironment() ? "localhost" : "dazi.win"}
        </span>
      </div>
    </Link>
  );
}
