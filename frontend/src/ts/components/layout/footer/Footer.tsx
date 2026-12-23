import { JSXElement, Show } from "solid-js";

import { useBillingEnabled } from "../../../billing/membership";
import { forkFeatures, forkInfo } from "../../../constants/fork";
import { tr } from "../../../i18n";
import { getIsScreenshotting } from "../../../states/core";
import { showModal } from "../../../states/modals";
import { getVisiblePage } from "../../../states/router";
import { isFocusMode } from "../../../states/test";
import { cn } from "../../../utils/cn";
import { isDevEnvironment } from "../../../utils/env";
import { Button } from "../../common/Button";
import { isLoadingShown } from "../../core/PageSwitcher";
import { Keytips } from "./Keytips";
import { LanguageButton } from "./LanguageButton";
import { ThemeIndicator } from "./ThemeIndicator";
import { VersionButton } from "./VersionButton";

export function Footer(): JSXElement {
  const billingEnabled = useBillingEnabled();
  return (
    <footer
      class={cn("relative text-xs text-sub", {
        "opacity-0": getIsScreenshotting(),
        // until the first page mounts: a long page would push it down from
        // the bottom of the screen (a layout shift)
        invisible: getVisiblePage() === "loading",
      })}
      data-focused={isFocusMode() ? "" : undefined}
      inert={isLoadingShown()}
    >
      <Keytips />

      <div
        class={cn("-m-2 flex justify-between gap-8 transition-opacity", {
          "opacity-0": isFocusMode(),
        })}
      >
        <div class="grid grid-cols-1 justify-items-start xs:grid-cols-2 sm:grid-cols-4 lg:flex">
          <Button
            variant="text"
            text="contact"
            fa={{
              icon: "fa-envelope",
              fixedWidth: true,
            }}
            onClick={() => showModal("Contact")}
          />
          <Button
            variant="text"
            text="support@dazi.win"
            fa={{
              icon: "fa-at",
              fixedWidth: true,
            }}
            href="mailto:support@dazi.win"
          />
          <Button
            variant="text"
            text="github"
            fa={{
              icon: "fa-code",
              fixedWidth: true,
            }}
            href={forkInfo.repoUrl}
          />
          <Show when={billingEnabled()}>
            <Button
              variant="text"
              text={tr("会员", "pro")}
              fa={{
                icon: "fa-gem",
                fixedWidth: true,
              }}
              to="/pricing"
            />
          </Show>
          <Button
            variant="text"
            text={tr("打字教程", "guides")}
            fa={{
              icon: "fa-book",
              fixedWidth: true,
            }}
            href="/guide"
          />
          <Button
            variant="text"
            text="terms"
            fa={{
              icon: "fa-file-contract",
              fixedWidth: true,
            }}
            href="/terms-of-service"
          />
          <Button
            href="/security-policy"
            variant="text"
            text="security"
            fa={{
              icon: "fa-shield-alt",
              fixedWidth: true,
            }}
          />
          <Button
            href="/privacy-policy"
            variant="text"
            text="privacy"
            fa={{
              icon: "fa-lock",
              fixedWidth: true,
            }}
          />
        </div>
        <div class="flex flex-col items-end text-right lg:flex-row">
          <LanguageButton />
          <ThemeIndicator />
          {/* without the upstream release check it has no version to show */}
          <Show when={forkFeatures.upstreamVersionCheck || isDevEnvironment()}>
            <VersionButton />
          </Show>
        </div>
      </div>
    </footer>
  );
}
