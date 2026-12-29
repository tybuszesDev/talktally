# ADR-0039: Entry upload contract and demo quotas

- Status: Accepted
- Date: 2026-12-29
- Amends: [ADR-0004](0004-authentication-with-cognito.md) (how the demo account is recognised and where its quotas come from), [ADR-0031](0031-audio-input-formats-and-recording-quality.md) (the upload form also carries the project ID; the upload prefix expires)

## Context

F-40 implements `createEntryUpload` (ADR-0007, step 1, with the presigned POST of ADR-0031). Two questions are not answered by the earlier ADRs.

**How does the API know that a caller is the demo account, and where do its quotas live?** ADR-0004 asks for a demo account with low quotas, DOMAIN lists its values, and the F-40 issue asks for the demo quotas to be configurable. The DOMAIN draft keeps `quotas` in the user's settings item. F-63 resets the demo account's data every night, which would delete such a settings item with the rest of the demo data, so the account would get the default (higher) quotas after each reset until the item was written again.

**How does the pipeline find the entry of an upload?** An entry is stored below its project (`PROJECT#<projectId>` / `ENTRY#<entryId>`, DOMAIN), but the upload key of ADR-0031 is `uploads/<sub>/<entryId>.<ext>`: the S3 event that starts the pipeline (F-42) names the user and the entry, not the project.

Facts from the documentation:

- The access and ID tokens of a user pool both carry a `cognito:groups` claim with the groups the user belongs to ([user pool tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-with-identity-providers.html), [groups](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-user-groups.html)). In AppSync's resolver context, the identity of a user pools caller has a `groups` field ([context reference](https://docs.aws.amazon.com/appsync/latest/devguide/resolver-context-reference-js.html)), and a direct Lambda resolver receives the whole context, as the resolver Lambda already does for `sub`.
- In a POST policy, user metadata fields (`x-amz-meta-*`) support exact matching, and "each form field that you specify in a form (except x-amz-signature, file, policy, and field names that have an x-ignore- prefix) must appear in the list of conditions" ([POST policy](https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-HTTPPOSTConstructPolicy.html)). A client therefore cannot change a field that the policy fixes, or add one that it does not name.
- A presigned request signed with temporary credentials stops working when they expire, even if its own expiration is later ([presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)).
- S3 Lifecycle counts days from the object's creation, rounded up to the next midnight UTC ([lifecycle rules](https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html)).

## Decision

**The demo account is a member of the Cognito group `demo`.**

- Terraform creates the group in each user pool. F-63 adds the demo user to it; no other account is a member.
- Resolvers read the caller's quotas from `identity.groups`: a member of `demo` gets the demo quotas, everyone else the default quotas. Group membership survives the nightly data reset, and a change takes effect with the user's next token (within 60 minutes, ADR-0032).
- The default quotas are the constants of `packages/domain` (DOMAIN, accepted 2026-11-05). The demo quotas are configurable: Terraform sets them in the Lambda environment variable `DEMO_QUOTAS` (JSON, the values of DOMAIN unless changed in the environment's root module), and the function checks them with `quotasSchema` when it starts, so a wrong value stops the function instead of granting other limits.
- Quotas are not stored in the settings item; the `quotas` row of the settings in DOMAIN is replaced by this rule. Clients read their quotas from `Me.quotas` (the capture app stops recording at `maxAudioSecondsPerEntry`, ADR-0033).

**The upload form carries the project ID as metadata.**

- The upload key stays `uploads/<sub>/<entryId>.<ext>` (ADR-0031). The POST policy also fixes `x-amz-meta-project-id` to the project of the entry, so the stored object names its project.
- The pipeline (F-42) reads the project ID from the object's metadata, reads the entry `PROJECT#<projectId>` / `ENTRY#<entryId>`, and goes on only if the entry's `ownerId` is the `<sub>` of the key.

**The rest of the upload contract** (details of ADR-0031 that F-40 fixes):

- `createEntryUpload` takes the project and the content type of the recording. The type is matched without its parameters (`audio/webm;codecs=opus` is `audio/webm`) against a list in `packages/domain` that maps the common types of each Transcribe batch format to the extension of the key: `amr`, `flac`, `m4a`, `mp3`, `mp4`, `ogg`, `webm`, `wav`. The policy fixes `Content-Type` to the matched type.
- The size range is 1 byte to `maxAudioSecondsPerEntry × 192,000` bytes plus 1 MiB: the caller's maximum length as 48 kHz, 16-bit, two-channel WAV, the largest format Transcribe recommends, with room for headers. About 116 MB for 10 minutes and 24 MB for the demo account's 2 minutes.
- The POST expires 15 minutes after it is created. A client that has not finished the upload by then asks for a new one.
- The entry is created as `UPLOADING` in one transaction with a check that the project is still active and an update of the caller's usage item of today (in the caller's time zone): `entries` goes up by one, and the update succeeds only while `dictationSeconds` is below the daily limit. This is the early rejection of ADR-0031 (`QuotaExceeded`); the reservation of the measured duration in F-42 stays the enforcement. An archived project gets no new entries (`ValidationFailed` on `projectId`).
- Objects under `uploads/` expire after one day. The pipeline copies an upload within minutes, so only uploads that were never processed are deleted. Objects under `users/` move to S3 Glacier Deep Archive after 30 days (ADR-0007).
- The audio bucket's CORS configuration allows `POST` only from the capture app's origins (ADR-0033); the capture app's Content Security Policy allows connections to the bucket's regional endpoint.

## Consequences

- One Terraform value changes the demo quotas, and the change is reviewed like any other. Changing the default quotas still needs a code change, as DOMAIN describes them.
- The demo account keeps its low quotas through the nightly reset. Removing a user from the group restores the default quotas at their next token.
- F-42 needs one `HeadObject` (or the metadata of its copy) before it can read the entry. The S3 event alone is not enough.
- An entry whose upload never arrives stays `UPLOADING`, and its upload, if any, is deleted after a day. A follow-up issue decides how such entries end.
- The size limit does not bound the length of compressed audio; the duration check in F-42 does (ADR-0031).

## Alternatives considered

- **Quotas in the settings item** (DOMAIN draft): per-user values without a group, but the nightly reset of the demo data would delete them, and an admin script would have to write into the user's own settings.
- **A list of demo user IDs in Parameter Store:** no group, but an extra read per request and a list to keep in step with the user pool by hand.
- **The project ID in the upload key** (`uploads/<sub>/<projectId>/<entryId>.<ext>`): the S3 event alone names the entry, but it changes the key that ADR-0031 fixed. The owner chose the metadata field.
- **A pointer item `USER#<sub>` / `UPLOAD#<entryId>` with the project ID:** no metadata, but one more item to write, expire and keep consistent with the entry.
