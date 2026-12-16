import { useRouteSearch } from "../../../router/search-params";
import {
  AccountSettingsTab,
  accountSettingsTabs,
} from "../../../states/account-settings";

/**
 * The account settings tab, kept in the url. Writes replace the url (no
 * history entry) and are ignored once the route is left.
 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- inferred
export function useAccountSettingsTab() {
  const { search, replace } = useRouteSearch("/account-settings");

  return {
    // a hidden tab (an old link) shows the first
    tab: (): AccountSettingsTab => {
      const tab = search().tab;
      return tab !== undefined && tab in accountSettingsTabs ? tab : "account";
    },
    setTab: (tab: AccountSettingsTab): void => replace(() => ({ tab })),
  };
}
