import { createSignal, createRoot } from "solid-js";
import { z } from "zod";
import { createEffectOn } from "../hooks/effects";
import { FaSolidIcon } from "../types/font-awesome";
import { isAuthenticated } from "../auth/state";

export const [getLastGeneratedApeKey, setLastGeneratedApeKey] = createSignal<
  string | undefined
>(undefined);

export const AccountSettingsTabSchema = z.enum([
  "account",
  "authentication",
  "blockedUsers",
  "apeKeys",
  "dangerZone",
]);
export type AccountSettingsTab = z.infer<typeof AccountSettingsTabSchema>;

/** The tabs shown, in order: blocked users and ape keys aren't on this
 * site (no friends, no public API). */
type ShownTab = Extract<
  AccountSettingsTab,
  "account" | "authentication" | "dangerZone"
>;

export const accountSettingsTabs: Record<
  ShownTab,
  { icon: FaSolidIcon; text: string }
> = {
  account: { text: "账号", icon: "fa-user" },
  authentication: { text: "登录方式", icon: "fa-key" },
  dangerZone: { text: "危险操作", icon: "fa-exclamation-triangle" },
};

export const [isApeKeysDenied, setApeKeysDenied] = createSignal<
  boolean | undefined
>(undefined);

createRoot(() =>
  createEffectOn(isAuthenticated, (hasUser) => {
    if (!hasUser) {
      setApeKeysDenied(undefined);
    }
  }),
);

/** The account settings url search params, taking strings in. */
export const AccountSettingsSearchSchema = z.object({
  tab: AccountSettingsTabSchema.optional().catch(undefined),
});
