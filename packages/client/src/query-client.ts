import { QueryClient } from '@tanstack/react-query';

import { ApiError } from './api';

/**
 * The TanStack Query cache of an app. A rejected token is not retried: the user has to sign in
 * again. Other failures are retried twice.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.isUnauthorized) && failureCount < 2,
      },
    },
  });
}
