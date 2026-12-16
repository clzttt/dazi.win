import type { TypingSpeedUnit } from "@monkeytype/schemas/configs";

import {
  LeaderboardEntry,
  XpLeaderboardEntry,
} from "@monkeytype/schemas/leaderboards";
import { JSXElement, Match, Show, Switch } from "solid-js";

import { getConfig } from "../../../config/store";
import { speedUnitLabel } from "../../../states/speed-unit";
import { formatTypingSpeed } from "../../../utils/format";
import { Fa } from "../../common/Fa";
import { LoadingCircle } from "../../common/LoadingCircle";
import { Table, TableEntry } from "./Table";

export function UserRank(props: {
  type: "speed" | "xp";
  data?: LeaderboardEntry | XpLeaderboardEntry | null;
  minWpm?: number;
  friendsOnly: boolean;
  total: number | undefined;
  memoryDifference: number | undefined;
  isLbOptOut: boolean;
  isBanned: boolean;
  minTimeTyping: number;
  userTimeTyping: number;
  speedUnit?: TypingSpeedUnit;
  /** how to get on the board, when the user isn't */
  howToQualify?: string;
}): JSXElement {
  const userOverride = () => {
    if (props.data === undefined || props.data === null) {
      return "";
    }
    const rank = props.friendsOnly
      ? (props.data.friendsRank as number)
      : props.data.rank;
    const percentile = (rank / (props.total ?? 1)) * 100;

    let percentileString = `前 ${percentile.toFixed(2)}%`;
    if (rank === 1) {
      percentileString = "第一名";
    }

    return (
      <div class="text-[1em]">
        <div>我的排名（{percentileString}）</div>
        <div class="hidden text-em-xs text-sub sm:block sm:text-em-sm">
          {" "}
          <Show when={props.memoryDifference !== undefined}>
            ({" "}
            <Switch>
              <Match when={props.memoryDifference === 0}>=</Match>
              <Match when={(props.memoryDifference as number) > 0}>
                <>
                  <Fa icon="fa-angle-up" fixedWidth />
                  {Math.abs(props.memoryDifference as number)}
                </>
              </Match>
              <Match when={(props.memoryDifference as number) < 0}>
                <>
                  <Fa icon="fa-angle-down" fixedWidth />
                  {Math.abs(props.memoryDifference as number)}
                </>
              </Match>
            </Switch>{" "}
            较上次查看)
          </Show>
        </div>
      </div>
    );
  };

  return (
    <div class="flex h-18 rounded bg-sub-alt">
      <Show
        when={props.data !== undefined && props.total !== undefined}
        fallback={<LoadingCircle class="w-full text-center text-2xl" />}
      >
        <Show
          when={props.data !== null}
          fallback={
            <div class="grid w-full place-items-center p-4 text-center text-sub">
              <Switch fallback={props.howToQualify ?? "你还没有上榜"}>
                <Match when={props.isLbOptOut}>
                  <div>你已选择不参加排行榜。</div>
                </Match>
                <Match when={props.isBanned}>
                  <div>你的账号已被封禁。</div>
                </Match>
                <Match when={props.userTimeTyping < props.minTimeTyping}>
                  <div>
                    {`账号累计打字满 ${durationText(props.minTimeTyping)}后才能上榜。`}
                  </div>
                </Match>
                <Match when={props.minWpm !== undefined}>
                  <div>
                    你还没有上榜（最低速度：
                    {formatTypingSpeed(props.minWpm, {
                      showDecimalPlaces: true,
                      suffix: ` ${speedUnitLabel(getConfig.typingSpeedUnit)}`,
                    })}
                    ）
                  </div>
                </Match>
              </Switch>
            </div>
          }
        >
          <Table
            type={props.type}
            entries={[props.data as TableEntry]}
            friendsOnly={props.friendsOnly}
            speedUnit={props.speedUnit}
            userOverride={userOverride}
            hideHeader={true}
          />
        </Show>
      </Show>
    </div>
  );
}

/** "1 分钟", "2 小时 30 分钟" */
function durationText(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return [
    hours > 0 ? `${hours} 小时` : "",
    minutes > 0 ? `${minutes} 分钟` : "",
  ]
    .filter((it) => it !== "")
    .join(" ");
}
