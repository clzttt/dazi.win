import { JSXElement, Show } from "solid-js";

import { getUserData } from "../../../queries/user";
import { UserProfile } from "../profile/UserProfile";

export function MyProfile(): JSXElement {
  return (
    <Show when={getUserData()} fallback="未找到用户">
      {(p) => <UserProfile profile={p()} isAccountPage />}
    </Show>
  );
}
