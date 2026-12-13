import type { ErrorEvent } from '@sentry/core';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import { clientConfigSchema } from './config';
import {
  apiFailureContext,
  createTestError,
  errorReportingOptions,
  isTestErrorRequested,
  scrubBreadcrumb,
  scrubEvent,
  type ErrorReportingConfig,
} from './error-reporting';
import { mockClientConfig } from './mocks';

const dev: ErrorReportingConfig = {
  dsn: 'https://public@o1.ingest.de.sentry.io/2',
  environment: 'dev',
};

describe('errorReportingOptions', () => {
  it('reports to the project of the config, with its environment and the release', () => {
    const options = errorReportingOptions(dev, '0.10.0');

    expect(options).toMatchObject({
      dsn: dev.dsn,
      environment: 'dev',
      release: '0.10.0',
    });
  });

  it('collects no user data, cookies, bodies, query strings or GraphQL documents', () => {
    expect(errorReportingOptions(dev, '0.10.0').dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: { allow: ['User-Agent'] },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
    });
  });

  it('scrubs breadcrumbs and events before they are sent', () => {
    const options = errorReportingOptions(dev, '0.10.0');

    expect(options.beforeBreadcrumb).toBe(scrubBreadcrumb);
    expect(options.beforeSend).toBe(scrubEvent);
  });
});

describe('scrubBreadcrumb', () => {
  it('drops console messages', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'Startup failed' })).toBeNull();
  });

  it('removes the query from request addresses', () => {
    expect(
      scrubBreadcrumb({
        category: 'fetch',
        data: { method: 'GET', url: 'https://bucket.s3.amazonaws.com/a.m4a?X-Amz-Signature=s#t' },
      }),
    ).toEqual({
      category: 'fetch',
      data: { method: 'GET', url: 'https://bucket.s3.amazonaws.com/a.m4a' },
    });
  });

  it('removes the query from navigations', () => {
    expect(
      scrubBreadcrumb({ category: 'navigation', data: { from: '/?code=1', to: '/projects?q=x' } }),
    ).toEqual({ category: 'navigation', data: { from: '/', to: '/projects' } });
  });

  it('keeps other breadcrumbs as they are', () => {
    const click = { category: 'ui.click', message: 'button[data-testid="sign-in-submit"]' };

    expect(scrubBreadcrumb(click)).toBe(click);
  });
});

describe('scrubEvent', () => {
  it('removes the user and the page query, cookies and body, and keeps the headers', () => {
    const event: ErrorEvent = {
      type: undefined,
      message: 'Failed',
      user: { id: 'sub', ip_address: '{{auto}}' },
      request: {
        url: 'https://dev.talktally.tybu.me/?sentry-test-error',
        query_string: 'sentry-test-error',
        cookies: { session: 'x' },
        data: { text: 'dictation' },
        headers: { 'User-Agent': 'Safari' },
      },
    };

    expect(scrubEvent(event)).toEqual({
      type: undefined,
      message: 'Failed',
      request: { url: 'https://dev.talktally.tybu.me/', headers: { 'User-Agent': 'Safari' } },
    });
  });

  it('leaves events without a request unchanged apart from the user', () => {
    expect(scrubEvent({ type: undefined, message: 'Failed' })).toEqual({
      type: undefined,
      message: 'Failed',
    });
  });
});

describe('isTestErrorRequested', () => {
  it.each(['?sentry-test-error', '?a=1&sentry-test-error', '?sentry-test-error=1'])(
    'is true for %s outside prod',
    (query) => {
      expect(isTestErrorRequested(dev, query)).toBe(true);
    },
  );

  it.each(['', '?other=1', '?sentry-test-error-x', '?x=sentry-test-error'])(
    'is false for "%s"',
    (query) => {
      expect(isTestErrorRequested(dev, query)).toBe(false);
    },
  );

  it('is false in prod', () => {
    expect(isTestErrorRequested({ ...dev, environment: 'prod' }, '?sentry-test-error')).toBe(false);
  });
});

describe('createTestError', () => {
  it('names the time, so each test error can be found', () => {
    vi.useFakeTimers({ now: new Date('2026-12-04T10:00:00Z') });
    try {
      expect(createTestError().message).toBe('Sentry test error 2026-12-04T10:00:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('errorReporting in the configuration', () => {
  it('is optional, so the mocks report nothing', () => {
    expect(clientConfigSchema.parse(mockClientConfig).errorReporting).toBeUndefined();
  });

  it('needs an https DSN and an environment', () => {
    expect(clientConfigSchema.parse({ ...mockClientConfig, errorReporting: dev })).toMatchObject({
      errorReporting: dev,
    });
    expect(() =>
      clientConfigSchema.parse({
        ...mockClientConfig,
        errorReporting: { dsn: 'http://public@o1.ingest.de.sentry.io/2', environment: 'dev' },
      }),
    ).toThrow();
    expect(() =>
      clientConfigSchema.parse({
        ...mockClientConfig,
        errorReporting: { ...dev, environment: '' },
      }),
    ).toThrow();
  });
});

describe('apiFailureContext', () => {
  it('tags the error type and the correlation ID of the request', () => {
    const error = new ApiError('InternalFailure', { correlationId: 'id-1' });

    expect(apiFailureContext(error)).toEqual({
      tags: { error_type: 'InternalFailure', correlation_id: 'id-1' },
    });
  });

  it('leaves out the correlation ID when the request had none', () => {
    expect(apiFailureContext(new ApiError('Unknown'))).toEqual({
      tags: { error_type: 'Unknown' },
    });
  });
});
