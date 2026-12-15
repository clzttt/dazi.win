import { JSXElement } from "solid-js";

import { getIsScreenshotting } from "../../../states/core";
import { isFocusMode } from "../../../states/test";
import { cn } from "../../../utils/cn";
import { isLoadingShown } from "../../core/PageSwitcher";
import { Logo } from "./Logo";
import { Nav } from "./Nav";

export function Header(): JSXElement {
  return (
    <header
      class={cn("flex h-8 items-center gap-3", {
        "opacity-0": getIsScreenshotting(),
      })}
      data-ui-element="header"
      data-focused={isFocusMode() ? "" : undefined}
      inert={isLoadingShown()}
    >
      <Logo />
      <div
        aria-hidden="true"
        class={cn(
          "hidden h-4 w-px shrink-0 bg-sub/25 transition-opacity sm:block",
          {
            "opacity-0": isFocusMode(),
          },
        )}
      ></div>
      <Nav />
    </header>
  );
}
