import { JSXElement, Show } from "solid-js";

import { forkInfo } from "../../constants/fork";
import { isEnglishUi, tr } from "../../i18n";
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
          {tr(
            "打字赢（dazi.win）是一个极简、可高度定制的在线打字测试网站。它提供多种测试模式，以及主题、音效、平滑光标等丰富的个性化选项。测试时，文字直接显示在你正在输入的位置，实时反馈错字、速度和准确率，尽量还原自然的键盘打字体验。",
            "打字赢 (dazi.win) is a minimalistic and customizable online typing test. It features many test modes and plenty of ways to make it your own, such as themes, sounds and a smooth caret. During a test, the text appears right where you type, with real-time feedback on typos, speed and accuracy, to feel as close as possible to natural typing.",
          )}
        </p>
        <p class="mt-[1lh] leading-relaxed">
          {tr(
            "选择你喜欢的模式开始测试，记录进步，稳步提升打字速度。",
            "Pick a mode you like, track your progress and keep getting faster. ",
          )}
          <Show
            when={isOfflineMode()}
            fallback={tr(
              "不登录时，设置和成绩只保存在当前浏览器中；登录后会保存到你的账号。",
              "While you're signed out, your settings and results are saved only in this browser; sign in to save them to your account.",
            )}
          >
            {tr(
              "你的设置和成绩只保存在当前浏览器中。",
              "Your settings and results are saved only in this browser.",
            )}
          </Show>
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-align-left" }} text="word set" />
        <p class="leading-relaxed">
          {tr(
            "默认使用最常见的 200 个英文单词生成测试。你可以在设置中切换到扩展词库（最常见的 1000 个单词），或者直接换成简体中文、拼音、代码等其他语言。",
            "By default, tests are generated from the 200 most common English words. You can switch to an expanded set (the 1000 most common words) in the settings, or change to another language entirely, such as Simplified Chinese, Pinyin or code.",
          )}
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-keyboard" }} text="keybinds" />
        <p class="leading-relaxed">
          <Show
            when={isEnglishUi()}
            fallback={
              <>
                按 <QuickRestartHotkey /> 可以重新开始测试。按{" "}
                <CommandlineHotkey />{" "}
                打开命令行，不用鼠标就能使用全部功能。命令行支持英文和中文搜索。
              </>
            }
          >
            Press <QuickRestartHotkey /> to restart the test. Press{" "}
            <CommandlineHotkey /> to open the command line, where you can use
            every feature without touching your mouse. The command line can be
            searched in English and Chinese.
          </Show>
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-list-ol" }} text="stats" />
        <dl class="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-2.5">
          <dt class="font-medium text-main">wpm</dt>
          <dd class="m-0">
            {tr(
              "每分钟单词数：正确单词中的字符总数（含空格）除以 5，再换算到 60 秒。",
              "Words per minute: the total number of characters in the correctly typed words (including spaces), divided by 5 and normalised to 60 seconds.",
            )}
          </dd>

          <dt class="font-medium text-main">{tr("字/分 (cpm)", "cpm")}</dt>
          <dd class="m-0">
            {tr(
              "每分钟字符数：中文模式下默认自动切换为该单位，只计实际打出的汉字、标点和数字，不含词与词之间的空格。",
              "Characters per minute: used automatically when typing Chinese. Counts only the characters, punctuation and digits actually typed, not the spaces between words.",
            )}
          </dd>

          <dt class="font-medium text-main">raw wpm</dt>
          <dd class="m-0">
            {tr(
              "原始速度：计算方式同 wpm，但包含错误的单词。",
              "Raw speed: calculated just like wpm, but also includes incorrect words.",
            )}
          </dd>

          <dt class="font-medium text-main">acc</dt>
          <dd class="m-0">
            {tr(
              "准确率：正确按键所占的百分比。",
              "Accuracy: the percentage of correctly pressed keys.",
            )}
          </dd>

          <dt class="font-medium text-main">char</dt>
          <dd class="m-0">
            {tr(
              "字符统计：正确字符 / 错误字符 / 多余字符 / 漏打字符，测试结束后计算。",
              "Character stats: correct / incorrect / extra / missed characters, calculated after the test ends.",
            )}
          </dd>

          <dt class="font-medium text-main">consistency</dt>
          <dd class="m-0">
            {tr(
              "稳定性：基于原始速度的波动（变异系数）换算到 0 到 100，越接近 100% 越稳定。",
              "Consistency: the variation of your raw speed (coefficient of variation), mapped onto a scale from 0 to 100. Closer to 100% is more consistent.",
            )}
          </dd>
        </dl>
      </section>
      <section>
        <H3 fa={{ icon: "fa-chart-area" }} text="results screen" />
        <p class="leading-relaxed">
          {tr(
            "完成测试后可以看到速度、原始速度、准确率、字符统计、测试时长和测试类型等信息。图表上的主色线是每秒的速度，虚线是原始速度，红色叉号表示出错的位置。把鼠标移到图表上可以查看详细数据。",
            "After a test you can see your speed, raw speed, accuracy, character stats, test length, test type and more. On the chart, the main colored line is your speed each second, the dashed line is your raw speed, and red crosses mark your errors. Hover over the chart to see the details.",
          )}
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-bug" }} text="bug report or feature request" />
        <p class="leading-relaxed">
          {tr(
            "发现问题或有功能建议？欢迎到 ",
            "Found a bug or have an idea? Let us know on ",
          )}
          <a href={forkInfo.issuesUrl} target="_blank" rel="noopener">
            GitHub Issues
          </a>
          {tr(" 反馈。", ".")}
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-code" }} text="credits" />
        <p class="leading-relaxed">
          {tr(
            "本站基于开源项目 ",
            "This site is a modified version of the open source project ",
          )}
          <a href={forkInfo.upstreamUrl} target="_blank" rel="noopener">
            Monkeytype
          </a>
          {tr(
            " 修改，感谢原作者 Miodec 及所有贡献者。本站与 Monkeytype 项目没有任何关联，也未获其认可。",
            ". Thanks to its creator Miodec and all of its contributors. This site is not affiliated with or endorsed by the Monkeytype project.",
          )}
          <br />
          <br />
          {tr(
            "本站源代码同样以 ",
            "Its source code is also available under the ",
          )}
          <a
            href="https://www.gnu.org/licenses/gpl-3.0.html"
            target="_blank"
            rel="noopener"
          >
            GNU GPL v3
          </a>
          {tr(" 许可证开源：", " license: ")}
          <a href={forkInfo.repoUrl} target="_blank" rel="noopener">
            {forkInfo.repoUrl}
          </a>
        </p>
      </section>
    </div>
  );
}
