import { useMe, type Me } from '@talktally/client';
import { useRouteContext } from '@tanstack/react-router';

import { QueryFallback } from '#components/query-fallback';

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
  const { session } = useRouteContext({ from: '/signed-in' });
  const me = useMe();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Account</h1>
        <p className="text-text-muted text-sm" data-testid="account-email">
          {session.email}
        </p>
      </div>
      {me.isSuccess ? (
        <>
          <DictationSettings settings={me.data.settings} />
          <Settings me={me.data} />
        </>
      ) : (
        <QueryFallback
          query={me}
          loading="Loading your settings…"
          failed="Your settings could not be loaded."
          testId="account"
        />
      )}
    </div>
  );
}
