import {
  ConfigSchema,
  PaceCaretCustomSpeedSchema,
} from "@monkeytype/schemas/configs";
import { createForm } from "@tanstack/solid-form";
import { For, JSXElement } from "solid-js";

import {
  configMetadata,
  getOptionSearchKeywords,
} from "../../../../config/metadata";
import { setConfig } from "../../../../config/setters";
import { getConfig } from "../../../../config/store";
import { useSavedIndicator } from "../../../../hooks/useSavedIndicator";
import { tr } from "../../../../i18n";
import { usesLocalResults } from "../../../../local-results/mode";
import { getOptions } from "../../../../utils/zod";
import { Button } from "../../../common/Button";
import { InputField } from "../../../common/form/InputField";
import { fromSchema } from "../../../common/form/utils";
import { SearchableSetting } from "../SearchableSetting";

export function PaceCaret(): JSXElement {
  const savedIndicator = useSavedIndicator();

  const form = createForm(() => ({
    defaultValues: {
      paceCaretCustomSpeed: getConfig.paceCaretCustomSpeed,
    },
    onSubmit: ({ value }) => {
      const val = value.paceCaretCustomSpeed;
      if (val === getConfig.paceCaretCustomSpeed) return;
      if (getConfig.paceCaret !== "off") {
        //
      } else {
        setConfig("paceCaret", "custom");
      }
      savedIndicator.flash();
      setConfig("paceCaretCustomSpeed", val);
    },
  }));

  return (
    <SearchableSetting
      key="paceCaret"
      title={configMetadata.paceCaret.displayString ?? "pace caret"}
      fa={configMetadata.paceCaret.fa}
      extraSearchKeywords={getOptionSearchKeywords("paceCaret")}
      description={
        usesLocalResults()
          ? tr(
              "显示一个匀速移动的配速光标。“平均”取最近 10 次本地成绩的平均速度；“个人最佳”取当前模式下的本地最高纪录。",
              'Displays a caret that moves at a steady pace. "average" uses the average speed of your last 10 local results; "pb" uses your local best in the current mode.',
            )
          : configMetadata.paceCaret.description
      }
      inputs={
        <div class="grid w-full gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void form.handleSubmit();
            }}
          >
            <form.Field
              name="paceCaretCustomSpeed"
              validators={{
                onChange: fromSchema(PaceCaretCustomSpeedSchema),
              }}
              children={(field) => (
                <div class="relative">
                  <InputField
                    field={field}
                    submitOnBlur
                    schema={PaceCaretCustomSpeedSchema}
                    placeholder={"pace caret speed"}
                    type="number"
                    resetToDefaultIfEmptyOnBlur
                  />
                  <savedIndicator.component />
                </div>
              )}
            />
          </form>
          <div class="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-2">
            <For
              each={getOptions(ConfigSchema.shape.paceCaret)?.filter(
                (option) =>
                  !usesLocalResults() ||
                  (option !== "tagPb" && option !== "daily"),
              )}
            >
              {(option) => {
                const optionMeta = configMetadata.paceCaret
                  .optionsMetadata as Record<
                  string,
                  { displayString?: string }
                >;
                const displayString =
                  optionMeta?.[option]?.displayString ?? option;
                return (
                  <Button
                    active={getConfig.paceCaret === option}
                    onClick={() => {
                      if (getConfig.paceCaret === option) return;
                      setConfig("paceCaret", option);
                    }}
                  >
                    {displayString}
                  </Button>
                );
              }}
            </For>
          </div>
        </div>
      }
    />
  );
}
