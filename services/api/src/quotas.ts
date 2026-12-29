// The quotas of a caller (ADR-0039): members of the Cognito group `demo` get the demo quotas from
// the configuration, everyone else the default quotas of packages/domain.
import { defaultQuotas, type Quotas } from '@talktally/domain';
import type { AppSyncIdentity } from 'aws-lambda';

/** The Cognito group of the demo account; Terraform creates it in each user pool. */
const demoGroup = 'demo';

export function quotasOf(identity: AppSyncIdentity, demoQuotas: Quotas): Quotas {
  // AppSync passes the `cognito:groups` claim of the token as `groups`.
  const groups = identity && 'groups' in identity ? identity.groups : null;
  return groups?.includes(demoGroup) === true ? demoQuotas : defaultQuotas;
}
