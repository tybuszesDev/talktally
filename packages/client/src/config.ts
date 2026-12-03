// Runtime configuration of the apps (ADR-0004, ADR-0010): the IDs and the endpoint come from the
// Terraform outputs of the environment (`web_app_config` and `capture_app_config` in
// infra/terraform/envs/dev).
import { Amplify } from 'aws-amplify';
import { z } from 'zod';

// The web and capture apps run under a Content Security Policy without 'unsafe-eval' (ADR-0037).
// Zod 4 otherwise compiles parsers with `new Function`, and even its probe for that shows up as a
// CSP violation (#137). The setting is global and takes effect before the first parse, because
// every app loads this module before it parses anything.
// https://github.com/colinhacks/zod/blob/v4.6.7/packages/docs/content/compile.mdx
z.config({ jitless: true });

export const clientConfigSchema = z.object({
  region: z.string().min(1),
  userPoolId: z.string().min(1),
  userPoolClientId: z.string().min(1),
  graphqlUrl: z.url({ protocol: /^https$/ }),
  // The app's Sentry project and the environment name (ADR-0015). Absent against the mocks, so
  // local development and tests report nothing.
  errorReporting: z
    .object({
      dsn: z.url({ protocol: /^https$/ }),
      environment: z.string().min(1),
    })
    .optional(),
});

export type ClientConfig = z.infer<typeof clientConfigSchema>;

/**
 * Configures Amplify Auth (SRP sign-in with the user pool) and the GraphQL API (user pool tokens
 * by default). Call once, before the first sign-in or request.
 */
export function configureClient(config: ClientConfig): void {
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: config.userPoolId,
        userPoolClientId: config.userPoolClientId,
        loginWith: { email: true },
      },
    },
    API: {
      GraphQL: {
        endpoint: config.graphqlUrl,
        region: config.region,
        defaultAuthMode: 'userPool',
      },
    },
  });
}
