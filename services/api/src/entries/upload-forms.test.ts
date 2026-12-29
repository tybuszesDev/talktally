// The presigned POST policy, signed with fixed credentials. Signing is local, so no request
// reaches AWS.
import { S3Client } from '@aws-sdk/client-s3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createUploadForms } from './upload-forms';

const s3Client = new S3Client({
  region: 'eu-central-1',
  credentials: { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret', sessionToken: 'token' },
});

const uploadForms = createUploadForms({ s3Client, bucket: 'talktally-test-audio' });

const request = {
  key: 'uploads/7f3c9a52-1d0e-4b8a-9c41-2e5f6a7b8c90/01JG0000000000000000000001.webm',
  contentType: 'audio/webm',
  projectId: '01JF0000000000000000000P01',
  maxBytes: 116_248_576,
  expiresInSeconds: 900,
};

interface Policy {
  expiration: string;
  conditions: unknown[];
}

function policyOf(fields: Readonly<Record<string, string>>): Policy {
  return JSON.parse(Buffer.from(fields.Policy ?? '', 'base64').toString('utf8')) as Policy;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-29T18:00:00.000Z') });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createUploadForms', () => {
  it('posts to the regional endpoint of the bucket', async () => {
    const { url } = await uploadForms(request);

    expect(url).toBe('https://talktally-test-audio.s3.eu-central-1.amazonaws.com/');
  });

  it('fixes the key, the content type and the project, and limits the size', async () => {
    const { fields } = await uploadForms(request);
    const { conditions } = policyOf(fields);

    expect(conditions).toEqual(
      expect.arrayContaining([
        ['content-length-range', 1, 116_248_576],
        { key: request.key },
        { bucket: 'talktally-test-audio' },
        { 'Content-Type': 'audio/webm' },
        { 'x-amz-meta-project-id': '01JF0000000000000000000P01' },
      ]),
    );
    // No condition lets a field start with any value, so every field is fixed.
    expect(conditions.filter((condition) => Array.isArray(condition))).toEqual([
      ['content-length-range', 1, 116_248_576],
    ]);
  });

  it('expires after the requested time', async () => {
    const { fields } = await uploadForms(request);

    expect(policyOf(fields).expiration).toBe('2026-12-29T18:15:00Z');
  });

  it('returns the fields the form must send before the file', async () => {
    const { fields } = await uploadForms(request);

    expect(fields).toMatchObject({
      key: request.key,
      'Content-Type': 'audio/webm',
      'x-amz-meta-project-id': '01JF0000000000000000000P01',
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': 'AKIDEXAMPLE/20261229/eu-central-1/s3/aws4_request',
      'X-Amz-Security-Token': 'token',
    });
    expect(fields['X-Amz-Signature']).toMatch(/^[0-9a-f]{64}$/);
  });
});
