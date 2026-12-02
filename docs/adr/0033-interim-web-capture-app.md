# ADR-0033: Interim web capture app

- Status: Accepted
- Date: 2026-12-02
- Amends: [ADR-0001](0001-monorepo-pnpm-turborepo.md) (the repository layout gains `apps/capture`), [ADR-0004](0004-authentication-with-cognito.md) and [ADR-0032](0032-user-pool-settings-and-invitations.md) (a third app client), [ADR-0010](0010-client-applications.md) (a third client application), [ADR-0031](0031-audio-input-formats-and-recording-quality.md) (recording in the browser)

## Context

The iOS app is the capture tool of TalkTally: sign in, dictate, follow the processing status, review the proposed changes, see today's plan ([VISION](../VISION.md#roles-of-the-apps)). Its first build needs an active Apple Developer Program membership (owner action before F-24), which is not available yet. Every mobile feature (F-24, F-37, F-41, F-46, F-52) waits for it.

TalkTally is also a portfolio project. The voice loop is its main idea, and the roadmap already brings the risky parts forward ([ROADMAP](../ROADMAP.md#how-to-read-this)). The owner wants to record the daily summary and check the transcript now, with the computer's microphone, through the protocol that the iOS app will use. Real recordings are also needed for the extraction evaluation set (F-45, at least 20 dictations).

Facts from the documentation:

- `getUserMedia()` works only in a secure context (HTTPS, or `localhost` during development). The `microphone` directive of the `Permissions-Policy` header controls whether a document may use the microphone ([getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [Permissions-Policy: microphone](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy/microphone)).
- `MediaRecorder` records a stream in a format the browser chooses, unless the app asks for a type. `MediaRecorder.isTypeSupported()` checks a type before recording, and `mimeType` returns the type in use ([MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder), [isTypeSupported](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static)). The `channelCount` constraint asks for the number of channels ([channelCount](https://developer.mozilla.org/en-US/docs/Web/API/MediaTrackConstraints/channelCount)).
- A web app with a manifest can be installed without a service worker. On iOS 16.4 and later it is added from the Share menu of Safari and other browsers ([Making PWAs installable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)).
- A browser can send a cross-origin request to an S3 bucket only when the bucket's CORS configuration allows that origin and method ([S3 CORS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors.html), [browser-based POST uploads](https://docs.aws.amazon.com/AmazonS3/latest/userguide/HTTPPOSTForms.html)). A native app does not need CORS.
- A user pool can have several app clients, each with its own token lifetimes and authentication flows ([app clients](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-settings-client-apps.html)).

## Decision

Until the iOS app can be built, a **separate lightweight web app, Capture**, takes the role of the iOS app. The iOS app stays in the plan and in the MVP scope.

**Separate application** (`apps/capture`, package `@talktally/capture`):

- Vite + React + TypeScript, with the shared presets from `packages/config`, like `apps/web`. It is not a module or route of `apps/web`: it has its own build, its own host name and its own Cognito app client. The dependency-cruiser rule `apps-not-to-other-apps` already forbids imports between apps; shared code lives in `packages/*`.
- Light: Tailwind CSS with the tokens from `packages/design-tokens` and a few own components; no shadcn/ui and no router. The app has a few screens chosen by state (signed out, update required, record, entry). A router is added only when a screen needs its own URL.
- The screens follow the mobile role and the design rules for mobile ([DESIGN](../DESIGN.md)): one primary action, the microphone.

**Target protocol only:**

- The app talks to the backend only through `packages/client`: Cognito SRP sign-in through Amplify Auth, AppSync GraphQL operations with TanStack Query, and the `onChange` signals that trigger refetches ([ADR-0018](0018-change-notifications-through-the-event-bus.md)).
- The presigned POST upload of [ADR-0031](0031-audio-input-formats-and-recording-quality.md) is a function in `packages/client`, built on `XMLHttpRequest` and `FormData`, because the upload shows its progress and `fetch` does not report upload progress; `XMLHttpRequest.upload` does ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest/upload)). React Native also has `XMLHttpRequest` built in ([React Native networking](https://reactnative.dev/docs/network)). The iOS app uses the same function; F-38 checks the progress events in the target browsers, F-41 on the iPhone.
- No endpoint, mutation or field exists only for the capture app. When the iOS app arrives, the backend does not change.

**Recording in the browser** (adds to ADR-0031):

- Recording sits behind a small `AudioRecorder` interface, as ADR-0010 requires for browser-only features. The browser implementation uses `getUserMedia` with one channel and `MediaRecorder`.
- The app walks a preference list of types with `MediaRecorder.isTypeSupported()` and records in the first supported type. The list contains only formats that Transcribe accepts (ADR-0031), best quality first. The content type sent to `createEntryUpload` comes from the recorder's `mimeType`. F-38 writes the list and the bitrate from the documentation of the target browsers and records them in its pull request.
- A timer shows the length, and recording stops at the maximum length of an entry (DOMAIN quotas).
- The user can listen to the recording before sending it.
- There is no offline queue. A failed upload keeps the recording on the screen with "Retry" and "Download". The offline queue stays in the iOS app (F-41).

**Devices:** desktop browsers first, with the computer's microphone. The layout also works on a phone, and a web app manifest lets the owner add the app to the iPhone home screen. No service worker in the first version. F-38 checks recording in Safari on the iPhone, in a tab and from the home screen; if the home-screen mode cannot record, the app is used in a Safari tab.

**Authentication** (amends ADR-0004 and ADR-0032): a third public app client `capture`, with the settings of `web`: SRP and refresh tokens only, 60-minute access and ID tokens, 30-day refresh tokens (the tokens live in browser storage, not in a phone's secure storage), token revocation and `PreventUserExistenceErrors`. Its own client ID shows in tokens and logs which app made a call, and the client can be removed without touching the others.

**Hosting:** S3 and CloudFront with Origin Access Control, like the web app. F-23 builds the hosting as a Terraform module that F-27 uses a second time. Host names: `capture.dev.talktally.tybu.me` in dev and `capture.talktally.tybu.me` in prod (F-65). The response headers include `Permissions-Policy: microphone=(self)`.

**Audio bucket CORS:** the audio bucket allows `POST` only from the capture app's origins (and the local development server in dev). F-40 implements it.

**Tests** ([ADR-0011](0011-testing-strategy-and-quality-gates.md)): Vitest for the recorder states with a fake `MediaRecorder`, MSW mocks for local development, and a Playwright smoke test with axe after each deploy, including a recording with the browser's fake microphone if the test browser supports it. Every interactive element has a `data-testid` and an accessibility label.

**Roadmap:** the voice path comes earlier. After M2, the core of the projects (F-30 to F-33) is followed by the upload (F-40), the transcription (F-42) and recording in the capture app (F-38); the rest of M3 comes after that. The capture features are F-27, F-38, F-39, F-49 and F-57 ([ROADMAP](../ROADMAP.md)). The mobile features move to an "iOS app" milestone that starts when the Apple Developer Program membership is active and must be done before the MVP.

**Review:** when the iOS app has the review screen and the today screen on TestFlight (F-46 and F-52), a new ADR decides whether the capture app stays (for example as a capture tool on computers) or is removed together with its app client and hosting.

## Consequences

- The voice loop can be shown and used without Apple: on a computer and in Safari on the iPhone. Recordings made from M3 on feed the evaluation set (F-45) and can be extracted again when F-44 exists, because their transcripts are stored.
- `packages/client` and the upload contract are tested by a real client before the iOS app, so the iOS work later is mostly UI.
- Some UI is written three times (web, capture, iOS). Accepted, because the capture app is small and its screens mirror the iOS screens.
- One more app client, CloudFront distribution and bucket. Cognito and the hosting cost nothing at this traffic (ADR-0002, ADR-0032).
- Refresh tokens in browser storage can be read by a script injected into the page. The capture app has no user-generated HTML and a small dependency tree; F-27 adds a Content Security Policy.
- The milestone Definition of Done checks a TestFlight build only after F-24 has produced the first one; until then the capture app of the release is checked on dev ([WORKING-AGREEMENT](../WORKING-AGREEMENT.md#definition-of-done-milestone)).
- Between F-42 and F-44 an entry has a transcript but no extraction. The status of such an entry is decided in F-42.

## Alternatives considered

- **A recording page inside `apps/web`:** no new app, client or hosting, but it mixes the command center with the capture role, does not prove the protocol from a separate client, and would have to be removed from the web app later.
- **Reusing the `web` app client:** no infrastructure change, but calls from the two apps cannot be told apart, and removing the capture app later would touch the web app's client.
- **Reusing the `mobile` app client:** the same role as the iOS app, but its 90-day refresh tokens rely on the phone's secure storage, which a browser does not have.
- **Expo for web (React Native Web) from `apps/mobile`:** one code base for capture on all platforms, but the mobile app runs as a development build with native modules (ADR-0010) and has no web target, and the owner asked for an app separate from the mobile one.
- **A separate repository:** full separation, but the shared types and the client would have to be published as packages (ADR-0001).
- **Waiting for the Apple Developer Program:** no extra code, but no voice loop to show and no real recordings for F-45 until then.
