import * as ConfigSchemas from "@monkeytype/schemas/configs";
import { parseWithSchema as parseJsonWithSchema } from "@monkeytype/util/json";
import {
  showSuccessNotification,
  showErrorNotification,
} from "../states/notifications";
import {
  configLS,
  saveToLocalStorage,
  saveFullConfigToLocalStorage,
} from "./persistence";
import { setFullConfigStore } from "./store";
import { getDefaultConfig } from "../constants/default-config";
import { migrateConfig } from "./utils";
import { setConfig } from "./setters";
import { deleteConfig } from "../ape/config";
import { typedKeys } from "@monkeytype/util/objects";
import { batch } from "solid-js";

export async function applyConfigFromJson(json: string): Promise<void> {
  try {
    const parsedConfig = parseJsonWithSchema(
      json,
      ConfigSchemas.PartialConfigSchema.strip(),
      {
        migrate: (value) => {
          if (Array.isArray(value)) {
            throw new Error("Invalid config");
          }
          return migrateConfig(value);
        },
      },
    );
    await applyConfig(parsedConfig);
    saveFullConfigToLocalStorage();
    showSuccessNotification("Done");
  } catch (e) {
    console.error(e);
    showErrorNotification("Failed to import settings", { error: e });
  }
}

const KEYMAP_DEFAULT_MIGRATION_KEY = "daziKeymapDefaultV1";
const QUICK_RESTART_DEFAULT_MIGRATION_KEY = "daziQuickRestartTabV1";
const UI_PRESET_DEFAULT_MIGRATION_KEY = "daziDefaultUiPresetV1";
const TIMER_MINI_DEFAULT_MIGRATION_KEY = "daziTimerMiniV1";
const MIGRATION_KEYS = [
  KEYMAP_DEFAULT_MIGRATION_KEY,
  QUICK_RESTART_DEFAULT_MIGRATION_KEY,
  UI_PRESET_DEFAULT_MIGRATION_KEY,
  TIMER_MINI_DEFAULT_MIGRATION_KEY,
];

function migrateTo8008UiPreset(config: ConfigSchemas.Config): void {
  if (config.theme === "nord") {
    config.theme = "8008";
    window.localStorage.removeItem("firstPaintThemeCss");
  }
  if (config.themeDark === "nord") config.themeDark = "8008";
  if (config.themeLight === "nord_light") config.themeLight = "serika";
  if (config.fontFamily === "Roboto_Mono") config.fontFamily = "Nunito";
  if (config.fontSize === 2) config.fontSize = 2.2;
  if (!config.colorfulMode) config.colorfulMode = true;
  if (config.highlightMode === "letter") {
    config.highlightMode = "next_two_words";
  }
  if (config.indicateTypos === "off") config.indicateTypos = "below";
  if (!config.smoothLineScroll) config.smoothLineScroll = true;
  if (!config.showAllLines) config.showAllLines = true;
  if (config.maxLineWidth === 0) config.maxLineWidth = 60;
  if (!config.hideExtraLetters) config.hideExtraLetters = true;
  if (!config.strictSpace) config.strictSpace = true;
  if (config.time === 30) config.time = 60;
  if (config.words === 50) config.words = 100;
  if (config.soundVolume === 0.5) config.soundVolume = 0.1;
  if (config.minAccCustom === 90) config.minAccCustom = 96;
}

export async function loadFromLocalStorage(): Promise<void> {
  console.log("loading localStorage config");
  const newConfig = configLS.get();
  if (newConfig === undefined) {
    await resetConfig();
    for (const key of MIGRATION_KEYS) window.localStorage.setItem(key, "1");
  } else {
    if (
      window.localStorage.getItem(KEYMAP_DEFAULT_MIGRATION_KEY) === null &&
      newConfig.keymapMode === "off"
    ) {
      newConfig.keymapMode = "react";
    }
    if (
      window.localStorage.getItem(QUICK_RESTART_DEFAULT_MIGRATION_KEY) ===
        null &&
      newConfig.quickRestart === "off"
    ) {
      newConfig.quickRestart = "tab";
    }
    if (window.localStorage.getItem(UI_PRESET_DEFAULT_MIGRATION_KEY) === null) {
      migrateTo8008UiPreset(newConfig);
    }
    // the timer was off by default (the 8008 preset): back to the mini
    // countdown, once. This browser's config only: a signed in user's own
    // (the server's) is applied after, as it is
    if (
      window.localStorage.getItem(TIMER_MINI_DEFAULT_MIGRATION_KEY) === null &&
      newConfig.timerStyle === "off"
    ) {
      newConfig.timerStyle = "mini";
    }
    for (const key of MIGRATION_KEYS) window.localStorage.setItem(key, "1");
    await applyConfig(newConfig);
    saveFullConfigToLocalStorage(true);
  }
}

const lastConfigsToApply: Set<keyof ConfigSchemas.Config> = new Set([
  "keymapMode",
  "minWpm",
  "minAcc",
  "minBurst",
  "paceCaret",
  "quoteLength", //quote length sets mode,
  "words",
  "time",
  "mode", // mode sets punctuation and numbers
  "numbers",
  "punctuation",
  "funbox",
  "autoSwitchTheme", // theme, customTheme and customThemeColors disable it
]);

export async function applyConfig(
  partialConfig: Partial<ConfigSchemas.Config>,
): Promise<void> {
  if (partialConfig === undefined || partialConfig === null) return;

  //migrate old values if needed, remove additional keys and merge with default config
  const fullConfig: ConfigSchemas.Config = migrateConfig(partialConfig);

  const configKeysToReset: (keyof ConfigSchemas.Config)[] = [];

  // batch so store effects run once, after the whole config is applied
  batch(() => {
    setFullConfigStore(getDefaultConfig());

    const firstKeys = typedKeys(fullConfig).filter(
      (key) => !lastConfigsToApply.has(key),
    );

    for (const configKey of [...firstKeys, ...lastConfigsToApply]) {
      const configValue = fullConfig[configKey];

      const set = setConfig(configKey, configValue, { nosave: true });

      if (!set) {
        configKeysToReset.push(configKey);
      }
    }
  });

  for (const key of configKeysToReset) {
    saveToLocalStorage(key);
  }
}

export async function resetConfig(): Promise<void> {
  await applyConfig(getDefaultConfig());
  await deleteConfig();
  saveFullConfigToLocalStorage(true);
}
