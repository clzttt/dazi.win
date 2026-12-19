import { createForm } from "@tanstack/solid-form";
import { z } from "zod";

import { tr } from "../../i18n";
import { invalidateMyProfile } from "../../queries/profile";
import { updateProfile, getUserData } from "../../queries/user";
import { hideModal } from "../../states/modals";
import {
  showErrorNotification,
  showSuccessNotification,
} from "../../states/notifications";
import { AnimatedModal } from "../common/AnimatedModal";
import { SubmitButton } from "../common/form/SubmitButton";
import { TextareaField } from "../common/form/TextareaField";
import { fromSchema } from "../common/form/utils";

/** worker/api/profiles.ts: plain text, shown as text */
const MAX_BIO_LENGTH = 250;

/**
 * Edits the bio, the one profile detail on this site (no keyboard, social
 * links, badges or avatar).
 */
export function EditProfile() {
  const userData = getUserData();
  if (userData === undefined) {
    throw new Error("missing user in EditProfile");
  }
  const form = createForm(() => ({
    defaultValues: {
      bio: userData.details?.bio ?? "",
    },
    onSubmit: async ({ value }) => {
      const { error } = await updateProfile({
        details: { bio: value.bio },
        selectedBadgeId: -1,
      });
      if (error !== null) {
        showErrorNotification(tr("保存简介失败", "Failed to save bio"), {
          error,
        });
        return;
      }

      form.reset(value);
      hideModal("EditProfile");
      void invalidateMyProfile();
      showSuccessNotification(tr("简介已保存", "Bio saved"));
    },
  }));

  return (
    <AnimatedModal
      id="EditProfile"
      title={tr("编辑简介", "edit bio")}
      modalClass="max-w-[600px]"
    >
      <form
        class="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <div>
          <label class="mb-[0.25em] block text-sub">{tr("简介", "bio")}</label>
          <form.Field
            name="bio"
            validators={{
              onChange: fromSchema(
                z
                  .string()
                  .max(
                    MAX_BIO_LENGTH,
                    tr(
                      `简介最多 ${MAX_BIO_LENGTH} 个字`,
                      `Bio can be at most ${MAX_BIO_LENGTH} characters`,
                    ),
                  ),
              ),
            }}
          >
            {(field) => (
              <>
                <TextareaField field={field} maxLength={MAX_BIO_LENGTH} />
                <div class="mt-1 text-base text-sub">
                  {field().state.value.length}/{MAX_BIO_LENGTH}
                  {tr(
                    "，会显示在你的公开主页上",
                    ", shown on your public profile",
                  )}
                </div>
              </>
            )}
          </form.Field>
        </div>

        <SubmitButton form={form}>{tr("保存", "save")}</SubmitButton>
      </form>
    </AnimatedModal>
  );
}
