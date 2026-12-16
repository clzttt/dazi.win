import { For, splitProps } from "solid-js";

import { cn } from "../../../utils/cn";
import { Button, ButtonProps } from "../../common/Button";
import { Setting, SettingProps } from "../../common/Setting";

export function Section(
  props: Omit<
    SettingProps,
    "breakpoints" | "inputs" | "key" | "showDeepLink" | "fullWidthInputs"
  > & {
    button?: ButtonProps;
    /** side by side, in place of `button` */
    buttons?: ButtonProps[];
    fullWidth?: boolean;
  },
) {
  const [local, settingsProps] = splitProps(props, [
    "button",
    "buttons",
    "fullWidth",
  ]);
  return (
    <Setting
      {...(settingsProps as SettingProps)}
      showDeepLink={false}
      key={undefined}
      breakpoints={local.fullWidth ? "none" : "narrow"}
      inputs={
        local.buttons !== undefined && local.buttons.length > 0 ? (
          <div class="flex gap-2">
            <For each={local.buttons}>
              {(button) => (
                <Button {...button} class={cn("flex-1", button.class)} />
              )}
            </For>
          </div>
        ) : local.button !== undefined ? (
          <Button {...local.button} class={cn("w-full", local.button?.class)} />
        ) : undefined
      }
    />
  );
}
