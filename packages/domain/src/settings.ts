// User settings (docs/DOMAIN.md, "User settings"). Every client and the backend read the same
// defaults from here, so a user who never changed a setting sees the same value everywhere.

import { z } from 'zod';

import { idSchema, isUnique } from './primitives';

export const weekdays = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

export const weekdaySchema = z.enum(weekdays);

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

/**
 * Dictation languages a user can choose, as BCP 47 codes that Amazon Transcribe accepts. Polish
 * first: the extraction prompts are written for it. A language is added here only when the voice
 * pipeline has been tried with it.
 */
export const dictationLanguages = ['pl-PL', 'en-US'] as const;

export type DictationLanguage = (typeof dictationLanguages)[number];

export function isDictationLanguage(code: string): code is DictationLanguage {
  return (dictationLanguages as readonly string[]).includes(code);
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

/** Minutes of planned work for a day: a slider from 0 to 600 in steps of 15. */
const minutesSchema = z.int().min(0).max(600).multipleOf(15);

/**
 * The complete settings of a user, as `settingsWithDefaults` returns them. The time zone and the
 * language are checked by shape only: the API checks them against the values Transcribe and the
 * clients support.
 */
export const userSettingsSchema = z.object({
  timeZone: z.string().regex(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/, 'Expected an IANA time zone'),
  dictationLanguage: z.string().regex(/^[a-z]{2,3}-[A-Z]{2}$/, 'Expected a code such as pl-PL'),
  autoApplyThreshold: z.number().min(0).max(1),
  dailyCapacity: z.object({
    /** The slider starts at 60 minutes; only a weekday override can be a day off (0). */
    defaultMinutes: minutesSchema.min(60),
    weekdayOverrides: z
      .array(z.object({ weekday: weekdaySchema, minutes: minutesSchema }))
      .refine(
        (overrides) => isUnique(overrides.map(({ weekday }) => weekday)),
        'At most one override per weekday',
      ),
  }),
  activeProjectId: idSchema.exactOptional(),
}) satisfies z.ZodType<UserSettings>;
