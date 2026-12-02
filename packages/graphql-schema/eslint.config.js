import { node } from '@talktally/config/eslint';

export default [
  ...node({ tsconfigRootDir: import.meta.dirname }),
  // Written by GraphQL Code Generator; `pnpm lint` checks that it matches the schema instead.
  { name: 'talktally/generated', ignores: ['src/generated/'] },
];
