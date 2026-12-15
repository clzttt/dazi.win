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
      class="group/logo flex h-8 w-max shrink-0 items-center gap-2.5 rounded-[0.5rem] px-1 -ml-1"
      aria-label="打字赢 首页"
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
        class={cn(
          "aspect-square h-7 w-7 shrink-0 bg-main transition-colors",
          {
            "bg-sub": isFocusMode(),
          },
        )}
        style={{
          mask: "url(/images/logo-mark.svg) center / contain no-repeat",
          "-webkit-mask":
            "url(/images/logo-mark.svg) center / contain no-repeat",
        }}
      ></div>
      <div class="hidden items-baseline gap-2 sm:flex">
        <h1
          // chinese can break between any two characters: keep it on one line
          class={cn(
            "m-0 whitespace-nowrap text-[1.35rem] leading-none font-semibold tracking-[0.04em] text-text transition-colors duration-250",
            {
              "text-sub": isFocusMode(),
            },
          )}
          data-ui-element="logoText"
        >
          打字赢
        </h1>
        <span
          class={cn(
            "whitespace-nowrap text-[0.8rem] leading-none font-normal tracking-[0.03em] text-sub/80 transition-colors duration-125 group-focus-visible/logo:text-transparent",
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
