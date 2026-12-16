import { For, JSXElement } from "solid-js";
import { z } from "zod";

import { deleteLocalTag } from "../../../../collections/results";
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
                  balloon={{ text: "清除最好成绩", position: "left" }}
                  fa={{
                    icon: "fa-crown",
                  }}
                  onClick={() => {
                    showSimpleModal({
                      title: "清除最好成绩",
                      text: `确定清除标签「${tag.name}」的最好成绩吗？此操作无法撤销。`,
                      buttonText: "清除",
                      execFn: async () => {
                        const { error } = await clearTagPBs(tag._id);
                        if (error !== null) {
                          return {
                            status: "error",
                            message: "清除最好成绩失败",
                            notificationOptions: { error },
                          };
                        }

                        return {
                          status: "success",
                          message: "已清除最好成绩",
                        };
                      },
                    });
                  }}
                />
                <Button
                  balloon={{ text: "重命名", position: "left" }}
                  fa={{
                    icon: "fa-pen",
                  }}
                  onClick={() => {
                    showSimpleModal({
                      title: "重命名标签",
                      buttonText: "保存",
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
                            message: "重命名标签失败",
                            notificationOptions: { error },
                          };
                        }

                        return {
                          status: "success",
                          message: "标签已重命名",
                        };
                      },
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
                      title: "删除标签",
                      text: `确定删除标签「${tag.name}」吗？已打上它的成绩会去掉这个标签，此操作无法撤销。`,
                      buttonText: "删除",
                      execFn: async () => {
                        const { error } = await deleteTag(tag._id);
                        if (error !== null) {
                          return {
                            status: "error",
                            message: "删除标签失败",
                            notificationOptions: { error },
                          };
                        }
                        await deleteLocalTag({ tagId: tag._id });

                        return {
                          status: "success",
                          message: "标签已删除",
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
