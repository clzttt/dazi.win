import { UTCDateMini } from "@date-fns/utc";
import { differenceInSeconds, endOfDay, endOfWeek } from "date-fns";
import {
  createEffect,
  createMemo,
  createSignal,
  JSXElement,
  onCleanup,
} from "solid-js";

import { tr } from "../../../i18n";
import { LeaderboardType } from "../../../states/leaderboard-selection";
import { cn } from "../../../utils/cn";
import { secondsToString } from "../../../utils/date-and-time";

export function NextUpdate(props: {
  type: LeaderboardType;
  class?: string;
}): JSXElement {
  const [tick, setTick] = createSignal(Date.now());

  // Update the tick every second
  createEffect(() => {
    const interval = setInterval(() => setTick(Date.now()), 1000);
    onCleanup(() => clearInterval(interval));
  });

  const nextUpdate = createMemo(() => {
    const now = new Date(tick());
    if (props.type === "daily") {
      const diff = differenceInSeconds(endOfDay(new UTCDateMini()), now);
      return tr(
        `距下次重置：${secondsToString(diff, true)}`,
        `Next reset in: ${secondsToString(diff, true)}`,
      );
    } else if (props.type === "allTime") {
      // ranked as asked (worker/api/leaderboards.ts), not every 15 minutes
      return tr("按历史最好成绩实时排名", "Ranked live by personal bests");
    } else if (props.type === "last7Days") {
      return tr(
        "按最近 7 天的最好成绩实时排名",
        "Ranked live by best results of the last 7 days",
      );
    } else if (props.type === "weekly") {
      const nextWeekTimestamp = endOfWeek(new UTCDateMini(), {
        weekStartsOn: 1,
      });
      const totalSeconds = differenceInSeconds(nextWeekTimestamp, now);
      const remaining = secondsToString(
        totalSeconds,
        true,
        true,
        ":",
        true,
        true,
      );
      return tr(`距下次重置：${remaining}`, `Next reset in: ${remaining}`);
    }
    return "";
  });

  return <div class={cn(`text-sub`, props.class)}>{nextUpdate()}</div>;
}
