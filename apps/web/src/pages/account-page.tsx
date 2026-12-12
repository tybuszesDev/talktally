import { ApiError, signOut, useMe, watchChanges, type Me } from '@talktally/client';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouteContext } from '@tanstack/react-router';
import { useEffect } from 'react';

import { Button } from '#components/ui/button';

import { headline } from '../headline';
import { DictationSettings } from './dictation-settings';

const weekdayNames: Record<
  Me['settings']['dailyCapacity']['weekdayOverrides'][number]['weekday'],
  string
> = {
  MON: 'Mon',
  TUE: 'Tue',
  WED: 'Wed',
  THU: 'Thu',
  FRI: 'Fri',
  SAT: 'Sat',
  SUN: 'Sun',
};

function sessionEnded(error: Error): boolean {
  return error instanceof ApiError && error.isUnauthorized;
}

function Settings({ me }: { me: Me }) {
  const { settings } = me;
  const { defaultMinutes, weekdayOverrides } = settings.dailyCapacity;
  const rows: [string, string][] = [
    [
      'Apply changes without review from',
      `${String(Math.round(settings.autoApplyThreshold * 100))}% confidence`,
    ],
    [
      'Daily capacity',
      [
        `${String(defaultMinutes)} min`,
        ...weekdayOverrides.map(
          ({ weekday, minutes }) => `${weekdayNames[weekday]} ${String(minutes)} min`,
        ),
      ].join(', '),
    ],
    ['Minimum app version', me.minimumClientVersion],
  ];
  return (
    <dl className="divide-border border-border divide-y border-y" data-testid="account-settings">
      {rows.map(([term, value]) => (
        <div key={term} className="grid gap-1 py-3 sm:grid-cols-2">
          <dt className="text-text-muted text-sm">{term}</dt>
          <dd className="text-sm tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The signed-in user's email and settings, read with the `me` query. */
export function AccountPage() {
  const { session } = useRouteContext({ from: '/' });
  const me = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Changes made on another device reach this page as signals (ADR-0018), once `me` names the
  // user.
  const ownerId = me.data?.id;
  useEffect(
    () => (ownerId === undefined ? undefined : watchChanges(queryClient, ownerId)),
    [queryClient, ownerId],
  );

  async function handleSignOut() {
    await signOut();
    queryClient.clear();
    await navigate({ to: '/sign-in' });
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-6">
      <header className="border-border flex items-center justify-between border-b pb-4">
        <p className="font-semibold">{headline().title}</p>
        <Button
          variant="ghost"
          className="h-11"
          onClick={() => void handleSignOut()}
          data-testid="sign-out"
        >
          Sign out
        </Button>
      </header>
      <main className="space-y-6 pt-8">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Account</h1>
          <p className="text-text-muted text-sm" data-testid="account-email">
            {session.email}
          </p>
        </div>
        {me.isPending ? (
          <p role="status" className="text-text-muted text-sm">
            Loading your settings…
          </p>
        ) : me.isError ? (
          <div className="space-y-3" role="alert">
            <p className="text-danger text-sm" data-testid="account-error">
              {sessionEnded(me.error)
                ? 'Your session has ended. Sign in again.'
                : 'Your settings could not be loaded. Check your connection and try again.'}
            </p>
            <Button
              variant="outline"
              className="h-11"
              onClick={() => void (sessionEnded(me.error) ? handleSignOut() : me.refetch())}
              data-testid="account-retry"
            >
              {sessionEnded(me.error) ? 'Sign in again' : 'Try again'}
            </Button>
          </div>
        ) : (
          <>
            <DictationSettings settings={me.data.settings} />
            <Settings me={me.data} />
          </>
        )}
      </main>
    </div>
  );
}
