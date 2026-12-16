import { For, JSXElement } from "solid-js";

import { applyPreset } from "../../../../config/presets";
import { deletePreset, getPresets } from "../../../../queries/presets";
import { showEditPresetModal } from "../../../../states/edit-preset-modal";
import { showModal } from "../../../../states/modals";
import { showSimpleModal } from "../../../../states/simple-modal";
import { Button } from "../../../common/Button";
import { SearchableSetting } from "../SearchableSetting";

export function Presets(): JSXElement {
  return (
    <SearchableSetting
      key="presets"
      title="presets"
      description="Create settings presets that can be applied with one click. Remember to edit your preset if you make any changes - they don't save on their own."
      fa={{
        icon: "fa-sliders-h",
      }}
      inputs={
        <div class="grid gap-2">
          <For each={getPresets()}>
            {(preset) => (
              <div class="grid grid-cols-[1fr_auto_auto] gap-2">
                <Button
                  balloon={{ text: "应用这个预设", position: "up" }}
                  onClick={() => {
                    void applyPreset(preset._id);
                  }}
                >
                  {/* the user's name for it: never translated */}
                  <span>{preset.name}</span>
                </Button>
                <Button
                  balloon={{ text: "编辑", position: "left" }}
                  fa={{
                    icon: "fa-pen",
                  }}
                  onClick={() => {
                    showEditPresetModal({
                      presetId: preset._id,
                      name: preset.name,
                    });
                  }}
                />
                <Button
                  balloon={{ text: "删除", position: "left" }}
                  fa={{
                    icon: "fa-trash",
                  }}
                  onClick={() => {
                    showSimpleModal({
                      title: "删除预设",
                      text: `确定删除预设「${preset.name}」吗？此操作无法撤销。`,
                      buttonText: "删除",
                      execFn: async () => {
                        const { error } = await deletePreset({
                          presetId: preset._id,
                        });
                        if (error !== null) {
                          return {
                            status: "error",
                            message: "删除预设失败",
                            notificationOptions: { error },
                          };
                        }

                        return {
                          status: "success",
                          message: "预设已删除",
                        };
                      },
                    });
                  }}
                />
              </div>
            )}
          </For>
          <Button
            text="add preset"
            onClick={() => {
              showModal("AddPresetModal");
            }}
          />
        </div>
      }
    />
  );
}
