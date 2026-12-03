import { Button } from '../components/button';

/**
 * Blocks an app older than `minimumClientVersion` (ADR-0020). CloudFront serves index.html
 * without caching, so a reload loads the current version.
 */
export function UpdateRequiredScreen({ version }: { version: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <div className="space-y-2" role="alert">
        <h1 className="text-xl font-semibold">Update required</h1>
        <p className="text-text-muted text-sm" data-testid="update-required-message">
          This version of TalkTally ({version}) is no longer supported. Reload the app to get the
          current version.
        </p>
      </div>
      <Button
        className="w-full"
        onClick={() => {
          window.location.reload();
        }}
        data-testid="update-reload"
      >
        Reload
      </Button>
    </main>
  );
}
