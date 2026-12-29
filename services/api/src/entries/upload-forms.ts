// Presigned POST forms for recordings (ADR-0031, ADR-0039), signed with the function's role. The
// policy fixes the key, the content type and the project ID of the upload and limits its size,
// and S3 rejects any form field that the policy does not name, so a client can upload only the
// recording it asked for. A form signed with temporary credentials also stops working when they
// expire (https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).
// Policy conditions: https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-HTTPPOSTConstructPolicy.html
import type { S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';

/** The metadata field that names the project of an upload; F-42 reads it as `project-id`. */
const projectIdField = 'x-amz-meta-project-id';

interface UploadFormRequest {
  /** The upload key, `uploads/<sub>/<entryId>.<ext>`. */
  readonly key: string;
  /** The content type without parameters, which S3 stores with the object. */
  readonly contentType: string;
  readonly projectId: string;
  /** The largest file in bytes. */
  readonly maxBytes: number;
  readonly expiresInSeconds: number;
}

export interface UploadForm {
  readonly url: string;
  /** Every form field the client sends before the file, by name. */
  readonly fields: Readonly<Record<string, string>>;
}

export type UploadForms = (request: UploadFormRequest) => Promise<UploadForm>;

export function createUploadForms({
  s3Client,
  bucket,
}: {
  s3Client: S3Client;
  bucket: string;
}): UploadForms {
  return async ({ key, contentType, projectId, maxBytes, expiresInSeconds }) => {
    // Each of `Fields` becomes an exact-match condition; the bucket, the key and the signing
    // fields are added by createPresignedPost.
    const { url, fields } = await createPresignedPost(s3Client, {
      Bucket: bucket,
      Key: key,
      Conditions: [['content-length-range', 1, maxBytes]],
      Fields: { 'Content-Type': contentType, [projectIdField]: projectId },
      Expires: expiresInSeconds,
    });
    return { url, fields };
  };
}
