// CloudFront Function, viewer request, runtime cloudfront-js-2.0 (ADR-0037).
// App routes such as /sign-in have no file extension: they get index.html, so a reload or a link
// opens the app. Requests for files (a dot in the last path segment) reach S3 unchanged, so a
// missing file gets an error status, not the app's HTML with 200.
// Tested by spa-fallback.test.mjs.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- CloudFront calls the global handler.
function handler(event) {
  const request = event.request;
  const lastSegment = request.uri.slice(request.uri.lastIndexOf('/') + 1);
  if (!lastSegment.includes('.')) {
    request.uri = '/index.html';
  }
  return request;
}
