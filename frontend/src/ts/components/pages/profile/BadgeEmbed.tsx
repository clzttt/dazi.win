import { For, JSXElement } from "solid-js";

import { forkInfo } from "../../../constants/fork";
import { tr } from "../../../i18n";
import { showNoticeNotification } from "../../../states/notifications";
import { Button } from "../../common/Button";

const ALT = tr("打字赢 打字速度", "打字赢 typing speed");

/**
 * The user's README badge (worker/badge.ts, /badge/<name>.svg) and the code
 * to embed it, linked to their public profile: for a GitHub profile README
 * or a blog. Shown on their own profile only.
 */
export function BadgeEmbed(props: { name: string }): JSXElement {
  const badgeUrl = () => `${forkInfo.url}/badge/${props.name}.svg`;
  const profileUrl = () => `${forkInfo.url}/profile/${props.name}`;
  const snippets = () => [
    {
      label: "Markdown",
      code: `[![${ALT}](${badgeUrl()})](${profileUrl()})`,
    },
    {
      label: "HTML",
      code: `<a href="${profileUrl()}"><img src="${badgeUrl()}" alt="${ALT}"></a>`,
    },
  ];

  const copy = (code: string): void => {
    navigator.clipboard.writeText(code).then(
      () => showNoticeNotification(tr("已复制", "Copied to clipboard")),
      () =>
        alert(
          tr(
            `复制失败，请手动复制：${code}`,
            `Failed to copy, please copy it manually: ${code}`,
          ),
        ),
    );
  };

  return (
    <div class="grid gap-4 rounded bg-sub-alt p-4">
      <div class="flex flex-wrap items-center gap-4">
        <span class="text-sub">{tr("README 徽章", "README badge")}</span>
        {/* this origin's, so a local build previews its own */}
        <img
          src={`${location.origin}/badge/${props.name}.svg`}
          alt={ALT}
          height="20"
        />
      </div>
      <For each={snippets()}>
        {(snippet) => (
          <div class="grid grid-cols-[5rem_1fr_auto] items-center gap-2">
            <span class="text-xs text-sub">{snippet.label}</span>
            <code class="overflow-x-auto rounded bg-bg p-2 font-mono text-xs whitespace-nowrap text-text">
              {snippet.code}
            </code>
            <Button
              balloon={{
                text: tr(`复制 ${snippet.label}`, `copy ${snippet.label}`),
                position: "left",
              }}
              fa={{ icon: "fa-copy", fixedWidth: true }}
              onClick={() => copy(snippet.code)}
            />
          </div>
        )}
      </For>
      <span class="text-xs text-sub">
        {tr(
          "放进 GitHub 个人主页 README 或博客，显示你的最佳成绩（默认 60 秒，没有则 30、15、120 秒），每小时更新。只看中文：在图片地址后加 ?lang=chinese_simplified；指定时长：加 ?mode2=15。",
          "Put it in your GitHub profile README or blog to show your best result (60 seconds by default, else 30, 15 or 120), updated hourly. Chinese only: add ?lang=chinese_simplified to the image URL; a set duration: add ?mode2=15.",
        )}
      </span>
    </div>
  );
}
