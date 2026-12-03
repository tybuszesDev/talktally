// Runtime configuration of the apps (ADR-0004, ADR-0010): the IDs and the endpoint come from the
// Terraform outputs of the environment (`web_app_config` in infra/terraform/envs/dev).
import { Amplify } from 'aws-amplify';
import { z } from 'zod';

export const clientConfigSchema = z.object({
  region: z.string().min(1),
  userPoolId: z.string().min(1),
  userPoolClientId: z.string().min(1),
  graphqlUrl: z.url({ protocol: /^https$/ }),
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
