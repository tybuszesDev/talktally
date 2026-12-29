import { describe, expect, it } from 'vitest';

import { audioFormatOf, maxUploadBytes } from './audio';

describe('audioFormatOf', () => {
  it.each([
    ['audio/amr', 'amr'],
    ['audio/flac', 'flac'],
    ['audio/x-flac', 'flac'],
    ['audio/x-m4a', 'm4a'],
    ['audio/mpeg', 'mp3'],
    ['audio/mp4', 'mp4'],
    ['audio/ogg', 'ogg'],
    ['audio/webm', 'webm'],
    ['audio/wav', 'wav'],
    ['audio/x-wav', 'wav'],
  ])('maps %s to the extension %s', (contentType, extension) => {
    expect(audioFormatOf(contentType)).toEqual({ contentType, extension });
  });

  it('ignores parameters, spaces and letter case', () => {
    expect(audioFormatOf(' Audio/WebM; codecs=opus')).toEqual({
      contentType: 'audio/webm',
      extension: 'webm',
    });
    expect(audioFormatOf('audio/ogg;codecs="opus"')).toEqual({
      contentType: 'audio/ogg',
      extension: 'ogg',
    });
  });

  it.each(['', 'audio/aac', 'video/mp4', 'text/plain', 'audio/webm-x', 'webm'])(
    'rejects %j, which Transcribe does not read as a batch file',
    (contentType) => {
      expect(audioFormatOf(contentType)).toBeUndefined();
    },
  );
});

describe('maxUploadBytes', () => {
  it('fits the maximum length as 48 kHz 16-bit stereo WAV with 1 MiB for headers', () => {
    expect(maxUploadBytes(600)).toBe(600 * 192_000 + 1_048_576);
    expect(maxUploadBytes(120)).toBe(120 * 192_000 + 1_048_576);
  });
});
