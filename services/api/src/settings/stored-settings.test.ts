import { describe, expect, it } from 'vitest';

import { StoredItemError } from '../errors';
import { storedSettingsItem } from '../testing/builders';
import { parseStoredSettings } from './stored-settings';

describe('parseStoredSettings', () => {
  it('reads a version 1 item with only some fields set', () => {
    const item = storedSettingsItem(undefined, {
      timeZone: 'Europe/London',
      dailyCapacity: { defaultMinutes: 300 },
    });

    expect(parseStoredSettings(item)).toEqual({
      timeZone: 'Europe/London',
      dailyCapacity: { defaultMinutes: 300 },
    });
  });

  it('reads a version 1 item with every field set', () => {
    const settings = {
      timeZone: 'Europe/London',
      dictationLanguage: 'en-GB',
      autoApplyThreshold: 0.9,
      dailyCapacity: {
        defaultMinutes: 300,
        weekdayOverrides: [{ weekday: 'SAT' as const, minutes: 60 }],
      },
      activeProjectId: 'project-1',
    };

    expect(parseStoredSettings(storedSettingsItem(undefined, settings))).toEqual(settings);
  });

  it('ignores the keys, the owner and attributes it does not know', () => {
    const item = { ...storedSettingsItem(), addedByNewerCode: true };

    expect(parseStoredSettings(item)).toEqual({});
  });

  it('rejects an item without schemaVersion', () => {
    const item = storedSettingsItem();
    delete item.schemaVersion;

    expect(() => parseStoredSettings(item)).toThrow(StoredItemError);
  });

  it('rejects a version it does not know, such as one written by newer code', () => {
    const item = { ...storedSettingsItem(), schemaVersion: 2 };

    expect(() => parseStoredSettings(item)).toThrow(StoredItemError);
  });

  it('names the attributes that do not match, but never their values', () => {
    const item = storedSettingsItem(undefined, {
      dailyCapacity: { weekdayOverrides: [{ weekday: 'SAT', minutes: 60 }] },
    });
    const broken = {
      ...item,
      timeZone: 12345,
      dailyCapacity: { weekdayOverrides: [{ weekday: 'HOLIDAY', minutes: 60 }] },
    };

    const error = catchError(() => parseStoredSettings(broken));

    expect(error).toBeInstanceOf(StoredItemError);
    expect((error as StoredItemError).issues).toEqual([
      { path: 'timeZone', code: 'invalid_type' },
      { path: 'dailyCapacity.weekdayOverrides.0.weekday', code: 'invalid_value' },
    ]);
    expect(JSON.stringify(error)).not.toMatch(/12345|HOLIDAY/);
    expect((error as Error).message).not.toMatch(/12345|HOLIDAY/);
  });
});

function catchError(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected an error');
}
