// Error reporting of the apps to Sentry (ADR-0015). Every app passes these options to its own
// Sentry SDK (@sentry/react in the web and capture apps, the React Native SDK with the iOS app),
// so this module only builds plain options and imports no SDK.
// https://docs.sentry.io/platforms/javascript/guides/react/configuration/options/
// https://docs.sentry.io/platforms/javascript/guides/react/data-management/sensitive-data/
import type { Breadcrumb, ErrorEvent, Options, ScopeContext } from '@sentry/core';

import type { ApiError } from './api';
import type { ClientConfig } from './config';

export type ErrorReportingConfig = NonNullable<ClientConfig['errorReporting']>;

type ErrorReportingOptions = Pick<
  Options,
  'dsn' | 'environment' | 'release' | 'dataCollection' | 'beforeBreadcrumb' | 'beforeSend'
>;

/** The query parameter that makes a deployed app outside prod throw a test error. */
const testErrorParameter = 'sentry-test-error';

// Query strings and fragments can carry tokens, presigned audio URLs or user content.
function withoutQuery(url: string): string {
  return url.replace(/[?#].*$/s, '');
}

/**
 * Drops console breadcrumbs, which can hold anything the app or a library logged, and removes the
 * query from the addresses of requests and navigations.
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === 'console') return null;
  if (!breadcrumb.data) return breadcrumb;

  const data = { ...breadcrumb.data };
  for (const key of ['url', 'from', 'to']) {
    const value: unknown = data[key];
    if (typeof value === 'string') data[key] = withoutQuery(value);
  }
  return { ...breadcrumb, data };
}

/** Removes the user and everything of the page request except its address without the query. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed = { ...event };
  delete scrubbed.user;
  if (scrubbed.request) {
    const { url, headers } = scrubbed.request;
    scrubbed.request = {
      ...(url === undefined ? {} : { url: withoutQuery(url) }),
      ...(headers === undefined ? {} : { headers }),
    };
  }
  return scrubbed;
}

/**
 * Sentry options of an app: the project, the environment and the release, and no user data,
 * cookies, bodies, query strings or GraphQL documents. Of the request headers only the user agent
 * is sent, so Sentry can tell the browser.
 */
export function errorReportingOptions(
  config: ErrorReportingConfig,
  release: string,
): ErrorReportingOptions {
  return {
    dsn: config.dsn,
    environment: config.environment,
    release,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { allow: ['User-Agent'] },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
    },
    beforeBreadcrumb: scrubBreadcrumb,
    beforeSend: scrubEvent,
  };
}

/**
 * The context with which an app reports an unexpected API error: tags with the error type and the
 * correlation ID, which finds the request in the logs of the resolver Lambda (ADR-0015).
 * https://docs.sentry.io/platforms/javascript/guides/react/enriching-events/tags/
 */
export function apiFailureContext(error: ApiError): Pick<ScopeContext, 'tags'> {
  return {
    tags: {
      error_type: error.errorType,
      ...(error.correlationId === undefined ? {} : { correlation_id: error.correlationId }),
    },
  };
}

/**
 * Whether the query of the page address (`location.search`) asks for a test error, which the app
 * then throws uncaught. Never in prod. The test error proves on a deployed build that errors reach
 * Sentry with readable stack traces.
 */
export function isTestErrorRequested(config: ErrorReportingConfig, query: string): boolean {
  return (
    config.environment !== 'prod' &&
    query
      .replace(/^\?/, '')
      .split('&')
      .some((pair) => pair.split('=', 1)[0] === testErrorParameter)
  );
}

/** The test error, with the time in its message, so each one can be found in Sentry. */
export function createTestError(): Error {
  return new Error(`Sentry test error ${new Date().toISOString()}`);
}
