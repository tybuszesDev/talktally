// watchChanges with a stand-in for the subscription stream, so each message, error and timer is
// under the test's control. The real WebSocket path (Amplify against the MSW real-time mock) is
// tested by the apps, which show a change made on another device.
import { QueryClient } from '@tanstack/react-query';
import { CONNECTION_STATE_CHANGE, ConnectionState } from 'aws-amplify/api';
import { Hub } from 'aws-amplify/utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ChangeSignal } from './changes';
import { watchChanges } from './changes';
import { meQueryKey } from './me';
import { mockMe } from './mocks';

const streams = vi.hoisted(
  () =>
    [] as {
      variables: unknown;
      observer: { next: (result: { data: unknown }) => void; error: (error: unknown) => void };
      unsubscribe: () => void;
    }[],
);

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  subscribe: (_document: unknown, variables: unknown) => ({
    subscribe: (observer: (typeof streams)[number]['observer']) => {
      const stream = { variables, observer, unsubscribe: vi.fn() };
      streams.push(stream);
      return { unsubscribe: stream.unsubscribe };
    },
  }),
}));

const owner = 'mock-owner';
const otherQueryKey = ['other'] as const;
let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
  streams.length = 0;
  vi.useRealTimers();
});

/** A query client with cached settings and one query that no signal concerns. */
function cachedQueries() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(meQueryKey, mockMe(owner));
  queryClient.setQueryData(otherQueryKey, 'unrelated');
  return queryClient;
}

const isStale = (queryClient: QueryClient, queryKey: readonly unknown[]) =>
  queryClient.getQueryState(queryKey)?.isInvalidated ?? false;

function signal(changes: Partial<ChangeSignal> = {}): { data: { onChange: ChangeSignal } } {
  return {
    data: {
      onChange: {
        ownerId: owner,
        projectId: null,
        entityType: 'SETTINGS',
        entityId: owner,
        changeKind: 'UPDATED',
        ...changes,
      },
    },
  };
}

function connectionState(state: ConnectionState) {
  Hub.dispatch('api', { event: CONNECTION_STATE_CHANGE, data: { connectionState: state } });
}

function current() {
  const stream = streams.at(-1);
  if (!stream) throw new Error('No subscription was started');
  return stream;
}

describe('watchChanges', () => {
  it("subscribes to the user's own signals", () => {
    stop = watchChanges(cachedQueries(), owner);

    expect(streams).toHaveLength(1);
    expect(current().variables).toEqual({ ownerId: owner });
  });

  it('marks the queries of the changed entity stale', () => {
    const queryClient = cachedQueries();
    stop = watchChanges(queryClient, owner);

    current().observer.next(signal());

    expect(isStale(queryClient, meQueryKey)).toBe(true);
    expect(isStale(queryClient, otherQueryKey)).toBe(false);
  });

  it('marks every query of the user stale for an entity type it does not know', () => {
    const queryClient = cachedQueries();
    stop = watchChanges(queryClient, owner);

    current().observer.next(signal({ entityType: 'PROJECT' as ChangeSignal['entityType'] }));

    expect(isStale(queryClient, meQueryKey)).toBe(true);
  });

  it('ignores a message without a signal', () => {
    const queryClient = cachedQueries();
    stop = watchChanges(queryClient, owner);

    current().observer.next({ data: { onChange: null } });

    expect(isStale(queryClient, meQueryKey)).toBe(false);
  });

  it('refetches everything when the connection comes back after an interruption', () => {
    const queryClient = cachedQueries();
    stop = watchChanges(queryClient, owner);

    // The first connection and a late keep-alive are no interruption.
    connectionState(ConnectionState.Connecting);
    connectionState(ConnectionState.Connected);
    connectionState(ConnectionState.ConnectedPendingKeepAlive);
    connectionState(ConnectionState.Connected);
    expect(isStale(queryClient, meQueryKey)).toBe(false);

    connectionState(ConnectionState.ConnectionDisrupted);
    expect(isStale(queryClient, meQueryKey)).toBe(false);
    connectionState(ConnectionState.Connecting);
    connectionState(ConnectionState.Connected);
    expect(isStale(queryClient, meQueryKey)).toBe(true);
  });

  it('starts a failed subscription again after 10 seconds and refetches everything', () => {
    vi.useFakeTimers();
    const queryClient = cachedQueries();
    stop = watchChanges(queryClient, owner);

    current().observer.error(new Error('Connection failed'));
    vi.advanceTimersByTime(9_999);
    expect(streams).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(streams).toHaveLength(2);
    expect(current().variables).toEqual({ ownerId: owner });
    expect(isStale(queryClient, meQueryKey)).toBe(true);
  });

  it('stops: unsubscribes and neither retries nor refetches afterwards', () => {
    vi.useFakeTimers();
    const queryClient = cachedQueries();
    const stopWatching = watchChanges(queryClient, owner);
    const stream = current();

    stopWatching();
    stream.observer.error(new Error('Connection closed'));
    vi.advanceTimersByTime(60_000);
    connectionState(ConnectionState.ConnectionDisrupted);
    connectionState(ConnectionState.Connected);

    expect(stream.unsubscribe).toHaveBeenCalledOnce();
    expect(streams).toHaveLength(1);
    expect(isStale(queryClient, meQueryKey)).toBe(false);
  });

  it('cancels a pending retry when it stops', () => {
    vi.useFakeTimers();
    const queryClient = cachedQueries();
    const stopWatching = watchChanges(queryClient, owner);

    current().observer.error(new Error('Connection failed'));
    stopWatching();
    vi.advanceTimersByTime(60_000);

    expect(streams).toHaveLength(1);
    expect(isStale(queryClient, meQueryKey)).toBe(false);
  });
});
