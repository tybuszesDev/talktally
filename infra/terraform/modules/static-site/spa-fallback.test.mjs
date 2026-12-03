// Tests of the CloudFront Function in spa-fallback.js (ADR-0037). CloudFront runs the file as a
// script with a global `handler`, so the tests load it the same way, in a fresh VM context.
// Run with `pnpm test:scripts`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('spa-fallback.js', import.meta.url), 'utf8');

function viewerRequest(uri) {
  const context = vm.createContext({});
  vm.runInContext(code, context);
  return context.handler({ request: { method: 'GET', uri, querystring: {}, headers: {} } });
}

test('serves index.html for the root and for app routes', () => {
  for (const uri of ['/', '/sign-in', '/projects/abc', '/v1.2/settings', '/assets/']) {
    assert.equal(viewerRequest(uri).uri, '/index.html', uri);
  }
});

test('passes requests for files through unchanged', () => {
  for (const uri of ['/index.html', '/config.json', '/assets/index-Bx3k.js', '/favicon.ico']) {
    assert.equal(viewerRequest(uri).uri, uri);
  }
});

test('keeps the rest of the request', () => {
  const request = viewerRequest('/sign-in');
  assert.equal(request.method, 'GET');
  assert.deepEqual(request.querystring, {});
});
