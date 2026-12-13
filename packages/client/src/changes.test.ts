// watchChanges with a stand-in for the subscription stream, so each message, error and timer is
// under the test's control. changes-realtime.test.ts runs it with the real Amplify client against
// the MSW real-time mock.
import { QueryClient } from '@tanstack/react-query';
import { Hub } from 'aws-amplify/utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ChangeSignal } from './changes';
import { watchChanges } from './changes';
import { meQueryKey } from './me';
import { mockMe } from './mocks';
import { projectsQueryKey } from './projects';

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

/** What Amplify dispatches when AppSync acknowledges a subscription. */
function acknowledged(variables: Record<string, unknown>) {
  Hub.dispatch('api', { event: 'Subscription ack', data: { id: 'subscription', variables } });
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

  it('marks the project list and every single project stale for a project signal', () => {
    const queryClient = cachedQueries();
    queryClient.setQueryData(projectsQueryKey, []);
    queryClient.setQueryData([...projectsQueryKey, 'project-1'], null);
    stop = watchChanges(queryClient, owner);

    current().observer.next(
      signal({ entityType: 'PROJECT', entityId: 'project-2', changeKind: 'CREATED' }),
    );

    expect(isStale(queryClient, projectsQueryKey)).toBe(true);
    expect(isStale(queryClient, [...projectsQueryKey, 'project-1'])).toBe(true);
    expect(isStale(queryClient, meQueryKey)).toBe(false);
  });

  it('marks every query of the user stale for an entity type it does not know', () => {
    const queryClient = cachedQueries();
    stop = watchChanges(queryClient, owner);

    current().observer.next(signal({ entityType: 'WORK_ITEM' as ChangeSignal['entityType'] }));

    expect(isStale(queryClient, meQueryKey)).toBe(true);
  });

  it('ignores a message without a signal', () => {
    const queryClient = cachedQueries();
    stop = watchChanges(queryClient, owner);

    current().observer.next({ data: { onChange: null } });

    expect(isStale(queryClient, meQueryKey)).toBe(false);
  });

  // A change saved before AppSync acknowledged the subscription sent no signal to this client.
  it('refetches everything each time AppSync acknowledges the subscription', () => {
    const queryClient = cachedQueries();
    stop = watchChanges(queryClient, owner);

    acknowledged({ ownerId: 'mock-someone-else' });
    expect(isStale(queryClient, meQueryKey)).toBe(false);

    acknowledged({ ownerId: owner });
    expect(isStale(queryClient, meQueryKey)).toBe(true);
  });

  it('starts a failed subscription again after 10 seconds', () => {
    vi.useFakeTimers();
    stop = watchChanges(cachedQueries(), owner);

    current().observer.error(new Error('Connection failed'));
    vi.advanceTimersByTime(9_999);
    expect(streams).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(streams).toHaveLength(2);
    expect(current().variables).toEqual({ ownerId: owner });
  });

  it('stops: unsubscribes and neither retries nor refetches afterwards', () => {
    vi.useFakeTimers();
    const queryClient = cachedQueries();
    const stopWatching = watchChanges(queryClient, owner);
    const stream = current();

    stopWatching();
    stream.observer.error(new Error('Connection closed'));
    vi.advanceTimersByTime(60_000);
    acknowledged({ ownerId: owner });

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
