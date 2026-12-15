import { createMemo, For, JSXElement, Show } from "solid-js";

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
import { secondsToString } from "../../utils/date-and-time";
import { createErrorMessage } from "../../utils/error";
import { formatAccuracy, formatTypingSpeed } from "../../utils/format";
import { download } from "../../utils/misc";
import { getLanguageDisplayString } from "../../utils/strings";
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

/** The results saved in this browser (offline build): history and backups. */
export function HistoryPage(): JSXElement {
  const newestFirst = createMemo(() =>
    localResults().slice(-SHOWN_RESULTS).reverse(),
  );

  const stats = createMemo(() => {
    const all = localResults();
    if (all.length === 0) return undefined;
    const last10 = all.slice(-10);
    const avg = (pick: (r: LocalResult) => number): number =>
      last10.reduce((total, r) => total + pick(r), 0) / last10.length;
    return {
      count: all.length,
      seconds: all.reduce((total, r) => total + r.testDuration, 0),
      best: Math.max(...all.map((r) => r.wpm)),
      avgWpm: avg((r) => r.wpm),
      avgAcc: avg((r) => r.acc),
    };
  });

  const speed = (wpm: number): string =>
    formatTypingSpeed(wpm, { suffix: ` ${getConfig.typingSpeedUnit}` });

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
    <div class="content-grid grid gap-8">
      <section>
        <H2 fa={{ icon: "fa-history" }} text="本地成绩" />
        <p class="text-sub">
          成绩只保存在当前浏览器（IndexedDB）中，不会上传。清除浏览器数据或换设备前，请先导出备份。
        </p>
      </section>

      <Show
        when={stats()}
        fallback={<p>还没有成绩。完成一次测试后，成绩会自动保存在这里。</p>}
      >
        {(s) => (
          <section class="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Stat label="测试次数" value={String(s().count)} />
            <Stat
              label="打字时长"
              value={secondsToString(Math.round(s().seconds), true, true)}
            />
            <Stat label="最快速度" value={speed(s().best)} />
            <Stat
              label="最近 10 次平均"
              value={`${speed(s().avgWpm)} · ${formatAccuracy(s().avgAcc)}`}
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
              localResults().length > SHOWN_RESULTS
                ? `最近 ${SHOWN_RESULTS} 次`
                : "全部记录"
            }
          />
          <div class="overflow-x-auto">
            <table class="w-full text-left text-em-sm">
              <thead class="text-sub">
                <tr>
                  <th class="p-2 font-normal">速度</th>
                  <th class="p-2 font-normal">原始</th>
                  <th class="p-2 font-normal">准确率</th>
                  <th class="p-2 font-normal">稳定性</th>
                  <th class="p-2 font-normal">模式</th>
                  <th class="p-2 font-normal">语言</th>
                  <th class="p-2 font-normal">时间</th>
                </tr>
              </thead>
              <tbody>
                <For each={newestFirst()}>
                  {(result) => (
                    <tr class="odd:bg-sub-alt">
                      <td class="p-2 text-main">{speed(result.wpm)}</td>
                      <td class="p-2">{formatTypingSpeed(result.rawWpm)}</td>
                      <td class="p-2">{formatAccuracy(result.acc)}</td>
                      <td class="p-2">{formatAccuracy(result.consistency)}</td>
                      <td class="p-2">
                        {modeText(result)}
                        <Show when={extrasText(result) !== ""}>
                          <div class="text-em-xs text-sub">
                            {extrasText(result)}
                          </div>
                        </Show>
                      </td>
                      <td class="p-2">
                        {getLanguageDisplayString(
                          result.language as Parameters<
                            typeof getLanguageDisplayString
                          >[0],
                        )}
                      </td>
                      <td class="p-2 text-sub">
                        {new Date(result.timestamp).toLocaleString("zh-CN")}
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </section>
      </Show>
    </div>
  );
}

function Stat(props: { label: string; value: string }): JSXElement {
  return (
    <div>
      <div class="text-sub">{props.label}</div>
      <div class="text-em-xl text-main">{props.value}</div>
    </div>
  );
}
