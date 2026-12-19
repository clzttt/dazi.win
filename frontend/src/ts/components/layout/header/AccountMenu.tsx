import { JSXElement, Show } from "solid-js";

import { get as getServerConfiguration } from "../../../ape/server-configuration";
import { signOut } from "../../../auth/actions";
import { useBillingEnabled } from "../../../billing/membership";
import { tr } from "../../../i18n";
import { getUserData } from "../../../queries/user";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { NotificationBubble } from "../../common/NotificationBubble";

type Props = {
  /** classes for the menu's outer element, eg. when to show it */
  class?: string;
  showFriendsNotificationBubble?: boolean;
};

export function AccountMenu(props: Props): JSXElement {
  const billingEnabled = useBillingEnabled();
  const buttonClass =
    "w-full justify-start px-3 py-2 whitespace-nowrap gap-2 bg-transparent";

  return (
    <div
      class={cn(
        "pointer-events-none absolute right-0 z-1000 w-auto text-xs opacity-0 transition-opacity duration-125",
        props.class,
      )}
      data-ui-element="accountMenu"
    >
      <div class="h-3"></div>
      <div
        class="grid grid-flow-row rounded bg-sub-alt ring-6 ring-bg"
        data-ui-element="accountMenu"
      >
        <Button
          text={tr("我的成绩", "User stats")}
          class={buttonClass}
          fa={{
            icon: "fa-chart-line",
            fixedWidth: true,
          }}
          to="/account"
        />
        <Show when={getServerConfiguration()?.connections.enabled}>
          <Button
            text={tr("好友", "Friends")}
            class={`${buttonClass} relative`}
            fa={{
              icon: "fa-user-friends",
              fixedWidth: true,
            }}
            to="/friends"
          >
            <NotificationBubble
              show={props.showFriendsNotificationBubble ?? false}
              variant="center"
              class="right-2 left-auto"
            />
          </Button>
        </Show>
        <Show when={getServerConfiguration()?.users.profiles.enabled}>
          <Button
            text={tr("公开主页", "Public profile")}
            class={buttonClass}
            fa={{
              icon: "fa-globe-americas",
              fixedWidth: true,
            }}
            to="/profile/$uidOrName"
            params={{ uidOrName: getUserData()?.name ?? "" }}
          />
        </Show>
        <Show when={billingEnabled()}>
          <Button
            text={tr("会员", "Pro")}
            class={buttonClass}
            fa={{
              icon: "fa-gem",
              fixedWidth: true,
            }}
            to="/pricing"
          />
        </Show>
        <Button
          text={tr("账号设置", "Account settings")}
          class={buttonClass}
          fa={{
            icon: "fa-cog",
            fixedWidth: true,
          }}
          to="/account-settings"
        />
        <Button
          text={tr("退出登录", "Sign out")}
          class={buttonClass}
          fa={{
            icon: "fa-sign-out-alt",
            fixedWidth: true,
          }}
          onClick={() => {
            signOut();
          }}
        />
      </div>
    </div>
  );
}
