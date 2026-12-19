import { UserNameSchema } from "@monkeytype/schemas/users";
import { createForm } from "@tanstack/solid-form";

import Ape from "../../ape";
import {
  cancelThirdPartySignUp,
  completeThirdPartySignUp,
} from "../../auth/actions";
import { getPendingSignUpUser } from "../../auth/state";
import { createEffectOn } from "../../hooks/effects";
import { tr } from "../../i18n";
import { hideModal, ModalId, showModal } from "../../states/modals";
import { showNoticeNotification } from "../../states/notifications";
import { remoteValidationForm } from "../../utils/remote-validation";
import { AnimatedModal } from "../common/AnimatedModal";
import { InputField } from "../common/form/InputField";
import { SubmitButton } from "../common/form/SubmitButton";
import { allFieldsMandatory, fromSchema } from "../common/form/utils";

const modalId: ModalId = "ThirdPartySignUp";

/** A new third party user picks a name; opens while a sign up is pending. */
export function ThirdPartySignUpModal() {
  createEffectOn(getPendingSignUpUser, (user) => {
    if (user !== undefined) showModal(modalId);
  });

  const form = createForm(() => ({
    defaultValues: {
      username: "",
    },
    onSubmit: async ({ value }) => apply(value),
    onSubmitInvalid: () => {
      showNoticeNotification("Please fill in all fields");
    },
    validators: {
      onChange: allFieldsMandatory(),
    },
  }));

  return (
    <AnimatedModal
      id={modalId}
      title={tr("设置用户名", "choose a username")}
      mode="dialog"
      afterHide={() => void afterHide()}
    >
      <p>
        {tr(
          "欢迎来到打字赢！请先设置一个用户名：1–16 位字母、数字、下划线、点或连字符，设置后其他人会看到它。",
          "Welcome to 打字赢! Please choose a username: 1–16 letters, numbers, underscores, dots or hyphens. Other people will see it.",
        )}
      </p>
      <form
        class="flex flex-col justify-center gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <form.Field
          name="username"
          validators={{
            onChange: fromSchema(UserNameSchema),
            onChangeAsyncDebounceMs: 1000,
            onChangeAsync: remoteValidationForm(
              async (name: string) =>
                Ape.users.getNameAvailability({ params: { name } }),
              { check: (data) => data.available || "Name not available" },
            ),
          }}
          children={(field) => (
            <InputField field={field} placeholder="username" type="input" />
          )}
        />
        <SubmitButton form={form} text="continue" />
      </form>
    </AnimatedModal>
  );
}

async function afterHide(): Promise<void> {
  await cancelThirdPartySignUp();
}

async function apply(options: { username: string }): Promise<void> {
  try {
    await completeThirdPartySignUp(options.username);
  } finally {
    hideModal(modalId);
  }
}
