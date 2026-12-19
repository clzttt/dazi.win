import { For, JSXElement } from "solid-js";
import { z } from "zod";

import { deleteLocalTag } from "../../../../collections/results";
import { tr } from "../../../../i18n";
import {
  clearTagPBs,
  deleteTag,
  getTags,
  isTagActive,
  toggleTagActive,
  updateTagName,
} from "../../../../queries/tags";
import { showSimpleModal } from "../../../../states/simple-modal";
import { ItemNameSchema } from "../../../../utils/item-name";
import { normalizeName } from "../../../../utils/strings";
import { Button } from "../../../common/Button";
import { showAddTagModal } from "../../../modals/AddTagModal";
import { SearchableSetting } from "../SearchableSetting";

export function Tags(): JSXElement {
  return (
    <SearchableSetting
      key="tags"
      title="tags"
      description="With tags, you can compare how fast you're typing in different situations. You can see your active tags above the test words. They will remain active until you deactivate them, or refresh the page."
      fa={{
        icon: "fa-tags",
      }}
      inputs={
        <div class="grid gap-2">
          <For each={getTags()}>
            {(tag) => (
              <div class="grid grid-cols-[1fr_auto_auto_auto] gap-2">
                <Button
                  active={isTagActive(tag._id)}
                  onClick={() => {
                    toggleTagActive(tag._id);
                  }}
                >
                  {/* the user's name for it: never translated */}
                  <span>{tag.name}</span>
                </Button>
                <Button
                  balloon={{
                    text: tr("清除最好成绩", "clear pb"),
                    position: "left",
                  }}
                  fa={{
                    icon: "fa-crown",
                  }}
                  onClick={() => {
                    showSimpleModal({
                      title: tr("清除最好成绩", "Clear tag PB"),
                      text: tr(
                        `确定清除标签「${tag.name}」的最好成绩吗？此操作无法撤销。`,
                        `Are you sure you want to clear the PB for tag ${tag.name}? You can't undo this action.`,
                      ),
                      buttonText: tr("清除", "clear"),
                      execFn: async () => {
                        const { error } = await clearTagPBs(tag._id);
                        if (error !== null) {
                          return {
                            status: "error",
                            message: tr(
                              "清除最好成绩失败",
                              "Failed to clear tag PB",
                            ),
                            notificationOptions: { error },
                          };
                        }

                        return {
                          status: "success",
                          message: tr("已清除最好成绩", "Tag PB cleared"),
                        };
                      },
                    });
                  }}
                />
                <Button
                  balloon={{ text: tr("重命名", "rename"), position: "left" }}
                  fa={{
                    icon: "fa-pen",
                  }}
                  onClick={() => {
                    showSimpleModal({
                      title: tr("重命名标签", "Rename tag"),
                      buttonText: tr("保存", "save"),
                      focusFirstInput: "focusAndSelect",
                      schema: z.object({ tagName: ItemNameSchema }),
                      inputs: {
                        tagName: {
                          type: "text",
                          initVal: tag.name,
                          preprocess: normalizeName,
                        },
                      },
                      execFn: async ({ tagName }) => {
                        const { error } = await updateTagName(tag._id, tagName);
                        if (error !== null) {
                          return {
                            status: "error",
                            message: tr(
                              "重命名标签失败",
                              "Failed to rename tag",
                            ),
                            notificationOptions: { error },
                          };
                        }

                        return {
                          status: "success",
                          message: tr("标签已重命名", "Tag renamed"),
                        };
                      },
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
                      title: tr("删除标签", "Delete tag"),
                      text: tr(
                        `确定删除标签「${tag.name}」吗？已打上它的成绩会去掉这个标签，此操作无法撤销。`,
                        `Are you sure you want to delete tag ${tag.name}? It will be removed from your results. You can't undo this action.`,
                      ),
                      buttonText: tr("删除", "delete"),
                      execFn: async () => {
                        const { error } = await deleteTag(tag._id);
                        if (error !== null) {
                          return {
                            status: "error",
                            message: tr("删除标签失败", "Failed to delete tag"),
                            notificationOptions: { error },
                          };
                        }
                        await deleteLocalTag({ tagId: tag._id });

                        return {
                          status: "success",
                          message: tr("标签已删除", "Tag deleted"),
                        };
                      },
                    });
                  }}
                />
              </div>
            )}
          </For>
          <Button
            text="add tag"
            onClick={() => {
              showAddTagModal();
            }}
          />
        </div>
      }
    />
  );
}
