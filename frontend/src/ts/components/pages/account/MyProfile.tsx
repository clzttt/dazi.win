import { JSXElement, Show } from "solid-js";

import { tr } from "../../../i18n";
import { getUserData } from "../../../queries/user";
import { UserProfile } from "../profile/UserProfile";

export function MyProfile(): JSXElement {
  return (
    <Show when={getUserData()} fallback={tr("未找到用户", "user not found")}>
      {(p) => <UserProfile profile={p()} isAccountPage />}
    </Show>
  );
}
