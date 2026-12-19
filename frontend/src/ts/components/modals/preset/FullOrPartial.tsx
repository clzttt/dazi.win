import {
  type ConfigGroupName,
  ConfigGroupNameSchema,
} from "@monkeytype/schemas/configs";
import { PresetType } from "@monkeytype/schemas/presets";
import { For, JSXElement, Show } from "solid-js";

import { tr } from "../../../i18n";
import { Button } from "../../common/Button";

/** The settings groups (settings page sections), as shown. */
const GROUP_NAMES: Record<ConfigGroupName, string> = {
  test: tr("测试", "test"),
  behavior: tr("行为", "behavior"),
  input: tr("输入", "input"),
  sound: tr("声音", "sound"),
  caret: tr("光标", "caret"),
  appearance: tr("外观", "appearance"),
  theme: tr("主题", "theme"),
  hideElements: tr("隐藏元素", "hide elements"),
  hidden: tr("其他", "other"),
  ads: tr("广告", "ads"),
};

export function FullOrPartial(props: {
  type: PresetType;
  onTypeChange: (type: PresetType) => void;
  renderCheckbox: (group: string, label: string) => JSXElement;
}): JSXElement {
  return (
    <div class="grid gap-2 text-xs">
      <div class="text-sub">{tr("预设类型", "preset type")}</div>
      <div class="grid grid-cols-2 gap-2">
        <Button
          text={tr("全部设置", "full")}
          active={props.type === "full"}
          onClick={() => props.onTypeChange("full")}
        />
        <Button
          text={tr("部分设置", "partial")}
          active={props.type === "partial"}
          onClick={() => props.onTypeChange("partial")}
        />
      </div>
      <Show when={props.type === "partial"}>
        <div class="text-sub">
          {tr("包含的设置分组", "included setting groups")}
        </div>
        <div class="grid grid-cols-2 gap-y-2">
          <For each={ConfigGroupNameSchema.options}>
            {(group) => props.renderCheckbox(group, GROUP_NAMES[group])}
          </For>
        </div>
      </Show>
    </div>
  );
}
