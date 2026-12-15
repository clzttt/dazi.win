import { JSXElement } from "solid-js";

import { forkInfo } from "../../constants/fork";
import { H2, H3 } from "../common/Headers";
import { CommandlineHotkey } from "../core/hotkeys/CommandlineHotkey";
import { QuickRestartHotkey } from "../core/hotkeys/QuickRestartHotkey";

export function AboutPage(): JSXElement {
  return (
    <div class="content-grid grid gap-8">
      <section>
        <H2 fa={{ icon: "fa-info-circle" }} text="about" />
        <p>
          打字赢（dazi.win）
          是一个极简、可高度定制的在线打字测试网站。它提供多种测试模式，以及主题、音效、平滑光标等丰富的个性化选项。测试时，文字直接显示在你正在输入的位置，实时反馈错字、速度和准确率，尽量还原自然的键盘打字体验。
          <br />
          <br />
          选择你喜欢的模式开始测试，记录进步，稳步提升打字速度。你的设置和成绩只保存在当前浏览器中。
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-align-left" }} text="word set" />
        <p>
          默认使用最常见的 200
          个英文单词生成测试。你可以在设置中切换到扩展词库（最常见的 1000
          个单词），或者直接换成其他语言。
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-keyboard" }} text="keybinds" />
        <p>
          按 <QuickRestartHotkey /> 可以重新开始测试。按 <CommandlineHotkey />{" "}
          打开命令行，不用鼠标就能使用全部功能。命令行支持英文和中文搜索。
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-list-ol" }} text="stats" />
        <dl class="grid">
          <dt class="col-1 mr-4">wpm</dt>
          <dd class="col-2">
            - 每分钟单词数：正确单词中的字符总数（含空格）除以 5，再换算到 60
            秒。
          </dd>

          <dt class="col-1 mr-4">raw wpm</dt>
          <dd class="col-2">- 原始速度：计算方式同 wpm，但包含错误的单词。</dd>

          <dt class="col-1 mr-4">acc</dt>
          <dd class="col-2">- 准确率：正确按键所占的百分比。</dd>

          <dt class="col-1 mr-4">char</dt>
          <dd class="col-2">
            - 字符统计：正确字符 / 错误字符 / 多余字符 /
            漏打字符，测试结束后计算。
          </dd>

          <dt class="col-1 mr-4">consistency</dt>
          <dd class="col-2">
            - 稳定性：基于原始速度的波动（变异系数）换算到 0 到 100，越接近 100%
            越稳定。
          </dd>
        </dl>
      </section>
      <section>
        <H3 fa={{ icon: "fa-chart-area" }} text="results screen" />
        <p>
          完成测试后可以看到
          wpm、原始速度、准确率、字符统计、测试时长和测试类型等信息。图表上的主色线是每秒的速度，灰线是原始速度，红色叉号表示出错的位置。把鼠标移到图表上可以查看详细数据。
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-bug" }} text="bug report or feature request" />
        <p>
          发现问题或有功能建议？欢迎到{" "}
          <a href={forkInfo.issuesUrl} target="_blank" rel="noopener">
            GitHub Issues
          </a>{" "}
          反馈。
        </p>
      </section>
      <section>
        <H3 fa={{ icon: "fa-code" }} text="credits" />
        <p>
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
