import { ValidModeRule } from "@monkeytype/schemas/configuration";
import { Language } from "@monkeytype/schemas/languages";
import { Mode } from "@monkeytype/schemas/shared";
import { Accessor, For, JSXElement, Show } from "solid-js";

import { isAuthenticated } from "../../../auth/state";
import { tr } from "../../../i18n";
import { Selection } from "../../../states/leaderboard-selection";
import { FaSolidIcon } from "../../../types/font-awesome";
import { Button } from "../../common/Button";

type GroupItem<T> = { id: T; text: string; icon: FaSolidIcon };

/** The 7 day and all-time boards' languages (worker/api/leaderboards.ts), as shown. */
export const LEADERBOARD_LANGUAGE_NAMES: Partial<Record<Language, string>> = {
  english: "English",
  chinese_simplified: tr("简体中文", "Chinese (simplified)"),
  pinyin: tr("拼音", "Pinyin"),
};

export const leaderboardLanguageName = (language: Language): string =>
  LEADERBOARD_LANGUAGE_NAMES[language] ?? language;

type LanguagesByModeByMode2 = Partial<Record<Mode, Record<string, Language[]>>>;

type ValidLeaderboards = {
  last7Days: LanguagesByModeByMode2;
  allTime: LanguagesByModeByMode2;
  weekly: LanguagesByModeByMode2;
  daily: LanguagesByModeByMode2;
};

export type ModeSelect = Pick<Selection, "mode" | "mode2">;

export function Sidebar(props: {
  selection: Accessor<Selection>;
  onSelect: (selection: Selection) => void;
  validModeRules: ValidModeRule[];
  connectionsEnabled: boolean;
  /** daily and weekly xp boards: shown when the server has them */
  dailyEnabled: boolean;
  weeklyEnabled: boolean;
}): JSXElement {
  const updateSelection = (patch: Partial<Selection>) => {
    props.onSelect(
      normalizeSelection(
        { ...props.selection(), ...patch } as Selection,
        getValidLeaderboards(props.validModeRules),
      ),
    );
  };

  const selectType = (type: Selection["type"]) => {
    updateSelection({ type });
  };

  const selectMode = (value: ModeSelect) => {
    updateSelection({ mode: value.mode, mode2: value.mode2 });
  };

  const selectLanguage = (language: Language) => {
    updateSelection({ language });
  };
  const selectFriendsOnly = (friendsOnly: boolean) => {
    updateSelection({ friendsOnly });
  };

  const typeItems = (): GroupItem<Selection["type"]>[] => [
    {
      id: "last7Days",
      text: tr("近 7 天榜", "last 7 days"),
      icon: "fa-calendar-week",
    },
    {
      id: "allTime",
      text: tr("历史总榜", "all-time"),
      icon: "fa-globe-americas",
    },
    ...(props.weeklyEnabled
      ? [
          {
            id: "weekly" as const,
            text: tr("每周经验榜", "weekly xp"),
            icon: "fa-calendar-day" as const,
          },
        ]
      : []),
    ...(props.dailyEnabled
      ? [
          {
            id: "daily" as const,
            text: tr("每日榜", "daily"),
            icon: "fa-sun" as const,
          },
        ]
      : []),
  ];

  return (
    <>
      <Group
        selected={props.selection().type}
        onSelect={selectType}
        items={typeItems()}
      />
      <Show when={isAuthenticated() && props.connectionsEnabled}>
        <Group
          selected={props.selection().friendsOnly}
          onSelect={selectFriendsOnly}
          items={[
            { id: false, text: tr("所有人", "everyone"), icon: "fa-users" },
            {
              id: true,
              text: tr("仅好友", "friends only"),
              icon: "fa-user-friends",
            },
          ]}
        />
      </Show>

      <Show when={props.selection().type !== "weekly"}>
        <Group
          selected={{
            mode: props.selection().mode,
            mode2: props.selection().mode2,
          }}
          onSelect={selectMode}
          items={getModeButtons(
            getValidLeaderboards(props.validModeRules)[props.selection().type],
            props.selection().language,
          )}
        />
      </Show>
      <Show when={props.selection().type !== "weekly"}>
        <Group
          selected={props.selection().language}
          onSelect={selectLanguage}
          items={getLanguageButtons(
            getValidLeaderboards(props.validModeRules)[
              props.selection().type as Exclude<Selection["type"], "weekly">
            ],
            props.selection().mode,
            props.selection().mode2,
          )}
        />
      </Show>
    </>
  );
}

function Group<T>(props: {
  items: GroupItem<T>[];
  selected: T | undefined;
  onSelect: (selected: T) => void;
}): JSXElement {
  const isEqual = (a: unknown, b: unknown): boolean =>
    typeof a === "object" ? JSON.stringify(a) === JSON.stringify(b) : a === b;

  return (
    <div class="mb-4 grid gap-4 rounded-xl bg-sub-alt p-4">
      <For each={props.items}>
        {(item) => (
          <Button
            onClick={() => props.onSelect(item.id)}
            fa={{ icon: item.icon }}
            text={item.text}
            class="justify-start px-[0.75em]"
            active={isEqual(item.id, props.selected)}
          />
        )}
      </For>
    </div>
  );
}

function normalizeSelection(
  draft: Selection,
  valid: ValidLeaderboards,
): Selection {
  if (draft.type === "weekly") {
    return {
      ...draft,
      mode: undefined,
      mode2: undefined,
      language: undefined,
      previous: false,
    };
  }

  let { mode, mode2, language } = draft;
  const validModes = valid[draft.type];

  if (validModes === undefined) throw new Error("no valid leaderboards");

  if (mode === null || validModes[mode] === undefined) {
    const firstMode = Object.keys(validModes).sort()[0] as Mode | undefined;
    if (!firstMode) {
      throw new Error(`No valid mode for type ${draft.type}`);
    }
    mode = firstMode;
  }

  const validMode2 = validModes[mode] as Record<string, Language[]>;

  if (mode2 === null || validMode2[mode2] === undefined) {
    const firstMode2 = Object.keys(validMode2).sort(
      (a, b) => parseInt(a) - parseInt(b),
    )[0];
    if (firstMode2 === undefined) {
      throw new Error(`No valid mode2 for ${draft.type}:${mode}`);
    }
    mode2 = firstMode2;
  }

  const supportedLanguages = validMode2[mode2];
  if (!supportedLanguages || supportedLanguages.length === 0) {
    throw new Error(`Invalid leaderboard config for ${mode}:${mode2}`);
  }

  if (!language || !supportedLanguages.includes(language)) {
    // the first listed: English but on the daily boards
    language = supportedLanguages[0] as Language;
  }

  return { ...draft, mode, mode2, language };
}

function getModeButtons(
  valid: LanguagesByModeByMode2,
  language?: Language,
): GroupItem<ModeSelect>[] {
  const modes = Object.entries(valid).flatMap(([mode, mode2List]) =>
    Object.entries(mode2List)
      .filter(
        ([_, languages]) =>
          language === undefined || languages.includes(language),
      )
      .flatMap(([mode2]) => ({
        id: { mode, mode2 },
        text:
          mode === "time"
            ? tr(`${mode2} 秒`, `time ${mode2}`)
            : tr(`${mode2} 词`, `words ${mode2}`),
        icon: mode === "time" ? "fa-clock" : "fa-align-left",
      })),
  );

  return modes as GroupItem<ModeSelect>[];
}

function getLanguageButtons(
  valid: LanguagesByModeByMode2,
  mode: Mode | undefined,
  mode2: string | undefined,
): GroupItem<Language>[] {
  if (mode === undefined || mode2 === undefined) return [];

  return (valid[mode]?.[mode2] ?? []).map((language) => ({
    id: language,
    text: leaderboardLanguageName(language),
    icon: "fa-globe",
  }));
}
function getValidLeaderboards(
  validModeRules: ValidModeRule[],
): ValidLeaderboards {
  //a rule can contain multiple values. create a flat list out of them
  const dailyRules = validModeRules.flatMap((rule) => {
    const languages = convertRuleOption(rule.language) as Language[];
    const mode2List = convertRuleOption(rule.mode2);

    return mode2List.map((mode2) => ({
      mode: rule.mode as Mode,
      mode2,
      languages,
    }));
  });

  // worker/api/leaderboards.ts: English, Chinese and pinyin
  const speedBoards: LanguagesByModeByMode2 = {
    time: {
      "15": ["english", "chinese_simplified", "pinyin"],
      "60": ["english", "chinese_simplified", "pinyin"],
    },
  };

  return {
    last7Days: speedBoards,
    allTime: speedBoards,
    weekly: {},
    daily: dailyRules.reduce<
      Partial<Record<Mode, Record<string /*mode2*/, Language[]>>>
    >((acc, { mode, mode2, languages }) => {
      let modes = acc[mode];
      if (modes === undefined) {
        modes = {};
        acc[mode] = modes;
      }

      let modes2 = modes[mode2];
      if (modes2 === undefined) {
        modes2 = [];
        modes[mode2] = modes2;
      }

      modes2.push(...languages);
      return acc;
    }, {}),
  };
}

function convertRuleOption(rule: string): string[] {
  return rule.startsWith("(") ? rule.slice(1, -1).split("|") : [rule];
}
