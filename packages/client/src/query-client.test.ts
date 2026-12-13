import { MutationObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { ApiError } from './api';
import { createQueryClient } from './query-client';

describe('createQueryClient', () => {
  const retry = createQueryClient().getDefaultOptions().queries?.retry;
  if (typeof retry !== 'function') throw new Error('retry must be a function');

  it('does not retry a rejected token', () => {
    expect(retry(0, new ApiError('UnauthorizedException'))).toBe(false);
  });

  it('retries other failures twice', () => {
    const error = new ApiError('NetworkError');
    expect([0, 1, 2].map((count) => retry(count, error))).toEqual([true, true, false]);
  });
});

describe('reportFailure', () => {
  function setup() {
    const reported: ApiError[] = [];
    const client = createQueryClient({ reportFailure: (error) => reported.push(error) });
    async function failQuery(error: Error) {
      await client
        .query({ queryKey: ['test'], queryFn: () => Promise.reject(error), retry: false })
        .catch(() => undefined);
    }
    async function failMutation(error: Error) {
      await new MutationObserver(client, { mutationFn: () => Promise.reject(error) })
        .mutate()
        .catch(() => undefined);
    }
    return { reported, failQuery, failMutation };
  }

  it('receives an unexpected API error of a query once', async () => {
    const { reported, failQuery } = setup();
    const error = new ApiError('InternalFailure', { correlationId: 'id-1' });

    await failQuery(error);

    expect(reported).toEqual([error]);
  });

  it('receives an unexpected API error of a mutation', async () => {
    const { reported, failMutation } = setup();
    const error = new ApiError('Lambda:Unhandled');

    await failMutation(error);

    expect(reported).toEqual([error]);
  });

  it.each(['UnauthorizedException', 'NoValidAuthTokens', 'NetworkError', 'ValidationFailed'])(
    'ignores %s, which is part of normal use',
    async (errorType) => {
      const { reported, failQuery, failMutation } = setup();

      await failQuery(new ApiError(errorType));
      await failMutation(new ApiError(errorType));

      expect(reported).toEqual([]);
    },
  );

  it('ignores errors that do not come from the API', async () => {
    const { reported, failQuery } = setup();

    await failQuery(new Error('render failed'));

    expect(reported).toEqual([]);
  });
});
