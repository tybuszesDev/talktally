import {
  ApiError,
  currentSession,
  isClientOutdated,
  signOut,
  useMe,
  watchChanges,
  type Me,
  type Session,
} from '@talktally/client';
import {
  QueryClientProvider,
  queryOptions,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';

import { appVersion } from './app-version';
import { Button } from './components/button';
import { meFailedMessage, sessionCheckFailedMessage, sessionEndedMessage } from './messages';
import { HomeScreen } from './screens/home-screen';
import { SignInScreen } from './screens/sign-in-screen';
import { UpdateRequiredScreen } from './screens/update-required-screen';

// The capture app has a few screens chosen by state and no router (ADR-0033): loading, sign-in,
// a failed session check, update required, and home.

function Loading({ label }: { label: string }) {
  return (
    <p role="status" className="text-text-muted px-6 py-24 text-center text-sm">
      {label}
    </p>
  );
}

function Problem({
  message,
  action,
  onAction,
  testId,
}: {
  message: string;
  action: string;
  onAction: () => void;
  testId: string;
}) {
  return (
    <main className="mx-auto max-w-sm space-y-4 px-6 py-24">
      <p role="alert" className="text-danger text-sm" data-testid={testId}>
        {message}
      </p>
      <Button variant="outline" onClick={onAction} data-testid={`${testId}-action`}>
        {action}
      </Button>
    </main>
  );
}

/**
 * The home screen of a build that may be used. Only then does the app listen for change signals
 * (ADR-0018), which keep `me` current when the settings change on another device.
 */
function Home({ me, email, onSignOut }: { me: Me; email: string; onSignOut: () => void }) {
  const queryClient = useQueryClient();
  useEffect(() => watchChanges(queryClient, me.id), [queryClient, me.id]);
  return <HomeScreen email={email} settings={me.settings} onSignOut={onSignOut} />;
}

/**
 * The signed-in part: `me` tells whether this build may still be used. Until it answers, nothing
 * else shows, so an outdated app never reaches the API with other requests.
 */
function SignedIn({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const me = useMe();
  if (me.isPending) return <Loading label="Loading…" />;
  if (me.isError) {
    const sessionEnded = me.error instanceof ApiError && me.error.isUnauthorized;
    return sessionEnded ? (
      <Problem
        message={sessionEndedMessage}
        action="Sign in again"
        onAction={onSignOut}
        testId="me-error"
      />
    ) : (
      <Problem
        message={meFailedMessage}
        action="Try again"
        onAction={() => void me.refetch()}
        testId="me-error"
      />
    );
  }
  if (isClientOutdated(appVersion, me.data.minimumClientVersion)) {
    return <UpdateRequiredScreen version={appVersion} />;
  }
  return <Home me={me.data} email={session.email} onSignOut={onSignOut} />;
}

// The session, checked once at startup and again after each sign-in or sign-out. A failed check
// (for example offline) may leave a valid session, so it offers a retry instead of sign-in.
const sessionQueryKey = ['session'] as const;
const sessionQuery = queryOptions({
  queryKey: sessionQueryKey,
  queryFn: currentSession,
  staleTime: Infinity,
  retry: false,
});

/** Drops every cached query except the session, so nothing of one user shows for another. */
function clearUserData(queryClient: QueryClient) {
  queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== sessionQueryKey[0] });
}

function Screens() {
  const queryClient = useQueryClient();
  const session = useQuery(sessionQuery);

  async function handleSignedIn() {
    clearUserData(queryClient);
    await queryClient.refetchQueries({ queryKey: sessionQueryKey });
  }

  async function handleSignOut() {
    // Amplify revokes the refresh token and removes the tokens from this browser.
    await signOut();
    clearUserData(queryClient);
    queryClient.setQueryData(sessionQueryKey, null);
  }

  if (session.isPending || (session.isError && session.isFetching)) {
    return <Loading label="Loading…" />;
  }
  if (session.isError) {
    return (
      <Problem
        message={sessionCheckFailedMessage}
        action="Try again"
        onAction={() => void session.refetch()}
        testId="session-error"
      />
    );
  }
  if (!session.data) return <SignInScreen onSignedIn={handleSignedIn} />;
  return <SignedIn session={session.data} onSignOut={() => void handleSignOut()} />;
}

export function App({ queryClient }: { queryClient: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <Screens />
    </QueryClientProvider>
  );
}
