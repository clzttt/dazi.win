import { Show } from "solid-js";

import { tr } from "../../../i18n";
import {
  outOfFocusMaxHeight,
  showOutOfFocusWarning,
  testFocusState,
} from "../../../states/test";
import { Fa } from "../../common/Fa";

export function OutOfFocusWarning() {
  const message = () =>
    testFocusState() === "unfocusedWindow"
      ? tr("点击任意位置以激活窗口", "Click anywhere to activate the window")
      : tr("点击这里或按任意键开始", "Click here or press any key to focus");

  return (
    <Show when={showOutOfFocusWarning()}>
      <div
        class="pointer-events-none absolute z-999 flex h-full w-full place-content-center items-center gap-2 text-center text-base select-none"
        style={{
          "max-height":
            outOfFocusMaxHeight() !== undefined
              ? `${outOfFocusMaxHeight()}px`
              : undefined,
        }}
      >
        <div>
          <Fa icon="fa-mouse-pointer" fixedWidth />
        </div>
        <div>{message()}</div>
      </div>
    </Show>
  );
}
