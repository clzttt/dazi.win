import { createMemo, createSignal, JSXElement, Show } from "solid-js";

import { getUserId } from "../../../auth/state";
import { refetchResults } from "../../../collections/results";
import { tr } from "../../../i18n";
import { localResults, localResultsLoaded } from "../../../local-results/store";
import {
  countUnsynced,
  markHandled,
  syncLocalResults,
} from "../../../local-results/sync";
import { refreshUserData } from "../../../queries/user";
import { hideLoaderBar, showLoaderBar } from "../../../states/loader-bar";
import {
  showErrorNotification,
  showSuccessNotification,
} from "../../../states/notifications";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

/**
 * Offers to move the results kept in this browser (played as a guest) to
 * the signed in account, once per account and batch of new results.
 */
export function SyncLocalResultsNotice(): JSXElement {
  // bumped when the user deals with the offer: the count is re-read
  const [handled, setHandled] = createSignal(0);
  const [isSyncing, setSyncing] = createSignal(false);

  const unsynced = createMemo((): number => {
    handled();
    const uid = getUserId();
    if (uid === null || !localResultsLoaded()) return 0;
    // reactive on the results too: one saved as a guest is offered next time
    localResults();
    return countUnsynced(uid);
  });

  const dismiss = (): void => {
    const uid = getUserId();
    if (uid === null) return;
    markHandled(uid);
    setHandled((n) => n + 1);
  };

  const sync = async (): Promise<void> => {
    const uid = getUserId();
    if (uid === null) return;
    setSyncing(true);
    showLoaderBar();
    try {
      const outcome = await syncLocalResults();
      markHandled(uid);
      setHandled((n) => n + 1);
      await Promise.all([refreshUserData(), refetchResults()]);
      showSuccessNotification(
        outcome.imported > 0
          ? tr(
              `已将 ${outcome.imported} 条本地成绩同步到你的账号`,
              `Synced ${outcome.imported} local result${outcome.imported === 1 ? "" : "s"} to your account`,
            )
          : tr(
              "这些成绩已经在你的账号里了",
              "These results are already in your account",
            ),
      );
    } catch (e) {
      showErrorNotification(
        tr("同步失败：", "Sync failed: ") +
          (e instanceof Error ? e.message : String(e)),
      );
    } finally {
      setSyncing(false);
      hideLoaderBar();
    }
  };

  return (
    <Show when={unsynced() > 0}>
      <div class="grid items-center gap-4 rounded p-4 ring-4 ring-sub-alt md:grid-cols-[1fr_auto]">
        <div class="grid grid-cols-[auto_1fr] items-center gap-4">
          <Fa icon="fa-cloud-upload-alt" class="text-4xl text-sub" />
          <div>
            {tr(
              `检测到本地有 ${unsynced()} 条打字记录，是否同步到当前账号？`,
              `Found ${unsynced()} local result${unsynced() === 1 ? "" : "s"} on this device. Sync ${unsynced() === 1 ? "it" : "them"} to your account?`,
            )}
            <div class="text-em-sm text-sub">
              {tr(
                "同步后可在任何设备查看，个人最佳会一并更新。",
                "Once synced, you can see them on any device, and your personal bests update too.",
              )}
            </div>
          </div>
        </div>
        <div class="flex gap-2">
          <Button
            class="px-4"
            text={tr("一键同步", "sync")}
            disabled={isSyncing()}
            onClick={() => void sync()}
          />
          <Button
            class="px-4"
            variant="text"
            text={tr("暂不", "not now")}
            disabled={isSyncing()}
            onClick={dismiss}
          />
        </div>
      </div>
    </Show>
  );
}
