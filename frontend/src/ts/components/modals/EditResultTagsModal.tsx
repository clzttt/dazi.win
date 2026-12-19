import { areUnsortedArraysEqual } from "@monkeytype/util/arrays";
import { createEffect, createSignal, For, Show } from "solid-js";

import { updateTags } from "../../collections/results";
import { tr } from "../../i18n";
import { getTags } from "../../queries/tags";
import { getSelectedResult } from "../../states/edit-result-tags";
import { hideLoaderBar, showLoaderBar } from "../../states/loader-bar";
import { hideModal } from "../../states/modals";
import {
  showErrorNotification,
  showSuccessNotification,
} from "../../states/notifications";
import { setResultTagsAfterEdit } from "../../states/result";
import { createErrorMessage } from "../../utils/error";
import { AnimatedModal } from "../common/AnimatedModal";
import { Button } from "../common/Button";

export function EditResultTagsModal() {
  const [selectedTagIds, setSelectedTagIds] = createSignal<Set<string>>(
    new Set([]),
  );

  createEffect(() => {
    const resultTags = getSelectedResult()?.tags ?? [];
    const knownTagIds = new Set(getTags().map((tag) => tag._id));
    const filtered = resultTags.filter((id) => knownTagIds.has(id));
    setSelectedTagIds(new Set(filtered));
  });

  return (
    <AnimatedModal
      id="EditResultTags"
      title={tr("编辑成绩标签", "Edit result tags")}
      modalClass="max-w-xl"
    >
      <div class="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-2">
        <For each={getTags()}>
          {(tag) => (
            <Button
              class="w-full"
              active={selectedTagIds().has(tag._id)}
              onClick={() => {
                const current = new Set(selectedTagIds());
                if (current.has(tag._id)) {
                  current.delete(tag._id);
                } else {
                  current.add(tag._id);
                }
                setSelectedTagIds(current);
              }}
            >
              {/* the user's name for it: never translated */}
              <span>{tag.name}</span>
            </Button>
          )}
        </For>
      </div>
      <Show when={getTags().length === 0}>
        <div class="text-sub">
          {tr(
            "还没有标签：可在 设置 › 标签 中添加。",
            "No tags yet: add some in settings › tags.",
          )}
        </div>
      </Show>
      <Button
        class="w-full"
        text={tr("保存", "save")}
        onClick={() => {
          const selected = getSelectedResult();
          if (selected === null) return;
          const currentTagIds = selected.tags ?? [];
          const newTagIds = [...selectedTagIds()];

          if (areUnsortedArraysEqual(currentTagIds, newTagIds)) {
            hideModal("EditResultTags");
            return;
          }

          showLoaderBar();

          void updateTags({
            resultId: selected._id,
            currentTagIds,
            newTagIds,
            afterUpdate: ({ tagPbs }) => {
              if (selected.source === "resultPage") {
                setResultTagsAfterEdit(newTagIds, tagPbs);
              }
            },
          })
            .then(() =>
              showSuccessNotification(tr("标签已更新", "Tags updated"), {
                durationMs: 2000,
              }),
            )
            .catch((e: unknown) => {
              const message = createErrorMessage(
                e,
                tr("更新标签失败", "Failed to update result tags"),
              );
              showErrorNotification(message);
            })
            .finally(() => {
              hideLoaderBar();
              hideModal("EditResultTags");
            });
        }}
      />
    </AnimatedModal>
  );
}
