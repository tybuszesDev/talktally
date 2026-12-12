import { ApiError, useUpdateSettings, type Me } from '@talktally/client';
import { dictationLanguages } from '@talktally/domain';

import { SelectField } from '#components/select-field';

import { languageName } from '../language-name';
import { settingsSaveFailedMessage } from '../messages';

/**
 * The options plus the saved value when they lack it, so the select never shows another value
 * than the saved one: the browser may list a time zone under another name (for example an older
 * alias), and a language may have been removed from the list.
 */
function optionsWith(saved: string, options: readonly string[]): readonly string[] {
  return options.includes(saved) ? options : [saved, ...options];
}

function failureMessage(error: Error): string {
  if (error instanceof ApiError && error.isUnauthorized) return settingsSaveFailedMessage.session;
  if (error instanceof ApiError && error.errorType === 'ValidationFailed') {
    return settingsSaveFailedMessage.rejected;
  }
  return settingsSaveFailedMessage.other;
}

/**
 * The settings that dictations depend on. Each change is saved at once; while it is saved, the
 * select shows the new value.
 */
export function DictationSettings({ settings }: { settings: Me['settings'] }) {
  const update = useUpdateSettings();
  const pending = update.isPending ? update.variables : undefined;
  const timeZone = pending?.timeZone ?? settings.timeZone;
  const dictationLanguage = pending?.dictationLanguage ?? settings.dictationLanguage;

  return (
    <section aria-labelledby="dictation-heading" className="space-y-4">
      <h2 id="dictation-heading" className="font-semibold">
        Dictation
      </h2>
      <SelectField
        label="Time zone"
        hint="Decides which day a dictation belongs to."
        value={timeZone}
        onChange={(event) => {
          update.mutate({ timeZone: event.target.value });
        }}
        data-testid="settings-time-zone"
      >
        {optionsWith(settings.timeZone, Intl.supportedValuesOf('timeZone')).map((zone) => (
          <option key={zone} value={zone}>
            {zone.replaceAll('_', ' ')}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Dictation language"
        hint="The language you speak in your dictations."
        value={dictationLanguage}
        onChange={(event) => {
          update.mutate({ dictationLanguage: event.target.value });
        }}
        data-testid="settings-dictation-language"
      >
        {optionsWith(settings.dictationLanguage, dictationLanguages).map((code) => (
          <option key={code} value={code}>
            {languageName(code)}
          </option>
        ))}
      </SelectField>
      <p role="status" className="text-text-muted min-h-5 text-sm" data-testid="settings-status">
        {update.isPending ? 'Saving…' : update.isSuccess ? 'Saved' : ''}
      </p>
      {update.isError ? (
        <p role="alert" className="text-danger text-sm" data-testid="settings-error">
          {failureMessage(update.error)}
        </p>
      ) : null}
    </section>
  );
}
