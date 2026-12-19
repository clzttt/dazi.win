import {
  ConfigGroupName,
  ConfigGroupNameSchema,
} from "@monkeytype/schemas/configs";
import { PresetType } from "@monkeytype/schemas/presets";
import { createForm } from "@tanstack/solid-form";
import { createSignal, JSXElement } from "solid-js";

import { createEffectOn } from "../../../hooks/effects";
import { tr } from "../../../i18n";
import { addPreset } from "../../../queries/presets";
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
import { allFieldsMandatory, fromSchema } from "../../common/form/utils";
import { FullOrPartial } from "./FullOrPartial";
import {
  getActiveSettingGroups,
  getCheckboxes,
  buildPresetConfig,
} from "./preset-modal-utils";

export function AddPresetModal(): JSXElement {
  const [presetType, setPresetType] = createSignal<PresetType>("full");

  const form = createForm(() => ({
    defaultValues: {
      presetName: "",
      ...Object.fromEntries(
        ConfigGroupNameSchema.options.map((key) => [key, true]),
      ),
    } as { presetName: string } & Record<ConfigGroupName, boolean>,
    /*
    validators: {
      onChange: ({ value }) => {
        if (
          presetType() === "partial" &&
          Object.values(getCheckboxes(value)).every((v) => !v)
        ) {
          return "部分设置的预设至少要选一个设置分组";
        }
        return undefined;
      },
    },*/
    validators: {
      onChange: allFieldsMandatory(),
    },
    onSubmit: async ({ value }) => {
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

      //obsolete if we add form level validation
      if (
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

      const configChanges = buildPresetConfig(presetType(), checkboxes);
      const activeSettingGroups = getActiveSettingGroups(checkboxes);

      hideModal("AddPresetModal");
      showLoaderBar();

      const { error } = await addPreset({
        name: parsedName.data,
        config: configChanges,
        settingGroups:
          presetType() === "partial" ? activeSettingGroups : undefined,
      });
      if (error === null) {
        showSuccessNotification(tr("预设已添加", "Preset added"), {
          durationMs: 2000,
        });
      } else {
        showErrorNotification(tr("添加预设失败", "Failed to add preset"), {
          error,
        });
      }

      hideLoaderBar();
    },
  }));

  createEffectOn(
    () => isModalOpen("AddPresetModal"),
    (open) => {
      if (open) {
        form.reset();
        setPresetType("full");
      }
    },
  );

  //  const formErrorMap = form.useStore((state) => state.errorMap);

  return (
    <AnimatedModal id="AddPresetModal" title={tr("添加预设", "Add new preset")}>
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
        <FullOrPartial
          type={presetType()}
          onTypeChange={setPresetType}
          renderCheckbox={(group, label) => (
            <form.Field name={group as ConfigGroupName}>
              {(field) => <Checkbox field={field} label={label} />}
            </form.Field>
          )}
        />
        {/*
        <Show when={formErrorMap().onChange} fallback={null}>
          <div>{formErrorMap().onChange}</div>
        </Show>
        */}
        <SubmitButton form={form} variant="button" text={tr("添加", "add")} />
      </form>
    </AnimatedModal>
  );
}
