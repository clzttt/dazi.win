import { Show } from "solid-js";

import { tr } from "../../../i18n";
import { hotkeys } from "../../../states/hotkeys";
import { isFirefox } from "../../../utils/misc";
import { Kbd } from "../../common/Kbd";

export function CommandlineHotkey() {
  return (
    <>
      <Kbd hotkey={hotkeys.commandline} />
      <Show when={!isFirefox()}>
        &nbsp;{tr("或", "or")}&nbsp;
        <Kbd hotkey="Mod+Shift+P" />
      </Show>
    </>
  );
}
