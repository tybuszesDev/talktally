import { mockClientConfig } from '@talktally/client/mocks';
import { describe, expect, it, vi } from 'vitest';

import { loadConfig } from './config';

function respondWith(response: Response) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

describe('loadConfig', () => {
  it('reads config.json next to the app, without the HTTP cache', async () => {
    const fetch = respondWith(Response.json(mockClientConfig));
    expect(await loadConfig()).toEqual(mockClientConfig);
    expect(fetch).toHaveBeenCalledWith('/config.json', { cache: 'no-store' });
  });

  it('fails when config.json is missing or incomplete', async () => {
    respondWith(new Response('Not found', { status: 404 }));
    await expect(loadConfig()).rejects.toThrow('HTTP 404');
    respondWith(Response.json({ ...mockClientConfig, graphqlUrl: undefined }));
    await expect(loadConfig()).rejects.toThrow();
  });
});
