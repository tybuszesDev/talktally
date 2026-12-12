/**
 * For example "Polish (Poland)" for `pl-PL` and "English (United States)" for `en-US`; the code
 * itself when the name is unknown.
 */
export function languageName(code: string): string {
  return (
    new Intl.DisplayNames(['en'], { type: 'language', languageDisplay: 'standard' }).of(code) ??
    code
  );
}
