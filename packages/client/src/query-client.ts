import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { ApiError } from './api';

export interface QueryClientOptions {
  /**
   * Called once for every query or mutation that finally fails with an unexpected API error
   * (`ApiError.isUnexpected`), after the retries. The apps report it to Sentry.
   */
  reportFailure?: (error: ApiError) => void;
}

/**
 * The TanStack Query cache of an app. A rejected token is not retried: the user has to sign in
 * again. Other failures are retried twice.
 */
export function createQueryClient({ reportFailure }: QueryClientOptions = {}): QueryClient {
  function onError(error: unknown): void {
    if (reportFailure && error instanceof ApiError && error.isUnexpected) reportFailure(error);
  }

  // https://tanstack.com/query/v5/docs/reference/QueryCache#global-callbacks
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.isUnauthorized) && failureCount < 2,
      },
    },
  });
}
