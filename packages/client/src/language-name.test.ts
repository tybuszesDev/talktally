import { describe, expect, it } from 'vitest';

import { languageName } from './language-name';

describe('languageName', () => {
  it('names the dictation languages in English', () => {
    expect(languageName('pl-PL')).toBe('Polish (Poland)');
    expect(languageName('en-US')).toBe('English (United States)');
  });
});
