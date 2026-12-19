import { getConfig } from "../../../../config/store";
import { formatTypingSpeed } from "../../../../utils/format";
import { tr } from "../../../../i18n";

export function speedBalloon(wpm: number): string | undefined {
  const unit = getConfig.typingSpeedUnit;
  const unitLabel = unit === "cpm" ? tr("字/分", "cpm") : unit;
  if (getConfig.alwaysShowDecimalPlaces) {
    return unit !== "wpm" ? `${wpm.toFixed(2)} wpm` : undefined;
  }
  let text = formatTypingSpeed(wpm, {
    showDecimalPlaces: true,
    suffix: ` ${unitLabel}`,
  });
  if (unit !== "wpm") text += ` (${wpm.toFixed(2)} wpm)`;
  return text;
}
