import { createSignal } from "solid-js";

import type { SharedResult } from "../components/common/ShareCard";

import { showModal } from "./modals";

const [getResultToShare, setResultToShare] = createSignal<SharedResult | null>(
  null,
);

export { getResultToShare };

export function showShareResultModal(result: SharedResult): void {
  setResultToShare(result);
  showModal("ShareResult");
}
