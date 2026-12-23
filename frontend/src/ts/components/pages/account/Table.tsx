import { Difficulty } from "@monkeytype/schemas/configs";
import { Mode } from "@monkeytype/schemas/shared";
import { createColumnHelper } from "@tanstack/solid-table";
import { format as dateFormat } from "date-fns/format";
import { Accessor, createMemo, createSignal, JSXElement, Show } from "solid-js";

import type { NormalizedLocalResult } from "../../../collections/results";

import { getConfig } from "../../../config/store";
import { t, tr } from "../../../i18n";
import { getTags, type Tag } from "../../../queries/tags";
import { showEditResultTagsModal } from "../../../states/edit-result-tags";
import { showModal } from "../../../states/modals";
import { showNoticeNotification } from "../../../states/notifications";
import { showShareResultModal } from "../../../states/share-result";
import { speedUnitLabel } from "../../../states/speed-unit";
import { cn } from "../../../utils/cn";
import { formatPercentage, formatTypingSpeed } from "../../../utils/format";
import {
  getLanguageDisplayString,
  replaceUnderscoresWithSpaces,
} from "../../../utils/strings";
import { Button } from "../../common/Button";
import { Fa, FaProps } from "../../common/Fa";
import {
  DataTable,
  DataTableColumnDef,
  DataTableFeatures,
} from "../../common/table/DataTable";
import { MiniResultChart } from "./MiniResultChart";

type Sorting = {
  field: keyof NormalizedLocalResult<Mode>;
  direction: "asc" | "desc";
};

export function Table<M extends Mode>(props: {
  data: NormalizedLocalResult<M>[];
  onSortingChange: (sorting: Sorting) => void;
  selectedRowId: Accessor<string | null>;
  /** Tracked: each change scrolls the selected row into view */
  scrollToSelectedRow: () => void;
}): JSXElement {
  const [selectedResult, setSelectedResult] = createSignal<string | undefined>(
    undefined,
  );

  const columns = createMemo(() =>
    getColumns<M>({
      tags: getTags(),
      onMiniResultChartSelected: (id) => {
        setSelectedResult(id);
        if (id !== undefined) showModal("MiniResultChartModal");
      },
    }),
  );

  return (
    <>
      <Show when={selectedResult() !== undefined}>
        <MiniResultChart resultId={selectedResult() as string} />
      </Show>
      <DataTable
        id="resultList"
        onSortingChange={(val) => {
          if (val.length === 0) {
            props.onSortingChange({ field: "timestamp", direction: "desc" });
          } else {
            props.onSortingChange({
              field: val[0]?.id as keyof NormalizedLocalResult<Mode>,
              direction: val[0]?.desc ? "desc" : "asc",
            });
          }
        }}
        class={cn("table-auto", "text-xs md:text-sm lg:text-base")}
        // headerCellClass="p-1"
        // bodyCellClass="p-1"
        data={props.data}
        columns={columns()}
        fallback=<span>No data found. Check your filters.</span>
        rowSelection={{
          getRowId: (row) => row._id,
          activeRow: props.selectedRowId,
          scrollToActiveRow: props.scrollToSelectedRow,
          class: cn(
            "text-main [&>td>div]:text-main [&>td>div>a]:text-main",
            "[&_[data-ui-element=button]]:[--themable-button-text:var(--text-main)]",
          ),
        }}
      />
    </>
  );
}

function getColumns<M extends Mode>({
  tags,
  onMiniResultChartSelected,
}: {
  tags: readonly Tag[];
  onMiniResultChartSelected(val: string): void;
}): DataTableColumnDef<NormalizedLocalResult<M>>[] {
  const defineColumn = createColumnHelper<
    DataTableFeatures,
    NormalizedLocalResult<M>
  >().accessor;
  const columns = [
    defineColumn("isPb", {
      header: "",
      cell: (info) =>
        info.getValue() ? (
          <Fa icon="fa-crown" />
        ) : (
          <Fa icon="fa-crown" class="opacity-0" />
        ),
      enableSorting: false,
      meta: {
        cellMeta: {
          class: cn("w-0", "xl:pr-6 xl:pl-8", "pl-4"),
        },
      },
    }),
    defineColumn("wpm", {
      header: speedUnitLabel(getConfig.typingSpeedUnit),
      cell: (info) =>
        formatTypingSpeed(info.getValue(), { showDecimalPlaces: true }),
    }),
    defineColumn("rawWpm", {
      header: tr("原始速度", "raw"),
      cell: (info) =>
        formatTypingSpeed(info.getValue(), { showDecimalPlaces: true }),
      meta: {
        breakpoint: "xs",
      },
    }),
    defineColumn("acc", {
      header: tr("准确率", "accuracy"),
      cell: (info) =>
        formatPercentage(info.getValue(), { showDecimalPlaces: true }),
      meta: {
        breakpoint: "xs",
      },
    }),
    defineColumn("consistency", {
      header: tr("稳定性", "consistency"),
      cell: (info) =>
        formatPercentage(info.getValue(), { showDecimalPlaces: true }),
      meta: {
        breakpoint: "xs",
      },
    }),
    defineColumn("charStats", {
      header: tr("字符", "chars"),
      cell: (info) =>
        `${info.row.original.charStats[0]}/${info.row.original.charStats[1]}/${info.row.original.charStats[2]}/${info.row.original.charStats[3]}`,
      meta: {
        breakpoint: "lg",
      },
    }),
    defineColumn("mode", {
      header: tr("模式", "mode"),
      enableSorting: false,
      cell: (info) =>
        `${t(info.getValue())} ${info.row.original.mode2 === "custom" ? "" : info.row.original.mode2}`,
      meta: {
        breakpoint: "md",
      },
    }),
    defineColumn("_id", {
      header: tr("详情", "info"),
      enableSorting: false,
      cell: (info) => {
        const hasChart =
          info.row.original.chartData !== "toolong" &&
          info.row.original.testDuration <= 122;

        return (
          <div class="flex gap-0.5">
            <span
              aria-label={getLanguageDisplayString(info.row.original.language)}
              data-balloon-pos="up"
            >
              <Fa icon="fa-globe-americas" fixedWidth={true} />
            </span>
            <span
              aria-label={t(info.row.original.difficulty)}
              data-balloon-pos="up"
            >
              <Fa {...difficultyIcon(info.row.original.difficulty)} />
            </span>
            <Show when={info.row.original.punctuation}>
              <span
                aria-label={tr("标点", "punctuation")}
                data-balloon-pos="up"
              >
                <Fa icon="fa-at" fixedWidth={true} />
              </span>
            </Show>
            <Show when={info.row.original.numbers}>
              <span aria-label={tr("数字", "numbers")} data-balloon-pos="up">
                <Fa icon="fa-hashtag" fixedWidth={true} />
              </span>
            </Show>
            <Show when={info.row.original.blindMode}>
              <span
                aria-label={tr("盲打模式", "blind mode")}
                data-balloon-pos="up"
              >
                <Fa icon="fa-eye-slash" fixedWidth={true} />
              </span>
            </Show>
            <Show when={info.row.original.lazyMode}>
              <span
                aria-label={tr("懒惰模式", "lazy mode")}
                data-balloon-pos="up"
              >
                <Fa icon="fa-couch" fixedWidth={true} />
              </span>
            </Show>
            <Show when={(info.row.original.funbox ?? []).length > 0}>
              <span
                aria-label={info.row.original.funbox
                  .map(replaceUnderscoresWithSpaces)
                  .join(", ")}
                data-balloon-pos="up"
              >
                <Fa icon="fa-gamepad" fixedWidth={true} />
              </span>
            </Show>
            <span
              data-balloon-pos="up"
              aria-label={
                hasChart
                  ? tr("查看图表", "view graph")
                  : tr(
                      "较长的测试没有保存图表",
                      "Graph history is not available for long tests",
                    )
              }
            >
              <Button
                disabled={!hasChart}
                class="p-0 text-inherit"
                variant="text"
                fa={{ icon: "fa-chart-line", fixedWidth: true }}
                onClick={() => {
                  onMiniResultChartSelected(info.getValue());
                }}
              />
            </span>
          </div>
        );
      },
      meta: {
        breakpoint: "sm",
      },
    }),
    defineColumn("tags", {
      header: tr("标签", "tags"),
      enableSorting: false,
      cell: (info) => {
        const hasTags = () => info.getValue().length > 0;
        return (
          <Button
            variant="text"
            class={
              hasTags() ? "[--themable-button-text:var(--text-color)]" : ""
            }
            fa={{
              icon: info.getValue().length > 1 ? "fa-tags" : "fa-tag",
              fixedWidth: true,
            }}
            balloon={{
              text: hasTags()
                ? info
                    .getValue()
                    .map(
                      (it) =>
                        tags.find((tag) => tag._id === it)?.name ??
                        tr("未知标签", "unknown tag"),
                    )
                    .join(", ")
                : tr("无标签", "no tags"),
            }}
            onClick={() => {
              if (tags.length === 0) {
                showNoticeNotification(
                  tr(
                    "你还没有标签，可以在设置页的「标签」部分创建。",
                    "You haven't created any tags. You can do it in the settings page.",
                  ),
                );
                return;
              }

              showEditResultTagsModal({
                _id: info.row.original._id,
                tags: info.getValue(),
              });
            }}
          />
        );
      },
      meta: {
        breakpoint: "sm",
      },
    }),
    defineColumn("timestamp", {
      header: tr("日期", "date"),
      cell: (info) => (
        <>
          <div class="text-em-sm">
            {dateFormat(info.getValue(), "yyyy-MM-dd")}
          </div>
          <div class="text-em-sm text-sub">
            {dateFormat(info.getValue(), "HH:mm")}
          </div>
        </>
      ),
    }),
    defineColumn("_id", {
      id: "share",
      header: tr("分享", "share"),
      enableSorting: false,
      cell: (info) => (
        <Button
          variant="text"
          fa={{ icon: "fa-share", fixedWidth: true }}
          balloon={{ text: tr("分享图片", "share as image"), position: "left" }}
          onClick={() => showShareResultModal(info.row.original)}
        />
      ),
    }),
  ];
  return columns;
}

function difficultyIcon(difficulty: Difficulty): FaProps {
  if (difficulty === "expert") {
    return { variant: "solid", icon: "fa-star-half-alt", fixedWidth: true };
  } else if (difficulty === "master") {
    return { variant: "solid", icon: "fa-star", fixedWidth: true };
  } else {
    return { variant: "regular", icon: "fa-star", fixedWidth: true };
  }
}
