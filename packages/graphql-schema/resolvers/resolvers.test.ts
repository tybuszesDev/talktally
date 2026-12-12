// The AppSync JavaScript resolvers of the change signals (ADR-0018). AppSync provides `util` at
// run time; the npm package only has types, so the tests replace it with the behaviour of the
// AppSync functions: both throw and end the request.
// https://docs.aws.amazon.com/appsync/latest/devguide/built-in-util-js.html
import type { Context } from '@aws-appsync/utils';
import { describe, expect, it, vi } from 'vitest';

import type { ChangeSignalInput } from '../src/generated/types';
import * as onChange from './on-change.js';
import * as publishChange from './publish-change.js';

class AppSyncError extends Error {
  constructor(
    message: string,
    readonly errorType: string,
  ) {
    super(message);
  }
}

vi.mock('@aws-appsync/utils', () => ({
  util: {
    unauthorized: () => {
      throw new AppSyncError('Not Authorized', 'Unauthorized');
    },
    error: (message: string, errorType: string) => {
      throw new AppSyncError(message, errorType);
    },
  },
}));

function context<TArgs>(args: TArgs, identity: Context['identity']): Context<TArgs> {
  return { args, arguments: args, identity } as Context<TArgs>;
}

const owner = '7c1f2b3a-0000-4000-8000-000000000001';
const otherUser = '7c1f2b3a-0000-4000-8000-000000000002';

/** A user pool caller, as AppSync passes it to the resolver. */
function cognitoCaller(sub: string): Context['identity'] {
  return {
    sub,
    username: sub,
    issuer: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_example',
    claims: { sub },
    sourceIp: ['192.0.2.1'],
    groups: null,
    defaultAuthStrategy: 'ALLOW',
  };
}

/** The EventBridge rule's role, which signs with IAM and has no `sub`. */
const iamCaller: Context['identity'] = {
  accountId: '123456789012',
  cognitoIdentityPoolId: '',
  cognitoIdentityId: '',
  sourceIp: ['192.0.2.1'],
  username: 'AROAEXAMPLE:events',
  userArn: 'arn:aws:sts::123456789012:assumed-role/talktally-dev-change-signals/events',
  cognitoIdentityAuthType: '',
  cognitoIdentityAuthProvider: '',
};

describe('Subscription.onChange', () => {
  it('lets a user subscribe to their own signals', () => {
    expect(onChange.request(context({ ownerId: owner }, cognitoCaller(owner)))).toEqual({
      payload: null,
    });
    expect(onChange.response()).toBeNull();
  });

  it("rejects a subscription to another user's signals", () => {
    expect(() => onChange.request(context({ ownerId: owner }, cognitoCaller(otherUser)))).toThrow(
      expect.objectContaining({ errorType: 'Unauthorized' }),
    );
  });

  it('rejects a caller without a sub', () => {
    for (const identity of [iamCaller, null, undefined]) {
      expect(() => onChange.request(context({ ownerId: owner }, identity))).toThrow(
        expect.objectContaining({ errorType: 'Unauthorized' }),
      );
    }
  });
});

describe('Mutation.publishChange', () => {
  const signal: ChangeSignalInput = {
    ownerId: owner,
    projectId: '01JEXAMPLEPROJECT000000000',
    entityType: 'SETTINGS',
    entityId: owner,
    changeKind: 'UPDATED',
  };

  it('publishes the signal as it is', () => {
    const { payload } = publishChange.request(context({ input: signal }, iamCaller));

    expect(payload).toEqual(signal);
    expect(publishChange.response({ ...context({}, iamCaller), result: payload })).toEqual(signal);
  });

  it('turns a missing project into null', () => {
    const withoutProject: ChangeSignalInput = {
      ownerId: signal.ownerId,
      entityType: signal.entityType,
      entityId: signal.entityId,
      changeKind: signal.changeKind,
    };
    for (const input of [
      { ...signal, projectId: '' },
      { ...signal, projectId: null },
      withoutProject,
    ]) {
      const { payload } = publishChange.request(context({ input }, iamCaller));

      expect(payload.projectId).toBeNull();
    }
  });

  it('rejects a signal without an owner or an entity', () => {
    for (const input of [
      { ...signal, ownerId: '' },
      { ...signal, entityId: '' },
    ]) {
      expect(() => publishChange.request(context({ input }, iamCaller))).toThrow(
        expect.objectContaining({ errorType: 'InvalidSignal' }),
      );
    }
  });
});
