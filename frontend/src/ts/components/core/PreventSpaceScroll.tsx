import { JSXElement, onCleanup, onMount } from "solid-js";

const INTERACTIVE_SELECTOR =
  'a, button, input, select, textarea, [contenteditable="true"]';

/** Stops space from scrolling the page when nothing interactive has focus. */
export function PreventSpaceScroll(): JSXElement {
  const onKeydown = (e: KeyboardEvent): void => {
    if (e.code !== "Space") return;
    const target = e.target;
    if (
      target === document.body ||
      (target instanceof HTMLElement &&
        target.closest("#result") !== null &&
        target.closest(INTERACTIVE_SELECTOR) === null)
    ) {
      e.preventDefault();
    }
  };

  onMount(() => {
    window.addEventListener("keydown", onKeydown);
  });
  onCleanup(() => window.removeEventListener("keydown", onKeydown));

  return null;
}
