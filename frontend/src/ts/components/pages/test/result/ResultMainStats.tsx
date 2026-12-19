import { getAccuracy } from "@monkeytype/event-log/stats";
import { EventLog } from "@monkeytype/schemas/event-log";
import { createMemo, JSXElement } from "solid-js";

import { getConfig } from "../../../../config/store";
import { tr } from "../../../../i18n";
import { CrownType, resultState } from "../../../../states/result";
import { CompletedResult } from "../../../../states/test";
import { cn } from "../../../../utils/cn";
import {
  formatAccuracy,
  formatPercentage,
  formatTypingSpeed,
} from "../../../../utils/format";
import { AnimeShow } from "../../../common/anime";
import { Balloon } from "../../../common/Balloon";
import { Fa } from "../../../common/Fa";
import { speedBalloon } from "./speed-balloon";

type Props = {
  result: CompletedResult;
  eventLog: EventLog;
};

export function ResultMainStats(props: Props): JSXElement {
  const decimals = () => getConfig.alwaysShowDecimalPlaces;
  const unit = () => getConfig.typingSpeedUnit;

  const speedText = (wpm: number): string =>
    wpm >= 1000 ? "∞" : formatTypingSpeed(wpm);

  const accCounts = createMemo(() => getAccuracy(props.eventLog));

  const accBalloon = (): string | undefined => {
    const counts = accCounts();
    const countsText = tr(
      `正确 ${counts.correct}\n错误 ${counts.incorrect}`,
      `${counts.correct} correct\n${counts.incorrect} incorrect`,
    );
    if (decimals()) return countsText;
    const acc =
      props.result.acc === 100
        ? "100%"
        : formatPercentage(props.result.acc, { showDecimalPlaces: true });
    return `${acc}\n${countsText}`;
  };

  return (
    <div
      class={cn(
        "grid items-center justify-center gap-2",
        "sm:grid-cols-2 sm:justify-items-center",
        "md:grid-cols-1 md:justify-items-start",
      )}
    >
      <div class="text-[2rem]" data-ui-element="resultStat">
        <div class="mb-1 flex items-center leading-tight text-sub">
          <div>{unit() === "cpm" ? tr("字/分", "cpm") : unit()}</div>
          <Crown />
        </div>
        <Balloon
          data-ui-element="resultStatValue"
          class="text-[2em] leading-none text-main tabular-nums"
          text={speedBalloon(props.result.wpm)}
        >
          {speedText(props.result.wpm)}
        </Balloon>
      </div>
      <div class="text-[2rem]" data-ui-element="resultStat">
        <div class="mb-1 leading-tight text-sub">{tr("准确率", "acc")}</div>
        <Balloon
          data-ui-element="resultStatValue"
          class="text-[2em] leading-none text-main tabular-nums"
          text={accBalloon()}
          break
        >
          {props.result.acc === 100 ? "100%" : formatAccuracy(props.result.acc)}
        </Balloon>
      </div>
    </div>
  );
}

const crownColors: Record<CrownType, string> = {
  normal: "bg-main text-bg",
  pending: "bg-bg text-main outline-[0.2em] outline-main",
  ineligible: "bg-sub text-bg",
  error: "bg-error text-bg",
  warning: "bg-sub text-bg",
};

function Crown(): JSXElement {
  const type = (): CrownType => resultState.crown.type;
  return (
    <AnimeShow when={resultState.crown.visible}>
      <Balloon
        class={cn(
          "grid h-[1.7rem] w-[1.7rem] items-center justify-items-center rounded text-[0.7rem] transition-[opacity,background,color,outline]",
          "[grid-template-areas:'icon'] *:[grid-area:icon]",
          "ml-2",
          crownColors[type()],
        )}
        text={resultState.crown.text}
        length={resultState.crown.wide ? "medium" : undefined}
      >
        <Fa
          icon="fa-question"
          class={cn("opacity-0", { "opacity-100": type() === "error" })}
        />
        <Fa
          icon="fa-crown"
          class={
            type() === "error" || type() === "warning" ? "opacity-0" : undefined
          }
        />
        <Fa
          icon="fa-slash"
          class={cn("text-[1.2rem] text-sub opacity-0", {
            "opacity-100": type() === "ineligible",
          })}
        />
        <Fa
          icon="fa-exclamation-triangle"
          class={cn("opacity-0", { "opacity-100": type() === "warning" })}
        />
      </Balloon>
    </AnimeShow>
  );
}
