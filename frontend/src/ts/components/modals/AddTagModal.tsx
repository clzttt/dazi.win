import { z } from "zod";

import { insertTag } from "../../queries/tags";
import { showSimpleModal } from "../../states/simple-modal";
import { ItemNameSchema } from "../../utils/item-name";
import { normalizeName } from "../../utils/strings";

export function showAddTagModal(): void {
  showSimpleModal({
    title: "添加标签",
    buttonText: "添加",
    schema: z.object({
      tagName: ItemNameSchema,
    }),
    inputs: {
      tagName: {
        type: "text",
        placeholder: "标签名，如：练习",
        preprocess: normalizeName,
      },
    },
    execFn: async ({ tagName }) => {
      const { error } = await insertTag(tagName);
      if (error !== null) {
        return {
          status: "error",
          message: "添加标签失败",
          notificationOptions: { error },
        };
      }

      return {
        status: "success",
        message: "标签已添加",
      };
    },
  });
}
