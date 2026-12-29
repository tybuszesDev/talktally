// Recordings that the voice pipeline accepts (ADR-0031, ADR-0039): every batch format of Amazon
// Transcribe, with the content types that browsers, phones and other apps give such files. The
// extension names the format in the upload key, and the pipeline passes it to Transcribe as the
// `MediaFormat`.

/** The content types of each accepted format, by the extension of its upload key. */
export const audioFormats = {
  amr: ['audio/amr'],
  flac: ['audio/flac', 'audio/x-flac'],
  m4a: ['audio/x-m4a', 'audio/m4a'],
  mp3: ['audio/mpeg', 'audio/mp3'],
  mp4: ['audio/mp4'],
  ogg: ['audio/ogg'],
  webm: ['audio/webm'],
  wav: ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'],
} as const satisfies Record<string, readonly string[]>;

export type AudioExtension = keyof typeof audioFormats;

export interface AudioFormat {
  /** The content type without parameters, in lower case, for example `audio/webm`. */
  readonly contentType: string;
  readonly extension: AudioExtension;
}

const formatsByContentType = new Map<string, AudioExtension>(
  Object.entries(audioFormats).flatMap(([extension, contentTypes]) =>
    contentTypes.map((contentType) => [contentType, extension as AudioExtension] as const),
  ),
);

/**
 * The format of a recording with this content type, or `undefined` if the pipeline does not
 * accept it. Parameters and letter case are ignored: `audio/webm;codecs=opus`, which
 * `MediaRecorder` reports in Chrome, is `audio/webm`.
 */
export function audioFormatOf(contentType: string): AudioFormat | undefined {
  const base = (contentType.split(';', 1)[0] ?? '').trim().toLowerCase();
  const extension = formatsByContentType.get(base);
  return extension === undefined ? undefined : { contentType: base, extension };
}

/**
 * Bytes per second of the largest recording that Transcribe recommends: lossless 16-bit PCM at
 * 48 kHz, its highest sample rate, in two channels.
 * https://docs.aws.amazon.com/transcribe/latest/dg/how-input.html
 */
const largestBytesPerSecond = 48_000 * 2 * 2;

/** Room for the headers and metadata of a file. */
const headerBytes = 1024 * 1024;

/**
 * The largest upload a user may send: their maximum length per entry in the largest format,
 * about 116 MB for 10 minutes. It bounds storage, not length: compressed audio fits hours into
 * the same size, so the pipeline also checks the duration (ADR-0031).
 */
export function maxUploadBytes(maxAudioSecondsPerEntry: number): number {
  return maxAudioSecondsPerEntry * largestBytesPerSecond + headerBytes;
}
