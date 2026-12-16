import { createSignal } from "solid-js";
import { debounce } from "throttle-debounce";
import { showSuccessNotification } from "./notifications";
import { addBanner, removeBanner } from "./banners";
import { isTestActive } from "../test/engine/state";

const [isOnline, setOnline] = createSignal(navigator.onLine);
export { isOnline };

let noInternetBannerId: number | undefined = undefined;

let bannerAlreadyClosed = false;

export function showOfflineBanner(): void {
  if (bannerAlreadyClosed) return;
  noInternetBannerId ??= addBanner({
    level: "notice",
    text: "网络连接已断开",
    icon: "fas fa-exclamation-triangle",
    onClose: () => {
      bannerAlreadyClosed = true;
      noInternetBannerId = undefined;
    },
  });
}

const throttledHandleState = debounce(5000, () => {
  if (isOnline()) {
    if (noInternetBannerId !== undefined) {
      showSuccessNotification("网络已重新连接", {
        customTitle: "网络连接",
      });
      removeBanner(noInternetBannerId);
      noInternetBannerId = undefined;
    }
    bannerAlreadyClosed = false;
  } else if (!isTestActive()) {
    showOfflineBanner();
  }
});

function handleConnectionChange(newState: boolean): void {
  setOnline(newState);
  throttledHandleState();
}

export function initConnection(): void {
  window.addEventListener("online", () => handleConnectionChange(true));
  window.addEventListener("offline", () => handleConnectionChange(false));
  setOnline(navigator.onLine);
  if (!isOnline()) {
    showOfflineBanner();
  }
}
