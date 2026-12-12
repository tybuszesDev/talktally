import { describe, expect, it } from 'vitest';

import {
  defaultSettings,
  dictationLanguages,
  isDictationLanguage,
  settingsWithDefaults,
  userSettingsSchema,
  weekdays,
} from './settings';
import { ids, issuePaths } from './test-support';

describe('defaultSettings', () => {
  it('match the defaults in DOMAIN', () => {
    expect(defaultSettings).toEqual({
      timeZone: 'Europe/Warsaw',
      dictationLanguage: 'pl-PL',
      autoApplyThreshold: 0.85,
      dailyCapacity: { defaultMinutes: 240, weekdayOverrides: [] },
    });
  });

  it('preselect no project', () => {
    expect(defaultSettings).not.toHaveProperty('activeProjectId');
  });

  it('set a daily capacity the slider can show (60 to 600 minutes in steps of 15)', () => {
    const minutes = defaultSettings.dailyCapacity.defaultMinutes;

    expect(minutes).toBeGreaterThanOrEqual(60);
    expect(minutes).toBeLessThanOrEqual(600);
    expect(minutes % 15).toBe(0);
  });
});

describe('dictationLanguages', () => {
  it('offer Polish first and English (US)', () => {
    expect(dictationLanguages).toEqual(['pl-PL', 'en-US']);
  });

  it('include the default language', () => {
    expect(isDictationLanguage(defaultSettings.dictationLanguage)).toBe(true);
  });

  it.each(['en-GB', 'pl', 'PL-pl', ''])('do not include %j', (code) => {
    expect(isDictationLanguage(code)).toBe(false);
  });
});

describe('weekdays', () => {
  it('list the seven days from Monday, as in the GraphQL enum Weekday', () => {
    expect(weekdays).toEqual(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
  });
});

describe('settingsWithDefaults', () => {
  it('returns the defaults when the user set nothing', () => {
    expect(settingsWithDefaults({})).toEqual(defaultSettings);
  });

  it('keeps every value the user set', () => {
    const settings = settingsWithDefaults({
      timeZone: 'Europe/London',
      dictationLanguage: 'en-GB',
      autoApplyThreshold: 0.9,
      dailyCapacity: { defaultMinutes: 300, weekdayOverrides: [{ weekday: 'SAT', minutes: 60 }] },
      activeProjectId: 'project-1',
    });

    expect(settings).toEqual({
      timeZone: 'Europe/London',
      dictationLanguage: 'en-GB',
      autoApplyThreshold: 0.9,
      dailyCapacity: { defaultMinutes: 300, weekdayOverrides: [{ weekday: 'SAT', minutes: 60 }] },
      activeProjectId: 'project-1',
    });
  });

  it('fills the missing fields of the daily capacity one by one', () => {
    const settings = settingsWithDefaults({ dailyCapacity: { defaultMinutes: 180 } });

    expect(settings.dailyCapacity).toEqual({ defaultMinutes: 180, weekdayOverrides: [] });
  });

  it('treats undefined as not set', () => {
    const settings = settingsWithDefaults({
      timeZone: undefined,
      autoApplyThreshold: undefined,
      dailyCapacity: undefined,
      activeProjectId: undefined,
    });

    expect(settings).toEqual(defaultSettings);
    expect(settings).not.toHaveProperty('activeProjectId');
  });

  it('keeps a threshold of 0, which is a value and not a missing one', () => {
    expect(settingsWithDefaults({ autoApplyThreshold: 0 }).autoApplyThreshold).toBe(0);
  });
});

describe('userSettingsSchema', () => {
  const settings = {
    timeZone: 'America/Argentina/Buenos_Aires',
    dictationLanguage: 'en-GB',
    autoApplyThreshold: 0.9,
    dailyCapacity: { defaultMinutes: 300, weekdayOverrides: [{ weekday: 'SAT', minutes: 0 }] },
    activeProjectId: ids.a,
  };

  it('accepts the defaults and complete settings', () => {
    expect(userSettingsSchema.parse(defaultSettings)).toEqual(defaultSettings);
    expect(userSettingsSchema.parse(settings)).toEqual(settings);
  });

  it.each([
    [{ ...settings, timeZone: 'Warsaw time' }, 'timeZone'],
    [{ ...settings, dictationLanguage: 'polish' }, 'dictationLanguage'],
    [{ ...settings, autoApplyThreshold: 1.5 }, 'autoApplyThreshold'],
    [
      { ...settings, dailyCapacity: { defaultMinutes: 45, weekdayOverrides: [] } },
      'dailyCapacity.defaultMinutes',
    ],
    [
      { ...settings, dailyCapacity: { defaultMinutes: 615, weekdayOverrides: [] } },
      'dailyCapacity.defaultMinutes',
    ],
    [
      { ...settings, dailyCapacity: { defaultMinutes: 250, weekdayOverrides: [] } },
      'dailyCapacity.defaultMinutes',
    ],
    [
      {
        ...settings,
        dailyCapacity: {
          defaultMinutes: 240,
          weekdayOverrides: [
            { weekday: 'SAT', minutes: 60 },
            { weekday: 'SAT', minutes: 90 },
          ],
        },
      },
      'dailyCapacity.weekdayOverrides',
    ],
    [
      {
        ...settings,
        dailyCapacity: {
          defaultMinutes: 240,
          weekdayOverrides: [{ weekday: 'SUNDAY', minutes: 0 }],
        },
      },
      'dailyCapacity.weekdayOverrides.0.weekday',
    ],
    [{ ...settings, activeProjectId: 'project-1' }, 'activeProjectId'],
    [{ ...settings, activeProjectId: undefined }, 'activeProjectId'],
  ])('rejects %j at %s', (value, path) => {
    expect(issuePaths(userSettingsSchema.safeParse(value))).toEqual([path]);
  });
});
