import { noop, useQuery } from "@tanstack/solid-query";
import {
  createEffect,
  createSignal,
  JSXElement,
  onCleanup,
  Show,
} from "solid-js";

import { isAuthenticated } from "../../../auth/state";
import { getConfig } from "../../../config/store";
import { tr } from "../../../i18n";
import { queryClient } from "../../../queries";
import {
  getLeaderboardQueryOptions,
  getRankQueryOptions,
} from "../../../queries/leaderboards";
import { getServerConfigurationQueryOptions } from "../../../queries/server-configuration";
import { getUserData } from "../../../queries/user";
import { pageSize } from "../../../states/leaderboard-selection";
import { speedUnitFor } from "../../../states/speed-unit";
import { cn } from "../../../utils/cn";
import { scrollToTop } from "../../../utils/misc";
import AsyncContent from "../../common/AsyncContent";
import { LoadingCircle } from "../../common/LoadingCircle";
import { Separator } from "../../common/Separator";
import { Navigation } from "./Navigation";
import { NextUpdate } from "./NextUpdate";
import { Sidebar } from "./Sidebar";
import { Table } from "./Table";
import { Title } from "./Title";
import { useLeaderboardSearch } from "./useLeaderboardSearch";
import { UserRank } from "./UserRank";

export function LeaderboardPage(): JSXElement {
  const [scrollToUser, setScrollToUser] = createSignal(false);
  const {
    selection: getSelection,
    page: getPage,
    goToUserPage,
    setSelection,
    setPage,
  } = useLeaderboardSearch();

  //invalidate cache for the last days' lbs on close
  onCleanup(() => {
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey.length >= 3 &&
        query.queryKey[1] === "leaderboard" &&
        ["last7Days", "weekly", "daily"].includes(query.queryKey[2] as string),
    });
  });

  //prefetch next page
  createEffect(() => {
    void queryClient
      .query({
        ...getLeaderboardQueryOptions({
          ...getSelection(),
          page: getPage() + 1,
        }),
      })
      .catch(noop);
  });

  //go to the last page if the current page is past it
  createEffect(() => {
    const data = entriesQuery.data;
    if (data === undefined || data.entries.length > 0 || getPage() === 0) {
      return;
    }
    const lastPage = Math.max(0, Math.ceil(data.count / pageSize) - 1);
    if (lastPage !== getPage()) setPage(lastPage);
  });

  //handle goToUserPage url param once rank is loaded
  createEffect(() => {
    if (goToUserPage() && rankQuery.isSuccess) {
      // setting the page clears goToUserPage
      setPage(userPage() ?? getPage());
      setScrollToUser(userPage() !== undefined);
    }
  });

  const entriesQuery = useQuery(() =>
    getLeaderboardQueryOptions({ ...getSelection(), page: getPage() }),
  );

  const rankQuery = useQuery(() => ({
    ...getRankQueryOptions(getSelection()),
    enabled: isAuthenticated(),
  }));

  const serverConfigurationQuery = useQuery(() =>
    getServerConfigurationQueryOptions(),
  );

  /**
   * the page that contains the user
   */
  const userPage = () => {
    const userRank = getSelection().friendsOnly
      ? rankQuery.data?.friendsRank
      : rankQuery.data?.rank;
    if (userRank === undefined) return undefined;
    const page = Math.ceil(userRank / pageSize) - 1;
    return page;
  };

  // the board's unit: Chinese in characters (字/分), as the results
  const speedUnit = () =>
    speedUnitFor(getSelection().language ?? "", getConfig.typingSpeedUnit);

  const howToQualify = (): string | undefined => {
    const selection = getSelection();
    if (selection.type === "allTime") {
      return tr(
        `你还没有上榜：完成一局 ${selection.mode2} 秒测试（该语言，不加标点和数字）即可上榜`,
        `Not qualified yet: complete a ${selection.mode2} second test (in this language, without punctuation or numbers) to qualify`,
      );
    }
    if (selection.type !== "last7Days") return undefined;
    return tr(
      `最近 7 天你还没有上榜：完成一局 ${selection.mode2} 秒测试（该语言，不加标点和数字）即可上榜`,
      `Not qualified in the last 7 days: complete a ${selection.mode2} second test (in this language, without punctuation or numbers) to qualify`,
    );
  };

  return (
    <div class="content-grid flex flex-col gap-8 lg:flex-row">
      <div class="w-full shrink-0 lg:w-60 2xl:w-75">
        <AsyncContent queries={{ serverConfigurationQuery }}>
          {({ serverConfigurationQueryData }) => (
            <Sidebar
              selection={getSelection}
              onSelect={setSelection}
              validModeRules={
                serverConfigurationQueryData().dailyLeaderboards
                  .validModeRules ?? []
              }
              connectionsEnabled={
                serverConfigurationQueryData().connections.enabled
              }
              dailyEnabled={
                serverConfigurationQueryData().dailyLeaderboards.enabled
              }
              weeklyEnabled={
                serverConfigurationQueryData().leaderboards.weeklyXp.enabled
              }
            />
          )}
        </AsyncContent>
      </div>

      <div class="flex w-full flex-1 flex-col gap-8">
        <Title
          selection={getSelection()}
          onPreviousSelect={() =>
            setSelection({
              ...getSelection(),
              previous: !getSelection().previous,
            })
          }
        />

        <Show
          when={isAuthenticated() && !entriesQuery.isLoading}
          fallback={<Separator />}
        >
          <AsyncContent
            queries={{
              entriesQuery,
              rankQuery,
              serverConfigurationQuery,
            }}
            alwaysShowContent
            errorClass="rounded bg-sub-alt p-4"
          >
            {({
              entriesQueryData,
              rankQueryData,
              serverConfigurationQueryData,
            }) => {
              const minWpm = () => {
                const d = entriesQueryData();
                return d && "minWpm" in d ? (d.minWpm as number) : undefined;
              };

              return (
                <UserRank
                  type={getSelection().type === "weekly" ? "xp" : "speed"}
                  data={rankQueryData()}
                  friendsOnly={getSelection().friendsOnly}
                  total={entriesQueryData()?.count}
                  minWpm={minWpm()}
                  // the rank last seen isn't kept on this site
                  memoryDifference={undefined}
                  speedUnit={speedUnit()}
                  howToQualify={howToQualify()}
                  isLbOptOut={getUserData()?.lbOptOut ?? false}
                  isBanned={getUserData()?.banned ?? false}
                  minTimeTyping={
                    serverConfigurationQueryData()?.leaderboards
                      .minTimeTyping ?? 0
                  }
                  userTimeTyping={getUserData()?.typingStats.timeTyping ?? 0}
                />
              );
            }}
          </AsyncContent>
        </Show>

        <AsyncContent
          queries={{ entriesQuery }}
          loader={
            <div class="flex justify-center pt-4 text-4xl">
              <LoadingCircle />
            </div>
          }
        >
          {({ entriesQueryData }) => (
            <div>
              <div
                class={cn(
                  "mb-2 grid grid-cols-1 items-center justify-between gap-2 text-sm sm:grid-cols-2 sm:text-base",
                )}
              >
                <NextUpdate type={getSelection().type} />
                <Navigation
                  isLoading={
                    entriesQuery.isLoading ||
                    entriesQuery.isFetching ||
                    entriesQuery.isRefetching
                  }
                  lastPage={Math.ceil(
                    (entriesQueryData()?.count ?? 0) / pageSize,
                  )}
                  userPage={userPage()}
                  currentPage={getPage()}
                  onPageChange={setPage}
                  onScrollToUser={setScrollToUser}
                  class="w-full sm:w-max"
                />
              </div>

              <div>
                <Table
                  type={getSelection().type === "weekly" ? "xp" : "speed"}
                  entries={entriesQueryData()?.entries ?? []}
                  friendsOnly={getSelection().friendsOnly}
                  scrollToUser={scrollToUser}
                  speedUnit={speedUnit()}
                />
              </div>

              <div class="mt-4 grid grid-cols-1 items-center justify-between text-sm sm:text-base">
                <Navigation
                  lastPage={Math.ceil(
                    (entriesQueryData()?.count ?? 0) / pageSize,
                  )}
                  currentPage={getPage()}
                  onPageChange={(page) => {
                    setPage(page);
                    scrollToTop();
                  }}
                  onScrollToUser={setScrollToUser}
                  class="w-full sm:w-max"
                />
              </div>
            </div>
          )}
        </AsyncContent>
      </div>
    </div>
  );
}
