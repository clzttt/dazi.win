import { roundTo2 } from "@monkeytype/util/numbers";
import { TooltipItem } from "chart.js";
import { format as dateFormat } from "date-fns/format";
import { Accessor, JSXElement } from "solid-js";

import {
  ResultsQueryState,
  useResultStatsLiveQuery,
} from "../../../collections/results";
import { getConfig } from "../../../config/store";
import { speedUnitLabel } from "../../../states/speed-unit";
import { getTheme } from "../../../theme/state";
import { secondsToString } from "../../../utils/date-and-time";
import {
  formatAccuracy,
  formatPercentage,
  formatTypingSpeed,
} from "../../../utils/format";
import { TypingSpeedUnitSettings } from "../../../utils/typing-speed-units";
import AsyncContent from "../../common/AsyncContent";
import { ChartJs } from "../../common/ChartJs";

export function DailyActivityChart(props: {
  queryState: Accessor<ResultsQueryState | undefined>;
  beginAtZero: boolean;
  typingSpeedUnit: TypingSpeedUnitSettings;
}): JSXElement {
  const dataQuery = useResultStatsLiveQuery(() => props.queryState(), {
    groupByDay: true,
  });

  const formatSpeed = (wpm: number): string =>
    formatTypingSpeed(wpm, { showDecimalPlaces: true });

  return (
    <AsyncContent collections={{ dataQuery }}>
      {({ dataQueryData }) => (
        <div style={{ height: "200px" }}>
          <ChartJs
            name="DailyActivity"
            type="bar"
            data={{
              labels: dataQueryData().map((it) => it.dayTimestamp),
              datasets: [
                {
                  yAxisID: "count",
                  data: dataQueryData().map((it) => it.timeTyping / 60),
                  backgroundColor: getTheme().main,
                  trendlineLinear: {
                    lineStyle: "dotted",
                    width: 2,
                    //@ts-expect-error colorMin and colorMax missing from the type definition
                    colorMin: getTheme().sub,
                    colorMax: getTheme().sub,
                  },
                  order: 3,
                },
                {
                  yAxisID: "avgWpm",
                  data: dataQueryData().map((it) =>
                    props.typingSpeedUnit.fromWpm(it.avgWpm),
                  ),
                  borderColor: getTheme().sub,
                  pointBackgroundColor: getTheme().sub,
                  type: "line",
                  order: 2,
                  tension: 0,
                  fill: false,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              hover: {
                mode: "nearest",
                intersect: false,
              },
              scales: {
                x: {
                  axis: "x",
                  ticks: {
                    autoSkip: true,
                    autoSkipPadding: 20,
                  },
                  type: "time",
                  time: {
                    unit: "day",
                    displayFormats: {
                      day: "M月d日",
                    },
                  },
                  bounds: "ticks",
                  display: true,
                  title: {
                    display: false,
                    text: "日期",
                  },
                  offset: true,
                },
                count: {
                  axis: "y",
                  beginAtZero: true,
                  min: 0,
                  ticks: {
                    autoSkip: true,
                    autoSkipPadding: 20,
                    stepSize: 1,
                  },
                  display: true,
                  title: {
                    display: true,
                    text: "打字时长（分钟）",
                  },
                  grid: { display: false },
                },
                avgWpm: {
                  axis: "y",
                  beginAtZero: props.beginAtZero,
                  ticks: {
                    autoSkip: true,
                    autoSkipPadding: 20,
                    stepSize: 10,
                  },
                  display: true,
                  position: "right",
                  title: {
                    display: true,
                    text: `平均速度（${speedUnitLabel(getConfig.typingSpeedUnit)}）`,
                  },
                  grid: {
                    display: false,
                  },
                },
              },
              plugins: {
                annotation: {
                  annotations: [],
                },
                tooltip: {
                  animation: { duration: 250 },
                  intersect: false,
                  mode: "index",
                  filter: (tooltipItem): boolean => {
                    return tooltipItem.datasetIndex === 0;
                  },

                  callbacks: {
                    title: function (tooltipItem): string {
                      const firstItem = tooltipItem[0] as TooltipItem<
                        "bar" | "line"
                      >;

                      const item = dataQueryData()[firstItem.dataIndex];
                      if (item === undefined) return "未知";

                      return dateFormat(
                        new Date(item.dayTimestamp as number),
                        "yyyy-MM-dd",
                      );
                    },
                    beforeLabel: function (tooltipItem): string {
                      const item = dataQueryData()[tooltipItem.dataIndex];
                      if (item === undefined) return "未知";
                      const unit = speedUnitLabel(getConfig.typingSpeedUnit);

                      return `
打字时长：${secondsToString(Math.round(item.timeTyping), true, true)}
完成测试：${item.completed}
平均每次重开：${roundTo2(item.restarted / item.completed)}
最高速度：${formatSpeed(item.maxWpm)} ${unit}
平均速度：${formatSpeed(item.avgWpm)} ${unit}
平均准确率：${formatAccuracy(item.avgAcc, { showDecimalPlaces: true })}
平均稳定性：${formatPercentage(item.avgConsistency, { showDecimalPlaces: true })}
                      `;
                    },
                    label: function (): string {
                      return "";
                    },
                  },
                },
              },
            }}
          />
        </div>
      )}
    </AsyncContent>
  );
}
