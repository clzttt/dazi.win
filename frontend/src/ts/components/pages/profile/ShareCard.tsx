import { PersonalBest, PersonalBests } from "@monkeytype/schemas/shared";
import { format } from "date-fns/format";
import { createEffect, createMemo, JSXElement, onMount, Show } from "solid-js";

import { getConfig } from "../../../config/store";
import { forkInfo } from "../../../constants/fork";
import { tr } from "../../../i18n";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../../../states/notifications";
import { speedUnitFor, speedUnitLabel } from "../../../states/speed-unit";
import { getTheme } from "../../../theme/state";
import { formatAccuracy, formatTypingSpeed } from "../../../utils/format";
import { download } from "../../../utils/misc";
import { getLanguageDisplayString } from "../../../utils/strings";
import { DeepReadonly } from "../../../utils/types";
import { Button } from "../../common/Button";

/** The png's size: a link preview's, which chats and feeds show whole. */
const WIDTH = 1200;
const HEIGHT = 630;
const MARGIN = 80;

/** Durations tried in this order, as the badge's (worker/badge.ts). */
const TIME_MODES = ["60", "30", "15", "120"] as const;

type Best = { pb: DeepReadonly<PersonalBest>; mode2: string };

/** The result on the card: the first duration with one, the fastest there. */
function pickBest(time: DeepReadonly<PersonalBests["time"]>): Best | undefined {
  for (const mode2 of TIME_MODES) {
    const [pb] = [...(time[mode2] ?? [])].sort((a, b) => b.wpm - a.wpm);
    if (pb !== undefined) return { pb, mode2 };
  }
  return undefined;
}

/**
 * The user's best result as a picture to share, and a button copying it as a
 * png. The canvas shown is what's copied. Shown on their own profile only,
 * once they have a timed result.
 */
export function ShareCard(props: {
  name: string;
  time: DeepReadonly<PersonalBests["time"]>;
}): JSXElement {
  const best = createMemo(() => pickBest(props.time));
  return (
    <Show when={best()}>{(it) => <Card name={props.name} best={it()} />}</Show>
  );
}

function Card(props: { name: string; best: Best }): JSXElement {
  let canvasRef: HTMLCanvasElement | undefined;

  const draw = (): void => {
    if (canvasRef !== undefined) drawCard(canvasRef, props.name, props.best);
  };
  // again on a theme, unit or result change
  createEffect(draw);
  onMount(() => {
    // the first drawing may have come before the site's font
    void document.fonts.ready.then(draw);
  });

  const copy = async (): Promise<void> => {
    if (canvasRef === undefined) return;
    const png = toPng(canvasRef);
    try {
      // the promise, not its blob: Safari only takes a write made during the
      // click
      // oxlint-disable-next-line compat/compat
      const item = new ClipboardItem({ "image/png": png });
      await navigator.clipboard.write([item]);
      showSuccessNotification(
        tr(
          "图片已复制，可以直接粘贴转发",
          "Image copied: paste it anywhere to share",
        ),
      );
    } catch (error) {
      console.error("Error copying the share card", error);
      await save(png);
    }
  };

  const save = async (png: Promise<Blob>): Promise<void> => {
    try {
      download({ data: await png, filename: `dazi-win-${props.name}.png` });
      showNoticeNotification(
        tr(
          "当前浏览器不能复制图片，已改为下载",
          "This browser can't copy images, so it was downloaded instead",
        ),
      );
    } catch (error) {
      showErrorNotification(tr("图片生成失败", "Failed to create the image"), {
        error,
      });
    }
  };

  return (
    <div class="grid justify-items-center gap-4 rounded bg-sub-alt p-4">
      <canvas
        ref={(el) => (canvasRef = el)}
        width={WIDTH}
        height={HEIGHT}
        role="img"
        aria-label={tr("我的成绩卡片", "My result card")}
        class="h-auto w-full max-w-xl rounded"
      ></canvas>
      <Button
        fa={{ icon: "fa-copy", fixedWidth: true }}
        text={tr("复制图片", "copy image")}
        onClick={() => void copy()}
      />
    </div>
  );
}

async function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error("The canvas gave no image"));
      else resolve(blob);
    }, "image/png");
  });
}

/** Draws the card in the current theme, in the page's font. */
function drawCard(canvas: HTMLCanvasElement, name: string, best: Best): void {
  const theme = getTheme();
  const { pb, mode2 } = best;
  const unit = speedUnitFor(pb.language, getConfig.typingSpeedUnit);
  const speed = formatTypingSpeed(pb.wpm, { unit });

  const ctx = canvas.getContext("2d");
  if (ctx === null) return;
  const { fontFamily } = getComputedStyle(canvas);
  const right = WIDTH - MARGIN;
  /** Returns the text's width. */
  const text = (
    content: string,
    x: number,
    y: number,
    size: number,
    color: string,
    options: { align?: CanvasTextAlign; maxWidth?: number } = {},
  ): number => {
    ctx.font = `${size}px ${fontFamily}`;
    ctx.fillStyle = color;
    ctx.textAlign = options.align ?? "left";
    ctx.fillText(content, x, y, options.maxWidth);
    return ctx.measureText(content).width;
  };

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  drawLogo(ctx, MARGIN, 72, 56, theme.main);
  text(forkInfo.name, MARGIN + 76, 114, 40, theme.text);
  text(name, right, 114, 40, theme.text, { align: "right", maxWidth: 600 });

  const speedWidth = text(speed, MARGIN - 8, 380, 220, theme.main);
  text(speedUnitLabel(unit), MARGIN + speedWidth + 16, 380, 56, theme.sub);

  const details = [
    tr(`${mode2} 秒`, `${mode2} seconds`),
    getLanguageDisplayString(pb.language),
    tr(
      `准确率 ${formatAccuracy(pb.acc)}`,
      `${formatAccuracy(pb.acc)} accuracy`,
    ),
  ].join(" · ");
  text(details, MARGIN, 465, 40, theme.text, { maxWidth: WIDTH - MARGIN * 2 });

  text(forkInfo.domain, MARGIN, 562, 34, theme.main);
  text(format(pb.timestamp, "yyyy-MM-dd"), right, 562, 34, theme.sub, {
    align: "right",
  });
}

/** The site's mark (static/images/logo-mark.svg). */
function drawLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 200, size / 200);
  ctx.strokeStyle = color;
  ctx.lineWidth = 18;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.roundRect(22, 22, 156, 156, 30);
  ctx.moveTo(62, 70);
  ctx.lineTo(98, 100);
  ctx.lineTo(62, 130);
  ctx.moveTo(110, 132);
  ctx.lineTo(142, 132);
  ctx.stroke();
  ctx.restore();
}

export const __testing = { pickBest };
