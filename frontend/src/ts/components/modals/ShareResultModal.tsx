import { JSXElement, Show } from "solid-js";

import { tr } from "../../i18n";
import { getUserData } from "../../queries/user";
import { hideModal } from "../../states/modals";
import { getResultToShare } from "../../states/share-result";
import { AnimatedModal } from "../common/AnimatedModal";
import { ShareCard } from "../common/ShareCard";

/** One of the user's results as a picture to copy: from the account page or
 * the result page (signed out too, without a name). */
export function ShareResultModal(): JSXElement {
  return (
    <AnimatedModal
      id="ShareResult"
      title={tr("分享成绩", "Share result")}
      modalClass="max-w-2xl"
    >
      <Show when={getResultToShare()}>
        {(result) => (
          <ShareCard
            name={getUserData()?.name ?? ""}
            result={result()}
            // the modal's backdrop dims the notification
            onCopied={() => hideModal("ShareResult")}
          />
        )}
      </Show>
    </AnimatedModal>
  );
}
