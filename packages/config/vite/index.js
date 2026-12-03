// Shared Vite settings of the web and capture apps. Plain JavaScript, like the Vitest preset, so
// Node can load it without a TypeScript step.
import { readFileSync } from 'node:fs';

import { sentryVitePlugin } from '@sentry/bundler-plugins/vite';

/** The product version that release-please keeps in the root package.json (ADR-0016). */
export const productVersion = /** @type {{ version: string }} */ (
  JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'))
).version;

/**
 * Uploads the source maps of a production build to the app's Sentry project (ADR-0015).
 *
 * With `SENTRY_AUTH_TOKEN` (builds on main, from the `dev` environment) the plugin turns on hidden
 * source maps, uploads them and leaves none in the output. Without it (pull requests, local
 * builds) it uploads nothing and turns no source maps on. In both cases it injects debug IDs, by
 * which Sentry matches an error to its source map.
 * https://docs.sentry.io/platforms/javascript/guides/react/sourcemaps/uploading/vite/
 * https://docs.sentry.io/platforms/javascript/sourcemaps/uploading/bundler-plugin-options/
 *
 * @param {string} project The Sentry project slug of the app.
 */
export function sentrySourceMaps(project) {
  return sentryVitePlugin({
    org: 'ukasz-tybuszewski',
    project,
    authToken: process.env.SENTRY_AUTH_TOKEN,
    // No build data of this repository goes to Sentry beyond the source maps.
    telemetry: false,
    release: {
      name: productVersion,
      // The apps pass the release to Sentry.init themselves (`__APP_VERSION__`).
      inject: false,
      // Sentry has no access to the repository, so it cannot list the commits of a release.
      setCommits: false,
    },
    // A failed upload must not stop the deploy; the warning shows on the workflow run.
    errorHandler: (error) => {
      console.warn(`::warning::Sentry source map upload failed: ${error.message}`);
    },
  });
}
