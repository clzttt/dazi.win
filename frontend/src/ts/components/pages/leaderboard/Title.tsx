import { UTCDateMini } from "@date-fns/utc/date/mini";
import {
  endOfDay,
  endOfWeek,
  startOfDay,
  startOfWeek,
  subDays,
  subHours,
  subMinutes,
} from "date-fns";
import { format as dateFormat } from "date-fns/format";
import { createMemo, JSXElement, Show } from "solid-js";

import { isEnglishUi, tr } from "../../../i18n";
import { Selection } from "../../../states/leaderboard-selection";
import { Button } from "../../common/Button";
import { H2 } from "../../common/Headers";
import { leaderboardLanguageName } from "./Sidebar";

export function Title(props: {
  selection: Selection;
  onPreviousSelect: () => void;
}): JSXElement {
  const title = createMemo(() => {
    const language =
      props.selection.language === undefined
        ? ""
        : leaderboardLanguageName(props.selection.language);
    if (isEnglishUi()) {
      const friends = props.selection.friendsOnly ? " friends" : "";
      if (props.selection.type === "weekly") {
        return `Weekly XP${friends} Leaderboard`;
      }
      const mode = props.selection.mode === "time" ? "Time" : "Words";
      const type = { last7Days: "7-Day", allTime: "All-time", daily: "Daily" }[
        props.selection.type
      ];
      return [type, language, mode, `${props.selection.mode2}${friends}`]
        .filter((part) => part !== "")
        .join(" ")
        .concat(" Leaderboard");
    }

    const friend = props.selection.friendsOnly ? "好友" : "";
    if (props.selection.type === "weekly") return `${friend}每周经验榜`;

    const mode =
      props.selection.mode === "time"
        ? `${props.selection.mode2} 秒`
        : `${props.selection.mode2} 词`;
    const board = {
      last7Days: `近 7 天${friend}排行榜`,
      allTime: `历史${friend}总榜`,
      daily: `每日${friend}排行榜`,
    }[props.selection.type];
    return `${language} ${mode} ${board}`;
  });

  const subTitle = createMemo(() => {
    const utcDateFormat = "EEEE, do MMMM yyyy";
    const localDateFormat = "EEEE, do MMMM yyyy HH:mm";
    const toLocalString = (
      timestamp: UTCDateMini,
      endTimestamp: UTCDateMini,
    ): string =>
      `local time\n${dateFormat(utcToLocalDate(timestamp), localDateFormat)} -\n${dateFormat(utcToLocalDate(endTimestamp), localDateFormat)}`;

    if (props.selection.type === "daily") {
      let timestamp = startOfDay(new UTCDateMini());
      if (props.selection.previous) {
        timestamp = subHours(timestamp, 24);
      }
      const endTimestamp = endOfDay(timestamp);
      return {
        dateString: `${dateFormat(timestamp, utcDateFormat)} UTC`,
        localString: toLocalString(timestamp, endTimestamp),
        buttonText: props.selection.previous
          ? tr("看今天", "show today")
          : tr("看昨天", "show yesterday"),
      };
    } else if (props.selection.type === "weekly") {
      let timestamp = startOfWeek(new UTCDateMini(), { weekStartsOn: 1 });
      if (props.selection.previous) {
        timestamp = subDays(timestamp, 7);
      }
      const endTimestamp = endOfWeek(timestamp, { weekStartsOn: 1 });

      return {
        dateString: `${dateFormat(timestamp, utcDateFormat)} - ${dateFormat(endTimestamp, utcDateFormat)} UTC`,
        localString: toLocalString(timestamp, endTimestamp),
        buttonText: props.selection.previous
          ? tr("看本周", "show this week")
          : tr("看上周", "show last week"),
      };
    }
    return null;
  });

  return (
    <div>
      <H2
        text={title()}
        class="p-0 text-2xl text-text md:text-3xl xl:text-4xl"
      />
      <Show when={subTitle() !== null}>
        <div class="flex items-center gap-2">
          <div
            class="text-sub"
            data-balloon-pos="down"
            data-balloon-break
            aria-label={subTitle()?.localString}
          >
            {subTitle()?.dateString}
          </div>
          <div class="h-[1.75em] w-[0.25em] rounded bg-sub-alt"></div>
          <Button
            text={subTitle()?.buttonText}
            variant="text"
            onClick={props.onPreviousSelect}
            fa={{
              icon: props.selection.previous ? "fa-forward" : "fa-backward",
              variant: "solid",
            }}
          />
        </div>
      </Show>
    </div>
  );
}

function utcToLocalDate(timestamp: UTCDateMini): Date {
  return subMinutes(timestamp, new Date().getTimezoneOffset());
}
