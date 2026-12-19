import { Accessor, JSXElement, Show } from "solid-js";

import {
  ResultsQueryState,
  ResultStats,
  useResultStatsLiveQuery,
} from "../../../collections/results";
import { getConfig } from "../../../config/store";
import { tr } from "../../../i18n";
import { speedUnitLabel } from "../../../states/speed-unit";
import { secondsToString } from "../../../utils/date-and-time";
import { formatPercentage, formatTypingSpeed } from "../../../utils/format";
import AsyncContent from "../../common/AsyncContent";
import { Fa } from "../../common/Fa";

export function TestStats(props: {
  queryState: Accessor<ResultsQueryState | undefined>;
}): JSXElement {
  const formatWpm = (val: number): string => formatTypingSpeed(val);
  const unit = (): string => speedUnitLabel(getConfig.typingSpeedUnit);
  const formatPercent = (val: number): string => formatPercentage(val);

  const statsQuery = useResultStatsLiveQuery(() => props.queryState());
  const last10StatsQuery = useResultStatsLiveQuery(() => props.queryState(), {
    lastTen: true,
  });

  const stats = () => statsQuery()[0];
  const last10 = () => last10StatsQuery()[0];

  return (
    <AsyncContent collections={{ statsQuery, last10StatsQuery }}>
      {() => (
        <Show
          when={
            stats() !== undefined &&
            last10() !== undefined &&
            ([stats() as ResultStats, last10() as ResultStats] as const)
          }
        >
          {(data) => {
            const stats = (): ResultStats => data()[0];
            const last10 = (): ResultStats => data()[1];

            return (
              <>
                <div class="flex items-center justify-center text-sub">
                  {tr("估计已输入单词数", "estimated words typed")}{" "}
                  <span class="p-5 text-5xl text-text lg:text-5xl">
                    {stats().words}
                  </span>
                </div>
                <div class="grid grid-cols-3 gap-4">
                  <Stat
                    header={tr("开始测试次数", "tests started")}
                    value={stats().restarted + stats().completed}
                  />
                  <div>
                    <div class="text-sub">
                      {tr("完成测试次数", "tests completed")}{" "}
                      <span
                        data-balloon-length="xlarge"
                        data-balloon-pos="up"
                        aria-label={tr(
                          "这里仅详细统计最近 1000 条成绩；页面顶部的打字总时长、开始和完成测试次数始终是完整的。",
                          "Detailed stats here only cover your last 1000 results. Total time typing and tests started and completed at the top of the page are always complete.",
                        )}
                        role="alertdialog"
                      >
                        <Fa icon="fa-question-circle" />
                      </span>
                    </div>
                    <div class="text-2xl leading-[1.1] md:text-3xl lg:text-5xl">
                      {stats().completed}(
                      {stats().completed + stats().restarted > 0
                        ? Math.floor(
                            (stats().completed /
                              (stats().completed + stats().restarted)) *
                              100,
                          )
                        : 0}
                      %)
                    </div>
                    <div class="text-xs">
                      {stats().completed > 0
                        ? (stats().restarted / stats().completed).toFixed(1)
                        : "0.0"}{" "}
                      {tr("次重开 / 每次完成", "restarts per completed test")}
                    </div>
                  </div>

                  <Stat
                    header={tr("打字时长", "time typing")}
                    value={stats().timeTyping}
                    formatter={(val) =>
                      secondsToString(Math.round(val), true, true)
                    }
                  />

                  <Stat
                    header={tr(`最高速度（${unit()}）`, `highest ${unit()}`)}
                    value={stats().maxWpm}
                    formatter={formatWpm}
                  />
                  <Stat
                    header={tr(`平均速度（${unit()}）`, `average ${unit()}`)}
                    value={stats().avgWpm}
                    formatter={formatWpm}
                  />
                  <Stat
                    header={tr(
                      `近 10 次平均速度（${unit()}）`,
                      `average ${unit()} (last 10 tests)`,
                    )}
                    value={last10().avgWpm}
                    formatter={formatWpm}
                  />

                  <Stat
                    header={tr(
                      `最高原始速度（${unit()}）`,
                      `highest raw ${unit()}`,
                    )}
                    value={stats().maxRaw}
                    formatter={formatWpm}
                  />
                  <Stat
                    header={tr(
                      `平均原始速度（${unit()}）`,
                      `average raw ${unit()}`,
                    )}
                    value={stats().avgRaw}
                    formatter={formatWpm}
                  />
                  <Stat
                    header={tr(
                      `近 10 次平均原始速度（${unit()}）`,
                      `average raw ${unit()} (last 10 tests)`,
                    )}
                    value={last10().avgRaw}
                    formatter={formatWpm}
                  />

                  <Stat
                    header={tr("最高准确率", "highest accuracy")}
                    value={stats().maxAcc}
                    formatter={formatPercent}
                  />
                  <Stat
                    header={tr("平均准确率", "average accuracy")}
                    value={stats().avgAcc}
                    formatter={formatPercent}
                  />
                  <Stat
                    header={tr(
                      "近 10 次平均准确率",
                      "average accuracy (last 10 tests)",
                    )}
                    value={last10().avgAcc}
                    formatter={formatPercent}
                  />

                  <Stat
                    header={tr("最高稳定性", "highest consistency")}
                    value={stats().maxConsistency}
                    formatter={formatPercent}
                  />
                  <Stat
                    header={tr("平均稳定性", "average consistency")}
                    value={stats().avgConsistency}
                    formatter={formatPercent}
                  />
                  <Stat
                    header={tr(
                      "近 10 次平均稳定性",
                      "average consistency (last 10 tests)",
                    )}
                    value={last10().avgConsistency}
                    formatter={formatPercent}
                  />
                </div>
              </>
            );
          }}
        </Show>
      )}
    </AsyncContent>
  );
}

function Stat(options: {
  header: string;
  value: number | undefined;
  formatter?: (value: number) => string;
}): JSXElement {
  return (
    <div>
      <div class="text-sub">{options.header}</div>

      <div class="text-2xl leading-[1.1] md:text-3xl lg:text-5xl">
        <Show when={options.value !== undefined}>
          {options.formatter !== undefined
            ? options.formatter(options.value ?? -1)
            : options.value}
        </Show>
      </div>
    </div>
  );
}
