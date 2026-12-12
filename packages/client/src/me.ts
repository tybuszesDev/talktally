// Query.me: the signed-in user with their settings and the minimum client version, and
// Mutation.updateSettings, which returns the same fields.
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { request } from './api';
import { graphql } from './generated';
import type { MeQuery, UpdateSettingsInput } from './generated/graphql';

export type Me = MeQuery['me'];

/**
 * Settings changes: a value sets the field, `null` returns it to its default, and a field left
 * out stays as it is.
 */
export type SettingsChanges = UpdateSettingsInput;

graphql(`
  fragment MeFields on Me {
    id
    minimumClientVersion
    settings {
      timeZone
      dictationLanguage
      autoApplyThreshold
      dailyCapacity {
        defaultMinutes
        weekdayOverrides {
          weekday
          minutes
        }
      }
      activeProjectId
    }
  }
`);

const meQuery = graphql(`
  query Me {
    me {
      ...MeFields
    }
  }
`);

const updateSettingsMutation = graphql(`
  mutation UpdateSettings($input: UpdateSettingsInput!) {
    updateSettings(input: $input) {
      ...MeFields
    }
  }
`);

export async function fetchMe(): Promise<Me> {
  const { me } = await request(meQuery);
  return me;
}

export const meQueryKey = ['me'] as const;

export function meQueryOptions() {
  return queryOptions({ queryKey: meQueryKey, queryFn: fetchMe });
}

/** The signed-in user, cached by TanStack Query. */
export function useMe() {
  return useQuery(meQueryOptions());
}

export async function updateSettings(input: SettingsChanges): Promise<Me> {
  const { updateSettings: me } = await request(updateSettingsMutation, { input });
  return me;
}

/**
 * Saves settings changes; the cached `me` then holds the saved settings. Saves run one after
 * another in the order they were made, so the last change is stored and cached last.
 */
export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateSettings,
    scope: { id: 'settings' },
    onSuccess: async (me) => {
      // A `me` fetch started before the save could answer later with the old settings.
      await queryClient.cancelQueries({ queryKey: meQueryKey });
      queryClient.setQueryData(meQueryKey, me);
    },
  });
}
