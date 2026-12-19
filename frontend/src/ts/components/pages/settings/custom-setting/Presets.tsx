import { For, JSXElement } from "solid-js";

import { applyPreset } from "../../../../config/presets";
import { tr } from "../../../../i18n";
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
                  balloon={{
                    text: tr("应用这个预设", "apply preset"),
                    position: "up",
                  }}
                  onClick={() => {
                    void applyPreset(preset._id);
                  }}
                >
                  {/* the user's name for it: never translated */}
                  <span>{preset.name}</span>
                </Button>
                <Button
                  balloon={{ text: tr("编辑", "edit"), position: "left" }}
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
                  balloon={{ text: tr("删除", "delete"), position: "left" }}
                  fa={{
                    icon: "fa-trash",
                  }}
                  onClick={() => {
                    showSimpleModal({
                      title: tr("删除预设", "Delete preset"),
                      text: tr(
                        `确定删除预设「${preset.name}」吗？此操作无法撤销。`,
                        `Are you sure you want to delete preset ${preset.name}? You can't undo this action.`,
                      ),
                      buttonText: tr("删除", "delete"),
                      execFn: async () => {
                        const { error } = await deletePreset({
                          presetId: preset._id,
                        });
                        if (error !== null) {
                          return {
                            status: "error",
                            message: tr(
                              "删除预设失败",
                              "Failed to delete preset",
                            ),
                            notificationOptions: { error },
                          };
                        }

                        return {
                          status: "success",
                          message: tr("预设已删除", "Preset deleted"),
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
