// Query.me: the signed-in user with their settings and the minimum client version.
import { queryOptions, useQuery } from '@tanstack/react-query';

import { request } from './api';
import { graphql } from './generated';
import type { MeQuery } from './generated/graphql';

export type Me = MeQuery['me'];

const meQuery = graphql(`
  query Me {
    me {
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
