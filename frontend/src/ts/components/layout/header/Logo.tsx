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
      class="group/logo -m-2 flex h-6 w-max gap-2 rounded-[0.8rem] p-2"
      aria-label="打字赢 首页"
      style={{
        "box-sizing": "content-box",
        "font-family": "Lexend Deca ,sans-serif",
      }}
      data-ui-element="logo"
      onClick={() => {
        if (getRoutePage() === "test") void restartTest();
      }}
    >
      <div
        aria-hidden="true"
        class={cn("aspect-square h-full bg-main transition-colors", {
          "bg-sub": isFocusMode(),
        })}
        style={{
          mask: "url(/images/logo-mark.svg) center / contain no-repeat",
          "-webkit-mask":
            "url(/images/logo-mark.svg) center / contain no-repeat",
        }}
      ></div>
      <div class="hidden h-6 place-content-center text-[2rem] leading-0 sm:grid">
        <div
          class={cn(
            "-mt-[1.65em] hidden pl-[0.5em] text-[0.315em] leading-0 text-sub transition-colors duration-125 group-focus-visible/logo:text-transparent lg:block",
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
            "-mt-[0.11em] whitespace-nowrap text-text transition-colors duration-250",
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
