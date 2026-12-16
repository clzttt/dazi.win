import { roundTo2 } from "@monkeytype/util/numbers";
import { createMemo, createSignal, For, JSXElement, Show } from "solid-js";

import { getConfig } from "../../config/store";
import { t } from "../../i18n";
import {
  clearLocalResults,
  exportLocalResults,
  importLocalResults,
  LocalResult,
  localResults,
} from "../../local-results/store";
import { showNoticeNotification } from "../../states/notifications";
import { prefersCpm } from "../../states/speed-unit";
import { secondsToString } from "../../utils/date-and-time";
import { isOfflineMode } from "../../utils/env";
import { createErrorMessage } from "../../utils/error";
import { formatAccuracy } from "../../utils/format";
import { download } from "../../utils/misc";
import { getLanguageDisplayString } from "../../utils/strings";
import { get as getTypingSpeedUnit } from "../../utils/typing-speed-units";
import { Button } from "../common/Button";
import { H2, H3 } from "../common/Headers";

const SHOWN_RESULTS = 100;

function modeText(result: LocalResult): string {
  const mode = t(result.mode);
  if (result.mode === "time") return `${mode} ${result.mode2} 秒`;
  if (result.mode === "words") return `${mode} ${result.mode2}`;
  return mode;
}

function extrasText(result: LocalResult): string {
  return [
    result.punctuation ? t("punctuation") : undefined,
    result.numbers ? t("numbers") : undefined,
    result.difficulty !== "normal" ? t(result.difficulty) : undefined,
    result.lazyMode ? t("lazy") : undefined,
    ...result.funbox.map((name) => name.replace(/_/g, " ")),
  ]
    .filter((it) => it !== undefined)
    .join(" · ");
}

function unitForLanguage(language: string): "cpm" | "wpm" {
  return prefersCpm(language) ? "cpm" : "wpm";
}

function formatSpeedInUnit(
  wpm: number,
  unit: "cpm" | "wpm",
  withSuffix = true,
): string {
  const value = getTypingSpeedUnit(unit).fromWpm(wpm);
  const formatted = getConfig.alwaysShowDecimalPlaces
    ? roundTo2(value).toFixed(2)
    : Math.round(value).toString();
  if (!withSuffix) return formatted;
  return `${formatted} ${unit === "cpm" ? "字/分" : "wpm"}`;
}

function languageLabel(language: string): string {
  return getLanguageDisplayString(
    language as Parameters<typeof getLanguageDisplayString>[0],
  );
}

/** The results saved in this browser (offline build): history and backups. */
export function HistoryPage(): JSXElement {
  const [selectedLanguage, setSelectedLanguage] = createSignal<string>("all");

  const availableLanguages = createMemo(() => {
    const counts = new Map<string, number>();
    for (const r of localResults()) {
      counts.set(r.language, (counts.get(r.language) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([lang, count]) => ({ lang, count }));
  });

  const activeLanguage = createMemo(() => {
    const sel = selectedLanguage();
    if (sel === "all") return "all";
    return availableLanguages().some((item) => item.lang === sel) ? sel : "all";
  });

  const filteredResults = createMemo(() => {
    const lang = activeLanguage();
    const all = localResults();
    return lang === "all" ? all : all.filter((r) => r.language === lang);
  });

  const newestFirst = createMemo(() =>
    filteredResults().slice(-SHOWN_RESULTS).reverse(),
  );

  const stats = createMemo(() => {
    const list = filteredResults();
    if (list.length === 0) return undefined;

    const cpmItems = list.filter((r) => prefersCpm(r.language));
    const wpmItems = list.filter((r) => !prefersCpm(r.language));
    const isMixed = cpmItems.length > 0 && wpmItems.length > 0;
    const singleUnit: "cpm" | "wpm" = cpmItems.length > 0 ? "cpm" : "wpm";

    const last10 = list.slice(-10);
    const avg = (items: LocalResult[], pick: (r: LocalResult) => number) =>
      items.reduce((total, r) => total + pick(r), 0) / items.length;

    let bestPrimary: string;
    let bestSub: string | undefined;
    let avgPrimary: string;
    let avgSub: string | undefined;

    if (!isMixed) {
      bestPrimary = formatSpeedInUnit(
        Math.max(...list.map((r) => r.wpm)),
        singleUnit,
      );
      avgPrimary = `${formatSpeedInUnit(
        avg(last10, (r) => r.wpm),
        singleUnit,
      )} · ${formatAccuracy(avg(last10, (r) => r.acc))}`;
    } else {
      const bestCpm = Math.max(...cpmItems.map((r) => r.wpm));
      const bestWpm = Math.max(...wpmItems.map((r) => r.wpm));
      bestPrimary = formatSpeedInUnit(bestCpm, "cpm");
      bestSub = `英文 ${formatSpeedInUnit(bestWpm, "wpm")}`;

      const cpmLast10 = cpmItems.slice(-10);
      const wpmLast10 = wpmItems.slice(-10);
      avgPrimary = `准确率 ${formatAccuracy(avg(last10, (r) => r.acc))}`;
      avgSub = `${formatSpeedInUnit(
        avg(cpmLast10, (r) => r.wpm),
        "cpm",
      )} / ${formatSpeedInUnit(
        avg(wpmLast10, (r) => r.wpm),
        "wpm",
      )}`;
    }

    return {
      count: list.length,
      seconds: list.reduce((total, r) => total + r.testDuration, 0),
      bestPrimary,
      bestSub,
      avgPrimary,
      avgSub,
    };
  });

  const onExport = (): void => {
    const date = new Date().toISOString().slice(0, 10);
    download({
      filename: `dazi.win-results-${date}.json`,
      data: new Blob([exportLocalResults()], { type: "application/json" }),
    });
  };

  let fileInput: HTMLInputElement | undefined;
  const onImport = async (file: File): Promise<void> => {
    try {
      const added = await importLocalResults(await file.text());
      showNoticeNotification(`已导入 ${added} 条成绩`);
    } catch (e) {
      showNoticeNotification(createErrorMessage(e, "导入失败：文件格式不对"));
    }
  };

  const onClear = (): void => {
    if (
      !window.confirm(
        "确定清空本地保存的全部成绩吗？此操作无法撤销，建议先导出备份。",
      )
    ) {
      return;
    }
    void clearLocalResults().then(() => {
      showNoticeNotification("已清空本地成绩");
    });
  };

  return (
    <div class="content-grid grid content-start gap-8">
      <section>
        <H2 fa={{ icon: "fa-history" }} text="本地成绩" />
        <p class="leading-relaxed text-sub">
          <Show
            when={isOfflineMode()}
            fallback="未登录时，成绩保存在当前浏览器（IndexedDB）中。登录后可以一键同步到账号；清除浏览器数据或换设备前，也可以先导出备份。"
          >
            成绩只保存在当前浏览器（IndexedDB）中，不会上传。清除浏览器数据或换设备前，请先导出备份。
          </Show>
        </p>
      </section>

      <Show when={availableLanguages().length > 1}>
        <section class="flex flex-wrap items-center gap-2">
          <div class="flex flex-wrap items-center gap-1 rounded-(--roundness) bg-sub-alt p-1 text-em-xs">
            <Button
              variant="text"
              class="px-3 py-1.5"
              active={activeLanguage() === "all"}
              onClick={() => setSelectedLanguage("all")}
            >
              {`全部 (${localResults().length})`}
            </Button>
            <For each={availableLanguages()}>
              {(item) => (
                <Button
                  variant="text"
                  class="px-3 py-1.5"
                  active={activeLanguage() === item.lang}
                  onClick={() => setSelectedLanguage(item.lang)}
                >
                  {`${languageLabel(item.lang)} (${item.count})`}
                </Button>
              )}
            </For>
          </div>
        </section>
      </Show>

      <Show
        when={stats()}
        fallback={
          <p class="leading-relaxed text-sub">
            还没有成绩。完成一次测试后，成绩会自动保存在这里。
          </p>
        }
      >
        {(s) => (
          <section class="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Stat label="测试次数" value={String(s().count)} />
            <Stat
              label="打字时长"
              value={secondsToString(Math.round(s().seconds), true, true)}
            />
            <Stat label="最快速度" value={s().bestPrimary} sub={s().bestSub} />
            <Stat
              label="最近 10 次平均"
              value={s().avgPrimary}
              sub={s().avgSub}
            />
          </section>
        )}
      </Show>

      <section class="flex flex-wrap gap-2">
        <Button
          fa={{ icon: "fa-file-export" }}
          text="导出备份"
          onClick={onExport}
          disabled={localResults().length === 0}
        />
        <input
          ref={(el) => (fileInput = el)}
          type="file"
          accept="application/json,.json"
          class="hidden"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file !== undefined) void onImport(file);
          }}
        />
        <Button
          fa={{ icon: "fa-file-import" }}
          text="导入备份"
          onClick={() => fileInput?.click()}
        />
        <Button
          fa={{ icon: "fa-trash" }}
          text="清空"
          onClick={onClear}
          disabled={localResults().length === 0}
        />
      </section>

      <Show when={newestFirst().length > 0}>
        <section>
          <H3
            fa={{ icon: "fa-chart-line" }}
            text={
              filteredResults().length > SHOWN_RESULTS
                ? `最近 ${SHOWN_RESULTS} 次`
                : "全部记录"
            }
          />
          <div class="overflow-x-auto rounded-(--roundness)">
            <table class="w-full text-left text-em-sm">
              <thead class="text-sub">
                <tr>
                  <th class="px-3 py-2.5 font-normal">速度</th>
                  <th class="px-3 py-2.5 font-normal">原始</th>
                  <th class="px-3 py-2.5 font-normal">准确率</th>
                  <th class="px-3 py-2.5 font-normal">稳定性</th>
                  <th class="px-3 py-2.5 font-normal">模式</th>
                  <th class="px-3 py-2.5 font-normal">语言</th>
                  <th class="px-3 py-2.5 font-normal">时间</th>
                </tr>
              </thead>
              <tbody>
                <For each={newestFirst()}>
                  {(result) => {
                    const rowUnit = unitForLanguage(result.language);
                    return (
                      <tr class="odd:bg-sub-alt">
                        <td class="px-3 py-2.5 whitespace-nowrap text-main tabular-nums">
                          {formatSpeedInUnit(result.wpm, rowUnit)}
                        </td>
                        <td class="px-3 py-2.5 whitespace-nowrap tabular-nums">
                          {formatSpeedInUnit(result.rawWpm, rowUnit, false)}
                        </td>
                        <td class="px-3 py-2.5 whitespace-nowrap tabular-nums">
                          {formatAccuracy(result.acc)}
                        </td>
                        <td class="px-3 py-2.5 whitespace-nowrap tabular-nums">
                          {formatAccuracy(result.consistency)}
                        </td>
                        <td class="px-3 py-2.5">
                          {modeText(result)}
                          <Show when={extrasText(result) !== ""}>
                            <div class="mt-0.5 text-em-xs text-sub">
                              {extrasText(result)}
                            </div>
                          </Show>
                        </td>
                        <td class="px-3 py-2.5 whitespace-nowrap">
                          {languageLabel(result.language)}
                        </td>
                        <td class="px-3 py-2.5 whitespace-nowrap text-sub tabular-nums">
                          {new Date(result.timestamp).toLocaleString("zh-CN")}
                        </td>
                      </tr>
                    );
                  }}
                </For>
              </tbody>
            </table>
          </div>
        </section>
      </Show>
    </div>
  );
}

function Stat(props: {
  label: string;
  value: string;
  sub?: string;
}): JSXElement {
  return (
    <div class="rounded-(--roundness) bg-sub-alt p-4">
      <div class="mb-1 text-em-xs text-sub">{props.label}</div>
      <div class="text-em-xl leading-snug text-main tabular-nums">
        {props.value}
      </div>
      <Show when={props.sub !== undefined}>
        <div class="mt-1 text-em-xs text-sub tabular-nums">{props.sub}</div>
      </Show>
    </div>
  );
}
