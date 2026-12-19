import { createMemo, JSXElement } from "solid-js";

import { isAuthenticated } from "../../../../auth/state";
import { useUserAverage10LiveQuery } from "../../../../collections/results";
import { getConfig } from "../../../../config/store";
import { tr } from "../../../../i18n";
import { usesLocalResults } from "../../../../local-results/mode";
import { getLocalAverage10 } from "../../../../local-results/store";
import { getCurrentQuote } from "../../../../states/test";
import { formatAccuracy, formatTypingSpeed } from "../../../../utils/format";
import { getMode2 } from "../../../../utils/misc";
import { Notice } from "./Notice";

export function AverageNotice(): JSXElement {
  const accountLast10 = useUserAverage10LiveQuery({
    isEnabled: () => isAuthenticated() && getConfig.showAverage !== "off",
  });
  // offline and for guests: the last 10 results saved in this browser
  const last10 = createMemo(() =>
    usesLocalResults()
      ? getLocalAverage10({
          ...getConfig,
          mode2: getMode2(getConfig, getCurrentQuote()),
        })
      : accountLast10(),
  );

  const displayText = createMemo(() => {
    if (last10() === undefined) return tr("暂无平均成绩", "no average yet");
    let speed = undefined;
    let acc = undefined;

    if (getConfig.showAverage === "both" || getConfig.showAverage === "speed") {
      const unitLabel =
        getConfig.typingSpeedUnit === "cpm"
          ? tr("字/分", "cpm")
          : getConfig.typingSpeedUnit;
      speed = formatTypingSpeed(last10()?.wpm ?? 0, {
        suffix: ` ${unitLabel}`,
      });
    }

    if (getConfig.showAverage === "both" || getConfig.showAverage === "acc") {
      acc = formatAccuracy(last10()?.acc ?? 0, {
        suffix: tr(" 准确率", " acc"),
      });
    }

    return [speed, acc].filter((it) => it !== undefined).join(" ");
  });

  return (
    <Notice
      when={
        (isAuthenticated() || usesLocalResults()) &&
        getConfig.showAverage !== "off"
      }
      icon="fa-chart-bar"
      openCommandline="showAverage"
      text={displayText()}
    />
  );
}
