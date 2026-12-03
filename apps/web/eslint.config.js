import { web } from '@talktally/config/eslint';

export default [
  ...web({ tsconfigRootDir: import.meta.dirname }),
  {
    name: 'talktally/web/router-redirects',
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      // TanStack Router redirects by throwing redirect(), a Response rather than an Error:
      // https://tanstack.com/router/latest/docs/framework/react/guide/authenticated-routes
      '@typescript-eslint/only-throw-error': [
        'error',
        { allow: [{ from: 'package', package: '@tanstack/router-core', name: 'Redirect' }] },
      ],
    },
  },
];
