import { UserNameWithoutFilterSchema } from "@monkeytype/schemas/users";
import { createForm } from "@tanstack/solid-form";
import { createSignal, JSXElement, onMount } from "solid-js";

import { queryClient } from "../../../queries";
import { getUserProfile } from "../../../queries/profile";
import { navigate } from "../../../router/navigate";
import { showNoticeNotification } from "../../../states/notifications";
import { InputField } from "../../common/form/InputField";
import { SubmitButton } from "../../common/form/SubmitButton";
import { fromSchema } from "../../common/form/utils";
import { H2 } from "../../common/Headers";

export function ProfileSearchPage(): JSXElement {
  const [isEditable, setEditable] = createSignal(true);

  let inputRef: HTMLInputElement | undefined;

  const form = createForm(() => ({
    defaultValues: {
      username: "",
    },
    onSubmit: async ({ value }) => {
      setEditable(false);
      try {
        void navigate({
          to: "/profile/$uidOrName",
          params: { uidOrName: value.username },
        });
      } finally {
        setEditable(true);
      }
    },
    onSubmitInvalid: () => {
      showNoticeNotification("请输入用户名");
    },
  }));

  onMount(() => {
    inputRef?.focus({ preventScroll: true });
  });

  return (
    <div class="grid min-h-full place-items-center">
      <form
        class="inline-grid w-96 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <div class="text-center">
          <H2 class="text-2xl" text="查找用户" />
        </div>

        <div class="flex w-full gap-2 text-xl">
          <div class="flex-1 text-center">
            <form.Field
              name="username"
              validators={{
                onChange: fromSchema(UserNameWithoutFilterSchema),
                onChangeAsyncDebounceMs: 1000,
                onChangeAsync: async (field) => {
                  try {
                    const result = await queryClient.query(
                      getUserProfile(field.value),
                    );
                    return result !== null ? undefined : "没有这个用户";
                  } catch {
                    return "没有这个用户";
                  }
                },
              }}
              children={(field) => (
                <InputField
                  field={field}
                  placeholder="用户名"
                  autocomplete="new-username"
                  disabled={!isEditable()}
                  ref={(el) => (inputRef = el)}
                />
              )}
            />
          </div>
          <div class="text-center">
            <SubmitButton
              form={form}
              class="shrink"
              fa={{ icon: "fa-chevron-right" }}
              disabled={!isEditable()}
            />
          </div>
        </div>
      </form>
    </div>
  );
}
