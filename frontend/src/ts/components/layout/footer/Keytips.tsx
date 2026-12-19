import { JSXElement, Show } from "solid-js";

import { getConfig } from "../../../config/store";
import { tr } from "../../../i18n";
import { isFocusMode } from "../../../states/test";
import { cn } from "../../../utils/cn";
import { CommandlineHotkey } from "../../core/hotkeys/CommandlineHotkey";
import { QuickRestartHotkey } from "../../core/hotkeys/QuickRestartHotkey";

export function Keytips(): JSXElement {
  return (
    <Show when={getConfig.showKeyTips}>
      <div
        // keyboard shortcuts: not on a phone (narrow or touch screens)
        class={cn(
          "mb-8 flex flex-col items-center gap-2 transition-opacity max-sm:hidden pointer-coarse:hidden",
          {
            "opacity-0": isFocusMode(),
          },
        )}
      >
        <div class="flex items-center gap-2">
          <QuickRestartHotkey />
          <span>- {tr("重新开始", "restart test")}</span>
        </div>

        <div class="flex items-center gap-2">
          <CommandlineHotkey />
          <span>- {tr("命令行", "command line")}</span>
        </div>
      </div>
    </Show>
  );
}
