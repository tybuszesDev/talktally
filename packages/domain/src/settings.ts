// User settings (docs/DOMAIN.md, "User settings"). Every client and the backend read the same
// defaults from here, so a user who never changed a setting sees the same value everywhere.

export const weekdays = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

export type Weekday = (typeof weekdays)[number];

export interface WeekdayMinutes {
  readonly weekday: Weekday;
  readonly minutes: number;
}

/** Time available for planned work each day. */
export interface DailyCapacity {
  /** Minutes for a day without an override. */
  readonly defaultMinutes: number;
  /** Minutes for single weekdays; at most one entry per weekday. Empty in the MVP. */
  readonly weekdayOverrides: readonly WeekdayMinutes[];
}

export interface UserSettings {
  /** IANA time zone name, for example `Europe/Warsaw`. */
  readonly timeZone: string;
  /** BCP 47 language code of dictations, for example `pl-PL`. */
  readonly dictationLanguage: string;
  /** Proposed changes at or above this confidence (0 to 1) are applied without review. */
  readonly autoApplyThreshold: number;
  readonly dailyCapacity: DailyCapacity;
  /** The project preselected for a new dictation, if any. */
  readonly activeProjectId?: string;
}

/**
 * The settings a user has set. Any field may be missing (never set); `undefined` counts as
 * missing, so parsers whose optional fields allow `undefined` can pass their output directly.
 */
export interface SettingsOverrides {
  readonly timeZone?: string | undefined;
  readonly dictationLanguage?: string | undefined;
  readonly autoApplyThreshold?: number | undefined;
  readonly dailyCapacity?:
    | {
        readonly defaultMinutes?: number | undefined;
        readonly weekdayOverrides?: readonly WeekdayMinutes[] | undefined;
      }
    | undefined;
  readonly activeProjectId?: string | undefined;
}

export const defaultSettings: UserSettings = {
  timeZone: 'Europe/Warsaw',
  dictationLanguage: 'pl-PL',
  autoApplyThreshold: 0.85,
  dailyCapacity: { defaultMinutes: 240, weekdayOverrides: [] },
};

/** The user's settings, with the default for every field the user never set. */
export function settingsWithDefaults(overrides: SettingsOverrides): UserSettings {
  const settings: UserSettings = {
    timeZone: overrides.timeZone ?? defaultSettings.timeZone,
    dictationLanguage: overrides.dictationLanguage ?? defaultSettings.dictationLanguage,
    autoApplyThreshold: overrides.autoApplyThreshold ?? defaultSettings.autoApplyThreshold,
    dailyCapacity: {
      defaultMinutes:
        overrides.dailyCapacity?.defaultMinutes ?? defaultSettings.dailyCapacity.defaultMinutes,
      weekdayOverrides:
        overrides.dailyCapacity?.weekdayOverrides ?? defaultSettings.dailyCapacity.weekdayOverrides,
    },
  };
  return overrides.activeProjectId === undefined
    ? settings
    : { ...settings, activeProjectId: overrides.activeProjectId };
}
