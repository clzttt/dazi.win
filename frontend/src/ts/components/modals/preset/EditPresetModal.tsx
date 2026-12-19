import {
  ConfigGroupName,
  ConfigGroupNameSchema,
} from "@monkeytype/schemas/configs";
import { PresetType } from "@monkeytype/schemas/presets";
import { createForm } from "@tanstack/solid-form";
import { createSignal, JSXElement, Show } from "solid-js";

import { createEffectOn } from "../../../hooks/effects";
import { tr } from "../../../i18n";
import { editPreset, getPreset } from "../../../queries/presets";
import { editPresetData } from "../../../states/edit-preset-modal";
import { hideLoaderBar, showLoaderBar } from "../../../states/loader-bar";
import { hideModal, isModalOpen } from "../../../states/modals";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../../../states/notifications";
import { ItemNameSchema } from "../../../utils/item-name";
import { normalizeName } from "../../../utils/strings";
import { AnimatedModal } from "../../common/AnimatedModal";
import { Checkbox } from "../../common/form/Checkbox";
import { InputField } from "../../common/form/InputField";
import { SubmitButton } from "../../common/form/SubmitButton";
import { fromSchema } from "../../common/form/utils";
import { FullOrPartial } from "./FullOrPartial";
import {
  getActiveSettingGroups,
  getCheckboxes,
  buildPresetConfig,
} from "./preset-modal-utils";

export function EditPresetModal(): JSXElement {
  const [presetType, setPresetType] = createSignal<PresetType>("full");

  const form = createForm(() => ({
    defaultValues: {
      presetName: "",
      updateConfig: false,
      ...Object.fromEntries(
        ConfigGroupNameSchema.options.map((key) => [key, true]),
      ),
    } as { presetName: string; updateConfig: boolean } & Record<
      ConfigGroupName,
      boolean
    >,
    onSubmit: async ({ value }) => {
      const data = editPresetData();
      if (data === null) return;

      const parsedName = ItemNameSchema.safeParse(
        normalizeName(value.presetName),
      );
      if (!parsedName.success) {
        showNoticeNotification(
          tr(
            "预设名不合法：只能用中英文和数字，可用 _ 或 - 连接",
            "Invalid preset name: only letters and digits, joined by _ or -",
          ),
        );
        return;
      }

      const checkboxes = getCheckboxes(value);
      if (
        value.updateConfig &&
        presetType() === "partial" &&
        Object.values(checkboxes).every((v) => !v)
      ) {
        showNoticeNotification(
          tr(
            "部分设置的预设至少要选一个设置分组",
            "A partial preset needs at least one setting group",
          ),
        );
        return;
      }

      hideModal("EditPresetModal");
      showLoaderBar();

      let result;
      if (value.updateConfig) {
        const configChanges = buildPresetConfig(presetType(), checkboxes);
        const activeSettingGroups: ConfigGroupName[] | null =
          presetType() === "partial"
            ? getActiveSettingGroups(checkboxes)
            : null;
        result = await editPreset({
          presetId: data.presetId,
          name: parsedName.data,
          config: configChanges,
          settingGroups: activeSettingGroups,
        });
      } else {
        result = await editPreset({
          presetId: data.presetId,
          name: parsedName.data,
        });
      }
      if (result.error === null) {
        showSuccessNotification(tr("预设已更新", "Preset updated"));
      } else {
        showErrorNotification(tr("更新预设失败", "Failed to update preset"), {
          error: result.error,
        });
      }

      hideLoaderBar();
    },
  }));

  createEffectOn(
    () => isModalOpen("EditPresetModal"),
    (open) => {
      if (!open) return;
      const data = editPresetData();
      if (data === null) return;

      form.reset();
      form.setFieldValue("presetName", data.name);

      const preset = getPreset(data.presetId);
      if (preset === undefined) return;

      if (preset.settingGroups === undefined || preset.settingGroups === null) {
        setPresetType("full");
        for (const key of ConfigGroupNameSchema.options) {
          form.setFieldValue(key, true);
        }
      } else {
        setPresetType("partial");
        for (const key of ConfigGroupNameSchema.options) {
          form.setFieldValue(key, preset.settingGroups.includes(key));
        }
      }
    },
  );

  const isUpdateConfig = () => {
    const formValues = form.useSelector((s) => s.values);
    return formValues().updateConfig;
  };

  return (
    <AnimatedModal id="EditPresetModal" title={tr("编辑预设", "Edit preset")}>
      <form
        class="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <form.Field
          name="presetName"
          validators={{
            onChange: fromSchema(ItemNameSchema, { convert: normalizeName }),
          }}
          children={(field) => (
            <InputField
              field={field}
              placeholder={tr("预设名", "preset name")}
              autocomplete="off"
            />
          )}
        />
        <form.Field name="updateConfig">
          {(field) => (
            <Checkbox
              field={field}
              label={tr(
                "用当前设置更新这个预设",
                "change preset to current settings",
              )}
            />
          )}
        </form.Field>
        <Show when={isUpdateConfig()}>
          <FullOrPartial
            type={presetType()}
            onTypeChange={setPresetType}
            renderCheckbox={(group, label) => (
              <form.Field name={group as ConfigGroupName}>
                {(field) => <Checkbox field={field} label={label} />}
              </form.Field>
            )}
          />
        </Show>
        <SubmitButton form={form} variant="button" text={tr("保存", "save")} />
      </form>
    </AnimatedModal>
  );
}
