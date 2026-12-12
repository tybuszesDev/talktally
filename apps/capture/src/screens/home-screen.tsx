import { languageName, type Me } from '@talktally/client';
import { productName } from '@talktally/domain';

import { Button } from '../components/button';

/**
 * The main screen of the capture app. Until recording arrives (F-38) it shows who is signed in
 * and the settings a dictation uses, which change live when they are edited on the web
 * (ADR-0018); the microphone then becomes its one primary action (DESIGN).
 */
export function HomeScreen({
  email,
  settings,
  onSignOut,
}: {
  email: string;
  settings: Me['settings'];
  onSignOut: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col px-6 py-6">
      <header className="border-border flex items-center justify-between border-b pb-4">
        <p className="font-semibold">{productName}</p>
        <Button variant="ghost" onClick={onSignOut} data-testid="sign-out">
          Sign out
        </Button>
      </header>
      <main className="flex flex-1 flex-col justify-center gap-2 py-12 text-center">
        <h1 className="text-text-muted text-sm">Signed in as</h1>
        <p className="font-medium break-all" data-testid="home-email">
          {email}
        </p>
        <dl className="space-y-3 pt-6 text-sm" data-testid="home-settings">
          <div>
            <dt className="text-text-muted">Time zone</dt>
            <dd data-testid="home-time-zone">{settings.timeZone}</dd>
          </div>
          <div>
            <dt className="text-text-muted">Dictation language</dt>
            <dd data-testid="home-dictation-language">
              {languageName(settings.dictationLanguage)}
            </dd>
          </div>
        </dl>
        <p className="text-text-muted pt-6 text-sm" data-testid="home-note">
          Recording arrives in the next version.
        </p>
      </main>
    </div>
  );
}
