import type { Language } from "@monkeytype/schemas/languages";

import { PersonalBest, PersonalBests } from "@monkeytype/schemas/shared";
import {
  AllTimeLbs,
  RankAndCount,
  UserProfile as UserProfileType,
} from "@monkeytype/schemas/users";
import { formatDate } from "date-fns/format";
import { createMemo, For, JSXElement, Show } from "solid-js";

import { getUserId } from "../../../auth/state";
import { getConfig } from "../../../config/store";
import { tr } from "../../../i18n";
import { showPbTablesModal } from "../../../states/pb-tables-modal";
import { speedUnitLabel } from "../../../states/speed-unit";
import {
  formatAccuracy,
  formatPercentage,
  formatRank,
  formatTypingSpeed,
} from "../../../utils/format";
import { formatTopPercentage } from "../../../utils/misc";
import { DeepReadonly } from "../../../utils/types";
import { Button } from "../../common/Button";
import {
  LEADERBOARD_LANGUAGE_NAMES,
  leaderboardLanguageName,
} from "../leaderboard/Sidebar";
import { ActivityCalendar } from "./ActivityCalendar";
import { ShareCard } from "./ShareCard";
import { UserDetails } from "./UserDetails";

export function UserProfile(props: {
  profile: DeepReadonly<UserProfileType>;
  isAccountPage?: true;
}): JSXElement {
  return (
    <div class="grid w-full gap-8">
      <UserDetails
        profile={props.profile}
        isAccountPage={props.isAccountPage}
      />
      <Show when={!props.profile.banned && !props.profile.lbOptOut}>
        {/* each board language the user is on (worker/api/leaderboards.ts) */}
        <LeaderboardPositions
          ranks={props.profile.last7DaysLbs}
          board={tr("近 7 天榜", "last 7 days")}
        />
        <LeaderboardPositions
          ranks={props.profile.allTimeLbs}
          board={tr("历史总榜", "all-time")}
        />
      </Show>
      <div class="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <PbCard
          mode="time"
          mode2={["15", "30", "60", "120"]}
          pbs={props.profile.personalBests.time}
          isAccountPage={props.isAccountPage}
        />
        <PbCard
          mode="words"
          mode2={["10", "25", "50", "100"]}
          pbs={props.profile.personalBests.words}
          isAccountPage={props.isAccountPage}
        />
      </div>
      <Show
        when={
          !props.profile.banned &&
          (props.isAccountPage === true || props.profile.uid === getUserId())
        }
      >
        <ShareCard
          name={props.profile.name}
          time={props.profile.personalBests.time}
        />
      </Show>
      <Show when={props.profile.lbOptOut}>
        <span class="text-center text-xs text-sub">
          {tr(
            "注意：该账号已退出排行榜，其成绩未经过反作弊校验，可能不可信。",
            "Note: this account has opted out of the leaderboards, so its results aren't verified by the anticheat and may not be trustworthy.",
          )}
        </span>
      </Show>

      <ActivityCalendar
        testActivity={
          props.isAccountPage ? undefined : props.profile.testActivity
        }
        isAccountPage={props.isAccountPage}
      />
    </div>
  );
}

/** The user's ranks on one period's boards, a row a language. */
function LeaderboardPositions(props: {
  ranks?: DeepReadonly<AllTimeLbs>;
  board: string;
}): JSXElement {
  return (
    <For each={Object.keys(LEADERBOARD_LANGUAGE_NAMES) as Language[]}>
      {(language) => (
        <LeaderboardPosition
          title={`${leaderboardLanguageName(language)} ${props.board}`}
          top15={props.ranks?.time?.["15"]?.[language]}
          top60={props.ranks?.time?.["60"]?.[language]}
        />
      )}
    </For>
  );
}

function LeaderboardPosition(props: {
  title: string;
  top15?: RankAndCount;
  top60?: RankAndCount;
}): JSXElement {
  return (
    <Show when={props.top15 !== undefined || props.top60 !== undefined}>
      <div class="grid w-full grid-cols-1 items-center gap-4 rounded bg-sub-alt p-4 text-sub md:grid-cols-2 lg:grid-cols-3">
        <span class="text-center md:col-span-2 lg:col-span-1">
          {props.title}
        </span>
        <Show when={props.top15 !== undefined}>
          <div class="grid grid-cols-2 gap-x-4">
            <div class="justify-self-end">{tr("15 秒", "15 seconds")}</div>
            <div class="row-span-2 text-3xl text-text">
              {formatRank(props.top15?.rank)}
            </div>
            <div class="justify-self-end text-xs">
              {formatTopPercentage(props.top15)}
            </div>
          </div>
        </Show>
        <Show when={props.top60 !== undefined}>
          <div class="grid grid-cols-2 gap-x-4">
            <div class="justify-self-end">{tr("60 秒", "60 seconds")}</div>
            <div class="row-span-2 text-3xl text-text">
              {formatRank(props.top60?.rank)}
            </div>
            <div class="justify-self-end text-xs">
              {formatTopPercentage(props.top60)}
            </div>
          </div>
        </Show>
      </div>
    </Show>
  );
}

function PbCard<M extends "time" | "words">(props: {
  mode: M;
  mode2: string[];
  pbs: DeepReadonly<PersonalBests[M]>;
  isAccountPage?: true;
}): JSXElement {
  const bests = createMemo(() =>
    props.mode2.map((mode) => {
      const pbArray = props.pbs[mode] ?? [];

      const best = pbArray.reduce<DeepReadonly<PersonalBest> | undefined>(
        (max, current) => (current.wpm > (max?.wpm ?? 0) ? current : max),
        undefined,
      );

      return {
        mode2: mode,
        pb: best,
      };
    }),
  );

  return (
    <div class="grid grid-cols-[1fr_minmax(0,2rem)] rounded bg-sub-alt">
      <div class="grid grid-cols-2 gap-8 p-4 md:grid-cols-4">
        <For each={bests()}>
          {(item) => (
            <div class="group grid items-center">
              <div
                class={
                  item.pb !== undefined
                    ? "col-start-1 row-start-1 text-center transition-opacity group-hover:opacity-0"
                    : "col-start-1 row-start-1 text-center"
                }
              >
                <div class="text-xs text-sub">
                  {item.mode2}{" "}
                  {props.mode === "time"
                    ? tr("秒", "seconds")
                    : tr("词", "words")}
                </div>
                <div class="text-4xl">
                  {formatTypingSpeed(item.pb?.wpm, {
                    showDecimalPlaces: false,
                  })}
                </div>
                <div class="text-xl opacity-75">
                  {formatAccuracy(item.pb?.acc, {
                    showDecimalPlaces: false,
                  })}
                </div>
              </div>

              <Show when={item.pb !== undefined}>
                <div class="col-start-1 row-start-1 grid bg-sub-alt text-center text-xs opacity-0 transition-opacity group-hover:opacity-100">
                  <div class="text-sub">
                    {item.mode2}{" "}
                    {props.mode === "time"
                      ? tr("秒", "seconds")
                      : tr("词", "words")}
                  </div>
                  <div>
                    {formatTypingSpeed(item.pb?.wpm)}{" "}
                    {speedUnitLabel(getConfig.typingSpeedUnit)}
                  </div>
                  <div>
                    {tr(
                      `原始 ${formatTypingSpeed(item.pb?.raw)}`,
                      `${formatTypingSpeed(item.pb?.raw)} raw`,
                    )}
                  </div>
                  <div>
                    {tr(
                      `准确率 ${formatAccuracy(item.pb?.acc)}`,
                      `${formatAccuracy(item.pb?.acc)} acc`,
                    )}
                  </div>
                  <div>
                    {tr(
                      `稳定性 ${formatPercentage(item.pb?.consistency)}`,
                      `${formatPercentage(item.pb?.consistency)} con`,
                    )}
                  </div>
                  <div class="text-sub">
                    {formatDate(item.pb?.timestamp ?? 0, "yyyy-MM-dd")}
                  </div>
                </div>
              </Show>
            </div>
          )}
        </For>
      </div>
      <Show when={props.isAccountPage}>
        <div class="flex h-full flex-col">
          <Button
            balloon={{
              text: tr("查看全部个人最佳", "show all personal bests"),
              position: "left",
            }}
            class="h-full rounded-none rounded-r text-sub hover:text-bg"
            fa={{ icon: "fa-ellipsis-v" }}
            onClick={() => showPbTablesModal(props.mode)}
          />
        </div>
      </Show>
    </div>
  );
}
