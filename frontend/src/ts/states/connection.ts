import { createSignal } from "solid-js";
import { debounce } from "throttle-debounce";
import { showSuccessNotification } from "./notifications";
import { addBanner, removeBanner } from "./banners";
import { isTestActive } from "../test/engine/state";
import { tr } from "../i18n";

// Start optimistic: browsers behind macOS/Windows TUN proxies frequently report
// navigator.onLine === false even while fully connected. We verify with a real
// lightweight same-origin request before marking offline or showing the banner.
const [isOnline, setOnline] = createSignal(true);
export { isOnline };

let noInternetBannerId: number | undefined = undefined;

let bannerAlreadyClosed = false;

export function showOfflineBanner(): void {
  if (bannerAlreadyClosed) return;
  noInternetBannerId ??= addBanner({
    level: "notice",
    text: tr("网络连接已断开", "No internet connection"),
    icon: "fas fa-exclamation-triangle",
    onClose: () => {
      bannerAlreadyClosed = true;
      noInternetBannerId = undefined;
    },
  });
}

async function probeConnectivity(): Promise<boolean> {
  try {
    const response = await fetch("/version.json", {
      method: "HEAD",
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function confirmOffline(): Promise<void> {
  const reachable = await probeConnectivity();
  if (reachable) {
    setOnline(true);
    if (noInternetBannerId !== undefined) {
      removeBanner(noInternetBannerId);
      noInternetBannerId = undefined;
    }
    return;
  }
  setOnline(false);
  if (!isTestActive()) {
    showOfflineBanner();
  }
}

const throttledHandleState = debounce(5000, (browserOnline: boolean) => {
  if (browserOnline) {
    setOnline(true);
    if (noInternetBannerId !== undefined) {
      showSuccessNotification(
        tr("网络已重新连接", "Connected to the internet"),
        {
          customTitle: tr("网络连接", "Connection"),
        },
      );
      removeBanner(noInternetBannerId);
      noInternetBannerId = undefined;
    }
    bannerAlreadyClosed = false;
  } else {
    void confirmOffline();
  }
});

function handleConnectionChange(newState: boolean): void {
  throttledHandleState(newState);
}

export function initConnection(): void {
  window.addEventListener("online", () => handleConnectionChange(true));
  window.addEventListener("offline", () => handleConnectionChange(false));
  if (!navigator.onLine) {
    void confirmOffline();
  }
}
