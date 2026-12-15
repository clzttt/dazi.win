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
      class="group/logo -m-2 flex w-max items-center gap-2.5 rounded-[0.8rem] p-2"
      aria-label="打字赢 首页"
      style={{
        "box-sizing": "content-box",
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
          "aspect-square h-8 w-8 shrink-0 bg-main transition-colors",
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
      <div class="hidden flex-col justify-center sm:flex">
        <div
          class={cn(
            "mb-0.5 text-[0.65rem] leading-none tracking-[0.06em] text-sub transition-colors duration-125 group-focus-visible/logo:text-transparent",
            {
              "text-transparent": isFocusMode(),
            },
          )}
          data-ui-element="logoSubtext"
        >
          {isDevEnvironment() ? "localhost" : "dazi.win"}
        </div>
        <h1
          // chinese can break between any two characters: keep it on one line
          class={cn(
            "m-0 whitespace-nowrap text-[1.45rem] font-semibold leading-none tracking-[0.04em] text-text transition-colors duration-250",
            {
              "text-sub": isFocusMode(),
            },
          )}
          data-ui-element="logoText"
        >
          打字赢
        </h1>
      </div>
    </Link>
  );
}
