import { describe, expect, it } from 'vitest';

import {
  idSchema,
  isUnique,
  localDateAt,
  localDateSchema,
  nameSchema,
  textSchema,
  timestampSchema,
  userIdSchema,
} from './primitives';
import { ids, ownerId } from './test-support';

describe('idSchema', () => {
  it('accepts a ULID', () => {
    expect(idSchema.safeParse(ids.a).success).toBe(true);
  });

  it.each([ownerId, '', '01JD5Z8K3M4N5P6Q7R8S9T0V1', '01JD5Z8K3M4N5P6Q7R8S9T0V1I'])(
    'rejects %j',
    (value) => {
      expect(idSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('userIdSchema', () => {
  it('accepts a Cognito sub', () => {
    expect(userIdSchema.safeParse(ownerId).success).toBe(true);
  });

  it('rejects other strings', () => {
    expect(userIdSchema.safeParse(ids.a).success).toBe(false);
  });
});

describe('timestampSchema', () => {
  it.each(['2026-11-05T18:42:00Z', '2026-11-05T18:42:00.123Z'])('accepts UTC time %s', (value) => {
    expect(timestampSchema.safeParse(value).success).toBe(true);
  });

  it.each(['2026-11-05T18:42:00+01:00', '2026-11-05T18:42:00', '2026-11-05'])(
    'rejects %s',
    (value) => {
      expect(timestampSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('localDateAt', () => {
  it('gives the date in the time zone, which can differ from the UTC date', () => {
    expect(localDateAt('2026-12-29T22:30:00Z', 'Europe/Warsaw')).toBe('2026-12-29');
    expect(localDateAt('2026-12-29T23:30:00Z', 'Europe/Warsaw')).toBe('2026-12-30');
    expect(localDateAt('2026-12-30T03:00:00Z', 'America/New_York')).toBe('2026-12-29');
  });

  it('follows daylight saving time', () => {
    expect(localDateAt('2026-07-01T22:30:00Z', 'Europe/Warsaw')).toBe('2026-07-02');
  });

  it('returns a valid local date', () => {
    expect(localDateSchema.safeParse(localDateAt('2026-01-05T00:00:00Z', 'UTC')).success).toBe(
      true,
    );
  });

  it('throws for an unknown time zone', () => {
    expect(() => localDateAt('2026-12-29T12:00:00Z', 'Mars/Olympus')).toThrow(RangeError);
  });
});

describe('localDateSchema', () => {
  it.each(['2026-11-05', '2028-02-29'])('accepts %s', (value) => {
    expect(localDateSchema.safeParse(value).success).toBe(true);
  });

  it.each(['2026-02-29', '2026-02-30', '2026-13-01', '5.11.2026', '2026-11-05T00:00:00Z'])(
    'rejects %s',
    (value) => {
      expect(localDateSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('nameSchema', () => {
  it('trims the text', () => {
    expect(nameSchema.parse('  Tile adhesive  ')).toBe('Tile adhesive');
  });

  it.each(['', '   ', 'x'.repeat(201), 'Kitchen\nrenovation', 'Kitchen\r\nrenovation', 'A\u2028B'])(
    'rejects %j',
    (value) => {
      expect(nameSchema.safeParse(value).success).toBe(false);
    },
  );

  it('keeps spaces inside the name', () => {
    expect(nameSchema.parse('Kitchen  renovation')).toBe('Kitchen  renovation');
  });
});

describe('textSchema', () => {
  it('accepts empty text and rejects text above 10,000 characters', () => {
    expect(textSchema.parse(' ')).toBe('');
    expect(textSchema.safeParse('x'.repeat(10_001)).success).toBe(false);
  });
});

describe('isUnique', () => {
  it('tells whether a value appears twice', () => {
    expect(isUnique(['a', 'b'])).toBe(true);
    expect(isUnique(['a', 'b', 'a'])).toBe(false);
    expect(isUnique([])).toBe(true);
  });
});
