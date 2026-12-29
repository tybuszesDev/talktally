// Errors that reach the GraphQL client. With a direct Lambda resolver, AppSync turns a thrown
// error into a GraphQL error whose `errorType` is the error's `name` and whose `message` is its
// message (ADR-0005). Messages are fixed English text: never user content (ADR-0015).
import type { Quotas } from '@talktally/domain';

/** An error the client may see as it is. The name is the `errorType` that clients map to UI. */
export abstract class ClientError extends Error {}

/** The caller has no Cognito user identity. */
export class Unauthorized extends ClientError {
  override readonly name = 'Unauthorized';

  constructor() {
    super('The request has no signed-in user.');
  }
}

/** The input breaks a rule of the domain. The message names the field, never its value. */
export class ValidationFailed extends ClientError {
  override readonly name = 'ValidationFailed';

  constructor(readonly field: string) {
    super(`The value of ${field} is not valid.`);
  }
}

/** Every unexpected failure. The details stay in the log; the client only learns that it failed. */
export class InternalFailure extends Error {
  override readonly name = 'InternalFailure';

  constructor() {
    super('The request failed. Try again later.');
  }
}

/** A stored item that matches no schema version this code can read (ADR-0020). */
export class StoredItemError extends Error {
  override readonly name = 'StoredItemError';

  /**
   * @param itemType kind of item, for example `SETTINGS`
   * @param issues where the item differs from the schema: attribute paths and Zod issue codes,
   *   never the stored values
   */
  constructor(
    itemType: string,
    readonly issues: readonly { readonly path: string; readonly code: string }[],
  ) {
    super(`The ${itemType} item matches no known schema version.`);
  }
}

/** The caller has no item with this ID. Another user's item is reported the same way. */
export class NotFound extends ClientError {
  override readonly name = 'NotFound';

  constructor(readonly itemType: string) {
    super(`The ${itemType} does not exist.`);
  }
}

/** The data changed since it was read, for example in another tab. Reloading and retrying works. */
export class Conflict extends ClientError {
  override readonly name = 'Conflict';

  constructor() {
    super('The data changed in the meantime. Reload it and try again.');
  }
}

/** A limit of the caller's quotas is used up (DOMAIN, "Quotas"). The message names the quota. */
export class QuotaExceeded extends ClientError {
  override readonly name = 'QuotaExceeded';

  constructor(readonly quota: keyof Quotas) {
    super(`The quota ${quota} is used up.`);
  }
}
