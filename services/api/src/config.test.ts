import { describe, expect, it } from 'vitest';

import { readConfig } from './config';

const env = {
  TABLE_NAME: 'talktally-dev-main',
  MINIMUM_CLIENT_VERSION_PARAMETER: '/talktally-dev/minimum-client-version',
  AUDIO_BUCKET: 'talktally-dev-audio-example',
  DEMO_QUOTAS: '{"maxAudioSecondsPerEntry":120,"dictationSecondsPerDay":300,"aiCallsPerDay":10}',
};

describe('readConfig', () => {
  it('reads the names and the demo quotas that Terraform sets', () => {
    expect(readConfig(env)).toEqual({
      tableName: 'talktally-dev-main',
      minimumClientVersionParameter: '/talktally-dev/minimum-client-version',
      audioBucket: 'talktally-dev-audio-example',
      demoQuotas: { maxAudioSecondsPerEntry: 120, dictationSecondsPerDay: 300, aiCallsPerDay: 10 },
    });
  });

  it.each([
    [{ ...env, TABLE_NAME: undefined }, 'TABLE_NAME'],
    [{ ...env, MINIMUM_CLIENT_VERSION_PARAMETER: '' }, 'MINIMUM_CLIENT_VERSION_PARAMETER'],
    [{ ...env, AUDIO_BUCKET: undefined }, 'AUDIO_BUCKET'],
    [{ ...env, DEMO_QUOTAS: '' }, 'DEMO_QUOTAS'],
  ])('fails when a variable is missing or empty', (variables, name) => {
    expect(() => readConfig(variables)).toThrow(`The environment variable ${name} is not set.`);
  });

  it('fails for demo quotas that are not JSON', () => {
    expect(() => readConfig({ ...env, DEMO_QUOTAS: '{maxAudio' })).toThrow(
      'The environment variable DEMO_QUOTAS is not JSON.',
    );
  });

  it.each([
    '{"maxAudioSecondsPerEntry":120,"dictationSecondsPerDay":300}',
    '{"maxAudioSecondsPerEntry":0,"dictationSecondsPerDay":300,"aiCallsPerDay":10}',
    '{"maxAudioSecondsPerEntry":"120","dictationSecondsPerDay":300,"aiCallsPerDay":10}',
    '[]',
  ])('fails for demo quotas that break quotasSchema: %s', (value) => {
    expect(() => readConfig({ ...env, DEMO_QUOTAS: value })).toThrow(
      'The environment variable DEMO_QUOTAS does not hold valid quotas.',
    );
  });
});
