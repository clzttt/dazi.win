import {
  type ConfigGroupName,
  ConfigGroupNameSchema,
} from "@monkeytype/schemas/configs";
import { PresetType } from "@monkeytype/schemas/presets";
import { For, JSXElement, Show } from "solid-js";

import { Button } from "../../common/Button";

/** The settings groups (settings page sections), as shown. */
const GROUP_NAMES: Record<ConfigGroupName, string> = {
  test: "测试",
  behavior: "行为",
  input: "输入",
  sound: "声音",
  caret: "光标",
  appearance: "外观",
  theme: "主题",
  hideElements: "隐藏元素",
  hidden: "其他",
  ads: "广告",
};

export function FullOrPartial(props: {
  type: PresetType;
  onTypeChange: (type: PresetType) => void;
  renderCheckbox: (group: string, label: string) => JSXElement;
}): JSXElement {
  return (
    <div class="grid gap-2 text-xs">
      <div class="text-sub">预设类型</div>
      <div class="grid grid-cols-2 gap-2">
        <Button
          text="全部设置"
          active={props.type === "full"}
          onClick={() => props.onTypeChange("full")}
        />
        <Button
          text="部分设置"
          active={props.type === "partial"}
          onClick={() => props.onTypeChange("partial")}
        />
      </div>
      <Show when={props.type === "partial"}>
        <div class="text-sub">包含的设置分组</div>
        <div class="grid grid-cols-2 gap-y-2">
          <For each={ConfigGroupNameSchema.options}>
            {(group) => props.renderCheckbox(group, GROUP_NAMES[group])}
          </For>
        </div>
      </Show>
    </div>
  );
}
