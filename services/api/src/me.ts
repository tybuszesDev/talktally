// Query.me: the signed-in user with their settings and the minimum client version.
import type { UserSettings } from '@talktally/domain';
import type { Me, Settings } from '@talktally/graphql-schema';
import type { AppSyncIdentity } from 'aws-lambda';

import type { ClientVersionSource } from './client-version';
import { Unauthorized } from './errors';
import type { SettingsRepository } from './settings/settings-repository';

/**
 * The Cognito `sub` of the caller, the owner ID of all their data. `me` allows only Cognito
 * user pools (schema.graphql), so another identity means a misconfigured API.
 */
export function callerId(identity: AppSyncIdentity): string {
  if (identity && 'sub' in identity && typeof identity.sub === 'string' && identity.sub !== '') {
    return identity.sub;
  }
  throw new Unauthorized();
}

/** The `Me` object that `me` and `updateSettings` return. */
export function toMe(userId: string, settings: UserSettings, minimumClientVersion: string): Me {
  return { id: userId, minimumClientVersion, settings: toGraphQLSettings(settings) };
}

function toGraphQLSettings(settings: UserSettings): Settings {
  return {
    timeZone: settings.timeZone,
    dictationLanguage: settings.dictationLanguage,
    autoApplyThreshold: settings.autoApplyThreshold,
    dailyCapacity: {
      defaultMinutes: settings.dailyCapacity.defaultMinutes,
      weekdayOverrides: settings.dailyCapacity.weekdayOverrides.map(({ weekday, minutes }) => ({
        weekday,
        minutes,
      })),
    },
    activeProjectId: settings.activeProjectId ?? null,
  };
}

export function createMeResolver({
  settings,
  clientVersion,
}: {
  settings: SettingsRepository;
  clientVersion: ClientVersionSource;
}): (identity: AppSyncIdentity) => Promise<Me> {
  return async (identity) => {
    const userId = callerId(identity);
    const [userSettings, minimumClientVersion] = await Promise.all([
      settings.get(userId),
      clientVersion.minimumClientVersion(),
    ]);
    return toMe(userId, userSettings, minimumClientVersion);
  };
}
