import { ApiError } from '@talktally/client';
import type { UseQueryResult } from '@tanstack/react-query';

import { Button } from '#components/ui/button';
import { useSignOut } from '#hooks/use-sign-out';

import { offlineMessage, sessionEndedMessage } from '../messages';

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
    const sessionEnded = query.error instanceof ApiError && query.error.isUnauthorized;
    return (
      <div className="space-y-3" role="alert">
        <p className="text-danger text-sm" data-testid={`${testId}-error`}>
          {sessionEnded ? sessionEndedMessage : `${failed} Check your connection and try again.`}
        </p>
        <Button
          variant="outline"
          className="h-11"
          onClick={() => void (sessionEnded ? signOut() : query.refetch())}
          data-testid={`${testId}-retry`}
        >
          {sessionEnded ? 'Sign in again' : 'Try again'}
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
