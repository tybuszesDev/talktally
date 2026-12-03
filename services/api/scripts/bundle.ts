// Bundles the resolver Lambda into dist/index.mjs (ADR-0003, ADR-0035). Terraform zips that file
// and deploys it with the hash of the zip; the Terraform workflow runs this script before a plan.
// The bundle includes the AWS SDK, so the deployed SDK is the one the tests ran with, not the
// one the Lambda runtime happens to provide.
// Options: https://esbuild.github.io/api/
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.mjs',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  // Prefer the ES module build of each package, as the format of the bundle.
  mainFields: ['module', 'main'],
  // CommonJS code inside the bundle calls `require`, which ES modules lack. The banner Powertools
  // recommends for ESM bundles defines it:
  // https://docs.aws.amazon.com/powertools/typescript/latest/upgrade/
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  // Smaller code loads faster on a cold start. Identifiers keep their names, so stack traces in
  // the log stay readable without source maps.
  minifyWhitespace: true,
  minifySyntax: true,
  logLevel: 'info',
});
