import { ApiError } from '@talktally/client';
import type { UseQueryResult } from '@tanstack/react-query';

import { Button } from '#components/ui/button';
import { useSignOut } from '#hooks/use-sign-out';

import { offlineMessage, sessionEndedMessage } from '../messages';

const sessionEnded = (query: UseQueryResult) =>
  query.error instanceof ApiError && query.error.isUnauthorized;

/**
 * The data a page can show: what the query has, also after a failed background refetch, so a
 * form keeps what the user has entered. Once the session has ended, `undefined`, so the page shows
 * `QueryFallback` with its way to sign in again.
 */
export function usableData<TData>(query: UseQueryResult<TData>): TData | undefined {
  return sessionEnded(query) ? undefined : query.data;
}

/**
 * A notice above data that could not be refreshed: the page still shows what it has. `testId`
 * names the message and its button (`<testId>-refresh-error`, `<testId>-refresh-retry`).
 */
export function RefreshFailed({ query, testId }: { query: UseQueryResult; testId: string }) {
  if (!query.isError) return null;
  return (
    <div className="flex flex-wrap items-center gap-3" role="alert">
      <p className="text-danger text-sm" data-testid={`${testId}-refresh-error`}>
        This page could not be refreshed. Check your connection and try again.
      </p>
      <Button
        variant="outline"
        className="h-11"
        onClick={() => void query.refetch()}
        data-testid={`${testId}-refresh-retry`}
      >
        Try again
      </Button>
    </div>
  );
}

/**
 * What a page shows while its query has no data: that it is loading, that the browser is offline
 * (TanStack Query waits for the connection), or why it failed with a way to go on. `testId` names
 * the error message and its button (`<testId>-error`, `<testId>-retry`).
 */
export function QueryFallback({
  query,
  loading,
  failed,
  testId,
}: {
  query: UseQueryResult;
  loading: string;
  failed: string;
  testId: string;
}) {
  const signOut = useSignOut();
  if (query.isError) {
    const ended = sessionEnded(query);
    return (
      <div className="space-y-3" role="alert">
        <p className="text-danger text-sm" data-testid={`${testId}-error`}>
          {ended ? sessionEndedMessage : `${failed} Check your connection and try again.`}
        </p>
        <Button
          variant="outline"
          className="h-11"
          onClick={() => void (ended ? signOut() : query.refetch())}
          data-testid={`${testId}-retry`}
        >
          {ended ? 'Sign in again' : 'Try again'}
        </Button>
      </div>
    );
  }
  return (
    <p role="status" className="text-text-muted text-sm">
      {query.fetchStatus === 'paused' ? offlineMessage : loading}
    </p>
  );
}
