// Live change signals (ADR-0018). The onChange subscription tells which of the user's entities
// changed, never the data itself; the affected queries are then refetched. A missed or repeated
// signal is harmless: every query is refetched whenever the subscription (re)starts.
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { Hub } from 'aws-amplify/utils';

import { subscribe } from './api';
import { graphql } from './generated';
import type { EntityType, OnChangeSubscription } from './generated/graphql';
import { meQueryKey } from './me';
import { projectsQueryKey } from './projects';

export type ChangeSignal = NonNullable<OnChangeSubscription['onChange']>;

const onChangeSubscription = graphql(`
  subscription OnChange($ownerId: ID!) {
    onChange(ownerId: $ownerId) {
      ownerId
      projectId
      entityType
      entityId
      changeKind
    }
  }
`);

/** The queries that show each type of entity. Each feature adds the types it stores. */
const queriesOf: Record<EntityType, readonly QueryKey[]> = {
  SETTINGS: [meQueryKey],
  // The list and every single project: a change of one project can change the others' shares.
  PROJECT: [projectsQueryKey],
  // The API stores these since F-32; their queries come with the screens that show them.
  RESOURCE: [],
  METRIC: [],
  ROUTINE: [],
  // Stored since F-40; the entry queries come with the pipeline and the capture screens.
  ENTRY: [],
};

/** Every query of the user's data. */
const allQueries = Object.values(queriesOf).flat();

/** Wait before a failed subscription is started again. */
const resubscribeDelayMs = 10_000;

/**
 * The timer functions of the platform. Browsers, React Native and Node.js all have them, but
 * they are not part of the ECMAScript library this package compiles against (ADR-0010).
 */
const timers = globalThis as unknown as {
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(timer: unknown): void;
};

/**
 * The Hub event of Amplify when AppSync has acknowledged a subscription: `SUBSCRIPTION_ACK` of
 * `CONTROL_MSG` in @aws-amplify/api-graphql, which aws-amplify/api does not export. It follows
 * every start: the first, a restart after a failure, and Amplify's own restart after a reconnect.
 * changes-realtime.test.ts checks it against the real client.
 */
const subscriptionAck = 'Subscription ack';

function refetch(queryClient: QueryClient, queryKeys: readonly QueryKey[]): void {
  for (const queryKey of queryKeys) void queryClient.invalidateQueries({ queryKey });
}

/**
 * Keeps the cached queries of `ownerId` (the signed-in user's `sub`) up to date with changes made
 * elsewhere, until the returned function is called. A signal marks the queries of its entity
 * stale, which refetches the ones on screen; a type this build does not know yet marks them all.
 * Each time AppSync acknowledges the subscription, every query is refetched: a change saved
 * before then, such as between the first fetch and the first subscription or while the
 * connection was down, sent no signal to this client.
 */
export function watchChanges(queryClient: QueryClient, ownerId: string): () => void {
  let stopped = false;
  let subscription: { unsubscribe(): void } | undefined;
  let retry: unknown;

  function start(): void {
    subscription = subscribe(onChangeSubscription, { ownerId }).subscribe({
      next: ({ data }) => {
        const signal = data.onChange;
        if (!signal) return;
        const known: Partial<Record<string, readonly QueryKey[]>> = queriesOf;
        refetch(queryClient, known[signal.entityType] ?? allQueries);
      },
      error: () => {
        if (stopped) return;
        retry = timers.setTimeout(start, resubscribeDelayMs);
      },
    });
  }

  const stopListening = Hub.listen('api', ({ payload }) => {
    if (payload.event !== subscriptionAck) return;
    const variables = (payload.data as { variables?: { ownerId?: unknown } } | undefined)
      ?.variables;
    if (variables?.ownerId === ownerId) refetch(queryClient, allQueries);
  });

  start();
  return () => {
    stopped = true;
    timers.clearTimeout(retry);
    subscription?.unsubscribe();
    stopListening();
  };
}
