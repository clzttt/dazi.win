import { For, JSXElement } from "solid-js";

import { get as getServerConfiguration } from "../../../ape/server-configuration";
import { tr } from "../../../i18n";

/** Only what Pro really changes (the worker enforces each). */
function rows(): [string, string, string][] {
  const limits = getServerConfiguration()?.results.limits ?? {
    regularUser: 1000,
    premiumUser: 10000,
  };
  const count = (n: number): string => n.toLocaleString("zh-CN");
  return [
    [
      tr("云端成绩历史", "Cloud result history"),
      tr(
        `最近 ${count(limits.regularUser)} 条`,
        `Last ${count(limits.regularUser)} results`,
      ),
      tr(
        `最近 ${count(limits.premiumUser)} 条`,
        `Last ${count(limits.premiumUser)} results`,
      ),
    ],
    // worker/api/tags.ts MAX_TAGS, presets.ts MAX_PRESETS
    [tr("标签", "Tags"), tr("10 个", "10"), tr("50 个", "50")],
    [tr("预设", "Presets"), tr("10 个", "10"), tr("50 个", "50")],
    [
      tr("Pro 徽章", "Pro badge"),
      "—",
      tr(
        "公开主页和排行榜上显示",
        "Shown on your public profile and leaderboards",
      ),
    ],
    [
      tr("站内广告", "Ads"),
      tr("可能展示", "May be shown"),
      tr("不展示", "None"),
    ],
  ];
}

/** Free and Pro side by side. */
export function PlanComparison(): JSXElement {
  return (
    <table class="w-full border-separate border-spacing-y-1 text-left">
      <thead class="text-xs text-sub">
        <tr>
          <th class="py-1 font-normal">{tr("权益", "feature")}</th>
          <th class="py-1 font-normal">{tr("免费版", "free")}</th>
          <th class="py-1 font-normal text-main">Pro</th>
        </tr>
      </thead>
      <tbody>
        <For each={rows()}>
          {([name, free, pro]) => (
            <tr>
              <td class="py-1 text-sub">{name}</td>
              <td class="py-1 text-text">{free}</td>
              <td class="py-1 text-text">{pro}</td>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  );
}
