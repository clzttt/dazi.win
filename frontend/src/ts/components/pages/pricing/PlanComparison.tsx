import { For, JSXElement } from "solid-js";

import { get as getServerConfiguration } from "../../../ape/server-configuration";

/** Only what Pro really changes (the worker enforces each). */
function rows(): [string, string, string][] {
  const limits = getServerConfiguration()?.results.limits ?? {
    regularUser: 1000,
    premiumUser: 10000,
  };
  const count = (n: number): string => n.toLocaleString("zh-CN");
  return [
    [
      "云端成绩历史",
      `最近 ${count(limits.regularUser)} 条`,
      `最近 ${count(limits.premiumUser)} 条`,
    ],
    // worker/api/tags.ts MAX_TAGS, presets.ts MAX_PRESETS
    ["标签", "10 个", "50 个"],
    ["预设", "10 个", "50 个"],
    ["Pro 徽章", "—", "公开主页和排行榜上显示"],
    ["站内广告", "可能展示", "不展示"],
  ];
}

/** Free and Pro side by side. */
export function PlanComparison(): JSXElement {
  return (
    <table class="w-full border-separate border-spacing-y-1 text-left">
      <thead class="text-xs text-sub">
        <tr>
          <th class="py-1 font-normal">权益</th>
          <th class="py-1 font-normal">免费版</th>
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
