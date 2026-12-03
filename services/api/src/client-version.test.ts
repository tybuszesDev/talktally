import { describe, expect, it, vi } from 'vitest';

import { createParameterStoreClientVersion, type ParameterReader } from './client-version';

const parameterName = '/talktally-test/minimum-client-version';

function readerReturning(value: string | undefined) {
  const get = vi.fn<ParameterReader['get']>(() => Promise.resolve(value));
  return { parameters: { get } satisfies ParameterReader, get };
}

describe('createParameterStoreClientVersion', () => {
  it('returns the version stored in the parameter', async () => {
    const source = createParameterStoreClientVersion({
      parameters: readerReturning('1.4.0').parameters,
      parameterName,
    });

    await expect(source.minimumClientVersion()).resolves.toBe('1.4.0');
  });

  it('caches the parameter for 5 minutes by default', async () => {
    const { parameters, get } = readerReturning('1.4.0');
    const source = createParameterStoreClientVersion({ parameters, parameterName });

    await source.minimumClientVersion();

    expect(get).toHaveBeenCalledWith(parameterName, { maxAge: 300 });
  });

  it('fails when the parameter is missing', async () => {
    const source = createParameterStoreClientVersion({
      parameters: readerReturning(undefined).parameters,
      parameterName,
    });

    await expect(source.minimumClientVersion()).rejects.toThrow(/missing or not a version/);
  });

  it.each(['', 'latest', '1.4', 'v1.4.0', '1.4.0-beta'])(
    'fails when the parameter holds %j instead of a version',
    async (value) => {
      const source = createParameterStoreClientVersion({
        parameters: readerReturning(value).parameters,
        parameterName,
      });

      await expect(source.minimumClientVersion()).rejects.toThrow(/missing or not a version/);
    },
  );
});
