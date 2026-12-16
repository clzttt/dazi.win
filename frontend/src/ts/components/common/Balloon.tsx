import type { JSX, JSXElement, ParentProps } from "solid-js";

import { splitProps } from "solid-js";
import { Dynamic } from "solid-js/web";

import { t } from "../../i18n";
import { getIsScreenshotting } from "../../states/core";

export type BalloonProps = {
  text?: string;
  position?: BalloonPosition;
  break?: boolean;
  length?: "small" | "medium" | "large" | "xlarge" | "fit";
};

type BalloonPosition = "up" | "down" | "left" | "right";

type Props = ParentProps<BalloonProps> &
  Omit<JSX.HTMLAttributes<HTMLElement>, "aria-label"> & {
    inline?: boolean;
  };

/**
 * The attributes of a balloon tooltip: balloon-css shows the `aria-label`.
 * `name` is the element's visible text, if any: its accessible name then
 * starts with it, as speech input users say what they see, and the tooltip
 * shows only the balloon text (`data-balloon-text`, see core.scss).
 */
export function buildBalloonHtmlProperties(
  options: BalloonProps | undefined,
  name?: string,
): Record<string, string> {
  // no balloons in screenshots
  if (
    options === undefined ||
    options.text === undefined ||
    options.text === "" ||
    getIsScreenshotting()
  ) {
    return {};
  }
  const text = t(options.text);
  const labelled: Record<string, string> =
    name !== undefined && name !== "" && name !== text
      ? { "aria-label": `${name}：${text}`, "data-balloon-text": text }
      : { "aria-label": text };
  return {
    ...labelled,
    "data-balloon-pos": options.position ?? "up",
    ...(options.break ? { "data-balloon-break": "" } : {}),
    ...(options.length ? { "data-balloon-length": options.length } : {}),
  };
}

export function Balloon(props: Props): JSXElement {
  const [local, rest] = splitProps(props, [
    "text",
    "position",
    "break",
    "length",
    "inline",
    "children",
  ]);

  const attrs = () => buildBalloonHtmlProperties(local);

  return (
    <Dynamic component={local.inline ? "span" : "div"} {...attrs()} {...rest}>
      {local.children}
    </Dynamic>
  );
}
