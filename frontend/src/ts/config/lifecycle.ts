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

export async function loadFromLocalStorage(): Promise<void> {
  console.log("loading localStorage config");
  const newConfig = configLS.get();
  if (newConfig === undefined) {
    await resetConfig();
    window.localStorage.setItem(KEYMAP_DEFAULT_MIGRATION_KEY, "1");
    window.localStorage.setItem(QUICK_RESTART_DEFAULT_MIGRATION_KEY, "1");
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
    window.localStorage.setItem(KEYMAP_DEFAULT_MIGRATION_KEY, "1");
    window.localStorage.setItem(QUICK_RESTART_DEFAULT_MIGRATION_KEY, "1");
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
