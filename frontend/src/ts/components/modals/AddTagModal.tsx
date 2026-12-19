import { z } from "zod";

import { tr } from "../../i18n";
import { insertTag } from "../../queries/tags";
import { showSimpleModal } from "../../states/simple-modal";
import { ItemNameSchema } from "../../utils/item-name";
import { normalizeName } from "../../utils/strings";

export function showAddTagModal(): void {
  showSimpleModal({
    title: tr("添加标签", "Add new tag"),
    buttonText: tr("添加", "add"),
    schema: z.object({
      tagName: ItemNameSchema,
    }),
    inputs: {
      tagName: {
        type: "text",
        placeholder: tr("标签名，如：练习", "tag name, e.g. practice"),
        preprocess: normalizeName,
      },
    },
    execFn: async ({ tagName }) => {
      const { error } = await insertTag(tagName);
      if (error !== null) {
        return {
          status: "error",
          message: tr("添加标签失败", "Failed to add tag"),
          notificationOptions: { error },
        };
      }

      return {
        status: "success",
        message: tr("标签已添加", "Tag added"),
      };
    },
  });
}
