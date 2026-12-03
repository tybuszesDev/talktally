// The web and capture apps run under a Content Security Policy without 'unsafe-eval' (ADR-0037).
// A browser reports every blocked eval as a violation, even one the caller catches (#137).
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mockClientConfig } from './mocks';

describe('validation under a strict Content Security Policy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses the configuration without generating code', async () => {
    const generateCode = vi.spyOn(globalThis, 'Function');
    const { clientConfigSchema } = await import('./index');

    clientConfigSchema.parse(mockClientConfig);

    expect(generateCode).not.toHaveBeenCalled();
  });
});
