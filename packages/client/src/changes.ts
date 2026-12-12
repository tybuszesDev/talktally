// Live change signals (ADR-0018). The onChange subscription tells which of the user's entities
// changed, never the data itself; the affected queries are then refetched. A missed or repeated
// signal is harmless: every query is refetched after the connection comes back.
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { CONNECTION_STATE_CHANGE, ConnectionState } from 'aws-amplify/api';
import { Hub } from 'aws-amplify/utils';

import { subscribe } from './api';
import { graphql } from './generated';
import type { EntityType, OnChangeSubscription } from './generated/graphql';
import { meQueryKey } from './me';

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

/** Connection states after which signals may have been missed. */
const disruptedStates: readonly unknown[] = [
  ConnectionState.ConnectionDisrupted,
  ConnectionState.ConnectionDisruptedPendingNetwork,
];

function refetch(queryClient: QueryClient, queryKeys: readonly QueryKey[]): void {
  for (const queryKey of queryKeys) void queryClient.invalidateQueries({ queryKey });
}

/**
 * Keeps the cached queries of `ownerId` (the signed-in user's `sub`) up to date with changes made
 * elsewhere, until the returned function is called. A signal marks the queries of its entity
 * stale, which refetches the ones on screen; a type this build does not know yet marks them all.
 * After an interrupted connection comes back, or a failed subscription starts again, every query
 * is refetched.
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
        retry = timers.setTimeout(() => {
          refetch(queryClient, allQueries);
          start();
        }, resubscribeDelayMs);
      },
    });
  }

  let disrupted = false;
  const stopListening = Hub.listen('api', ({ payload }) => {
    if (payload.event !== CONNECTION_STATE_CHANGE) return;
    const state = (payload.data as { connectionState?: unknown } | undefined)?.connectionState;
    if (disruptedStates.includes(state)) {
      disrupted = true;
    } else if (state === ConnectionState.Connected && disrupted) {
      disrupted = false;
      refetch(queryClient, allQueries);
    }
  });

  start();
  return () => {
    stopped = true;
    timers.clearTimeout(retry);
    subscription?.unsubscribe();
    stopListening();
  };
}
