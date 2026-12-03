// Unused files, exports and dependencies, checked by knip (ADR-0017).
// Run with `pnpm check:unused`. Every exception below says why it is not a real finding.

/** @type {import('knip').KnipConfig} */
const config = {
  // Deliberately broken code for scripts/check-architecture.test.mjs, and the MSW worker that
  // `msw init` writes for `pnpm --filter @talktally/web dev:mock` (served as a static file).
  ignore: ['scripts/fixtures/**', 'apps/web/public-mock/mockServiceWorker.js'],
  // Installed with Homebrew (owner action before F-10), used by `config:dev` of the web app.
  ignoreBinaries: ['terraform'],
  ignoreIssues: {
    // shadcn/ui components are added by its CLI and keep their exports (such as buttonVariants)
    // for later use.
    'apps/web/src/components/ui/**': ['exports'],
  },
  workspaces: {
    'apps/mobile': {
      // knip's Expo plugin infers these from app.json, but neither is needed yet: over-the-air
      // updates are not used, and `userInterfaceStyle` needs expo-system-ui only on Android (M7).
      ignoreDependencies: ['expo-updates', 'expo-system-ui'],
    },
  },
};

export default config;
