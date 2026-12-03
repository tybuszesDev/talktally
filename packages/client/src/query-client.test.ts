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
