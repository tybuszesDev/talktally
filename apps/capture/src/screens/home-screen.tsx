import { productName } from '@talktally/domain';

import { Button } from '../components/button';

/**
 * The main screen of the capture app. Until recording arrives (F-38) it shows who is signed in;
 * the microphone then becomes its one primary action (DESIGN).
 */
export function HomeScreen({ email, onSignOut }: { email: string; onSignOut: () => void }) {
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
        <p className="text-text-muted pt-6 text-sm" data-testid="home-note">
          Recording arrives in the next version.
        </p>
      </main>
    </div>
  );
}
