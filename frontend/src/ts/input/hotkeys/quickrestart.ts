import { createRoot } from "solid-js";
import { isAnyPopupVisible } from "../../utils/misc";

import { navigate } from "../../router/navigate";
import { restartTest } from "../../test/test-logic";
import { getRoutePage } from "../../states/router";
import { isWordsInputFocused } from "../../states/test";
import { hotkeys, quickRestartHotkeyMap } from "../../states/hotkeys";
import { createHotkey } from "./utils";
import { getConfig } from "../../config/store";
import { isLongTest } from "../../test/engine/test-settings";
import { wordsHaveNewline } from "../../test/engine/state";

function quickRestart(e: KeyboardEvent): void {
  if (isAnyPopupVisible() || getRoutePage() === "login") {
    return;
  }

  e.preventDefault();

  // Blur any focused control (e.g. a setting input with submitOnBlur) so
  // pending edits save before returning to the test page or restarting.
  const active = document.activeElement;
  const blurredFormControl =
    active instanceof HTMLElement &&
    !isWordsInputFocused() &&
    (active.tagName === "INPUT" ||
      active.tagName === "SELECT" ||
      active.tagName === "TEXTAREA");
  if (active instanceof HTMLElement && !isWordsInputFocused()) {
    active.blur();
  }

  if (getRoutePage() === "test") {
    void restartTest({ isQuickRestart: !e.shiftKey });
  } else if (blurredFormControl) {
    // Allow submitOnBlur (async TanStack Form submit) to finish saving before unmounting the page.
    setTimeout(() => {
      void navigate({ to: "/" });
    }, 0);
  } else {
    void navigate({ to: "/" });
  }
}

// Disable restartTest when we're in long test and quick restartTest key is enter, because `shift + enter, shift +
// enter` is already reserved for bail out keybind.
createRoot(() =>
  createHotkey(
    () => hotkeys.quickRestart,
    quickRestart,
    () => ({
      enabled:
        getRoutePage() !== "login" &&
        (!isLongTest() || getConfig.quickRestart !== "enter"),
      conflictBehavior: "allow",
    }),
  ),
);

// We also want to have a hotkey for quick restartTest key without shift, so when the
// test is considered long (which means that we can't quick restart), we show a
// notification when the user tries to press the quick restartTest key without shift,
// and we'll restartTest when it's pressed with shift.
createRoot(() =>
  createHotkey(
    () => quickRestartHotkeyMap[getConfig.quickRestart],
    quickRestart,
    () => ({
      enabled:
        getRoutePage() !== "login" &&
        isLongTest() &&
        getConfig.quickRestart !== "tab" &&
        !(wordsHaveNewline() && getConfig.quickRestart === "enter"),
      conflictBehavior: "allow",
    }),
  ),
);
