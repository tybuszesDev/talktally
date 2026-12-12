// @ts-check
// Subscription.onChange (ADR-0018). AppSync runs this when a client subscribes: a user may only
// subscribe to their own signals. AppSync then sends each publishChange result to the
// subscriptions whose `ownerId` argument equals the signal's `ownerId`.
//
// AppSync runs this code itself (runtime APPSYNC_JS, data source NONE), and Terraform deploys
// the file as it is, so it is plain JavaScript; `@ts-check` types it from the JSDoc below.
// https://docs.aws.amazon.com/appsync/latest/devguide/security-authorization-use-cases.html
import { util } from '@aws-appsync/utils';

/**
 * Rejects the subscription unless `ownerId` is the caller's Cognito `sub`. Only user pool callers
 * reach this field, but a caller without a `sub` is rejected as well.
 * @param {import('@aws-appsync/utils').Context<{ ownerId: string }>} ctx
 * @returns {{ payload: null }}
 */
export function request(ctx) {
  const identity = /** @type {{ sub?: unknown } | null | undefined} */ (ctx.identity);
  if (!identity || identity.sub !== ctx.args.ownerId) {
    util.unauthorized();
  }
  return { payload: null };
}

/** The subscription itself has no result; the signals arrive through publishChange. */
export function response() {
  return null;
}
