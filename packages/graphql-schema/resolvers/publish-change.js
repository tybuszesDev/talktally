// @ts-check
// Mutation.publishChange (ADR-0018). The EventBridge rules of the change stream call it with IAM
// for every committed change of an item that clients show. It returns the signal as it is, and
// AppSync sends the result to the onChange subscriptions of the same `ownerId`.
//
// AppSync runs this code itself (runtime APPSYNC_JS, data source NONE), and Terraform deploys
// the file as it is, so it is plain JavaScript; `@ts-check` types it from the JSDoc below.
// https://docs.aws.amazon.com/appsync/latest/devguide/resolver-reference-none-js.html
import { util } from '@aws-appsync/utils';

/**
 * @typedef {import('../src/generated/types').ChangeSignalInput} ChangeSignalInput
 * @typedef {import('../src/generated/types').ChangeSignal} ChangeSignal
 */

/**
 * The payload of the NONE data source is the signal. The rules copy an attribute the item does
 * not have, such as the project of the settings item, as an empty string; it becomes null.
 * @param {import('@aws-appsync/utils').Context<{ input: ChangeSignalInput }>} ctx
 * @returns {{ payload: ChangeSignal }}
 */
export function request(ctx) {
  const input = ctx.args.input;
  if (input.ownerId === '' || input.entityId === '') {
    util.error('A change signal needs an owner and an entity.', 'InvalidSignal');
  }
  return {
    payload: {
      ownerId: input.ownerId,
      projectId: input.projectId ? input.projectId : null,
      entityType: input.entityType,
      entityId: input.entityId,
      changeKind: input.changeKind,
    },
  };
}

/**
 * @param {import('@aws-appsync/utils').Context<unknown, Record<string, unknown>, undefined, undefined, ChangeSignal>} ctx
 * @returns {ChangeSignal}
 */
export function response(ctx) {
  return ctx.result;
}
