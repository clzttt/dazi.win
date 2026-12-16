import { JSXElement, Show } from "solid-js";

import { forkInfo } from "../../constants/fork";
import { isOfflineMode } from "../../utils/env";
import { H2, H3 } from "../common/Headers";
import { CommandlineHotkey } from "../core/hotkeys/CommandlineHotkey";
import { QuickRestartHotkey } from "../core/hotkeys/QuickRestartHotkey";

export function AboutPage(): JSXElement {
  return (
    <div class="content-grid grid content-start gap-8 leading-relaxed">
      <section>
        <H2 fa={{ icon: "fa-info-circle" }} text="about" />
        {/* the text of content/about.md, shown while the app loads */}
        <p class="leading-relaxed">
          打字赢（dazi.win）是一个极简、可高度定制的在线打字测试网站。它提供多种测试模式，以及主题、音效、平滑光标等丰富的个性化选项。测试时，文字直接显示在你正在输入的位置，实时反馈错字、速度和准确率，尽量还原自然的键盘打字体验。
        </p>
        <p class="mt-[1lh] leading-relaxed">
          选择你喜欢的模式开始测试，记录进步，稳步提升打字速度。
          <Show
            when={isOfflineMode()}
            fallback="不登录时，设置和成绩只保存在当前浏览器中；登录后会保存到你的账号。"
          >
            你的设置和成绩只保存在当前浏览器中。
          </Show>
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-align-left" }} text="word set" />
        <p class="leading-relaxed">
          默认使用最常见的 200
          个英文单词生成测试。你可以在设置中切换到扩展词库（最常见的 1000
          个单词），或者直接换成简体中文、拼音、代码等其他语言。
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-keyboard" }} text="keybinds" />
        <p class="leading-relaxed">
          按 <QuickRestartHotkey /> 可以重新开始测试。按 <CommandlineHotkey />{" "}
          打开命令行，不用鼠标就能使用全部功能。命令行支持英文和中文搜索。
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-list-ol" }} text="stats" />
        <dl class="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-2.5">
          <dt class="font-medium text-main">wpm</dt>
          <dd class="m-0">
            每分钟单词数：正确单词中的字符总数（含空格）除以 5，再换算到 60 秒。
          </dd>

          <dt class="font-medium text-main">字/分 (cpm)</dt>
          <dd class="m-0">
            每分钟字符数：中文模式下默认自动切换为该单位，只计实际打出的汉字、标点和数字，不含词与词之间的空格。
          </dd>

          <dt class="font-medium text-main">raw wpm</dt>
          <dd class="m-0">原始速度：计算方式同 wpm，但包含错误的单词。</dd>

          <dt class="font-medium text-main">acc</dt>
          <dd class="m-0">准确率：正确按键所占的百分比。</dd>

          <dt class="font-medium text-main">char</dt>
          <dd class="m-0">
            字符统计：正确字符 / 错误字符 / 多余字符 /
            漏打字符，测试结束后计算。
          </dd>

          <dt class="font-medium text-main">consistency</dt>
          <dd class="m-0">
            稳定性：基于原始速度的波动（变异系数）换算到 0 到 100，越接近 100%
            越稳定。
          </dd>
        </dl>
      </section>
      <section>
        <H3 fa={{ icon: "fa-chart-area" }} text="results screen" />
        <p class="leading-relaxed">
          完成测试后可以看到速度、原始速度、准确率、字符统计、测试时长和测试类型等信息。图表上的主色线是每秒的速度，虚线是原始速度，红色叉号表示出错的位置。把鼠标移到图表上可以查看详细数据。
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-bug" }} text="bug report or feature request" />
        <p class="leading-relaxed">
          发现问题或有功能建议？欢迎到{" "}
          <a href={forkInfo.issuesUrl} target="_blank" rel="noopener">
            GitHub Issues
          </a>{" "}
          反馈。
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-code" }} text="credits" />
        <p class="leading-relaxed">
          本站基于开源项目{" "}
          <a href={forkInfo.upstreamUrl} target="_blank" rel="noopener">
            Monkeytype
          </a>{" "}
          修改，感谢原作者 Miodec 及所有贡献者。本站与 Monkeytype
          项目没有任何关联，也未获其认可。
          <br />
          <br />
          本站源代码同样以{" "}
          <a
            href="https://www.gnu.org/licenses/gpl-3.0.html"
            target="_blank"
            rel="noopener"
          >
            GNU GPL v3
          </a>{" "}
          许可证开源：
          <a href={forkInfo.repoUrl} target="_blank" rel="noopener">
            {forkInfo.repoUrl}
          </a>
        </p>
      </section>
    </div>
  );
}
