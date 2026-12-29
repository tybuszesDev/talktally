# Recordings of the voice pipeline (ADR-0007, ADR-0031, ADR-0039). Clients
# upload with a presigned POST from createEntryUpload (api.tf) to
# uploads/<sub>/<entryId>.<ext>; the pipeline (F-42) copies each upload to
# users/<sub>/entries/<entryId>.<ext>, which clients cannot write, and works on
# that copy. The bucket is private: nobody reads it without IAM rights.

locals {
  # Origins whose browsers may upload (ADR-0033): the capture app on dev and
  # its local development server (`pnpm --filter @talktally/capture dev`).
  # Native apps send no Origin and need no CORS.
  audio_upload_origins = [
    "https://${local.capture_domain}",
    "http://localhost:5175",
  ]
}

# Accepted Trivy findings:
# - AWS-0089: no server access logging. It would need a second bucket;
#   CloudTrail records who changes the bucket, and every upload belongs to an
#   entry in DynamoDB.
# - AWS-0090: no versioning (ADR-0031): the pipeline works on its own copy, so
#   an upload cannot change the checked file, and deleting an entry's audio
#   (F-48) stays one delete.
#trivy:ignore:AWS-0089
#trivy:ignore:AWS-0090
resource "aws_s3_bucket" "audio" {
  # S3 adds a unique suffix: bucket names are global.
  bucket_prefix = "${local.name_prefix}audio-"

  # The recordings are user data. Terraform refuses any plan that would
  # destroy the bucket; S3 also refuses to delete a bucket that holds objects.
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_public_access_block" "audio" {
  bucket = aws_s3_bucket.audio.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ACLs are disabled; only IAM and the bucket policy control access, so an
# upload cannot make itself public with an acl field.
resource "aws_s3_bucket_ownership_controls" "audio" {
  bucket = aws_s3_bucket.audio.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

# Accepted Trivy finding AWS-0132: SSE-S3 at no charge. A customer managed
# KMS key adds AWS KMS charges, and access is already limited by IAM, as for
# the table (data.tf).
#trivy:ignore:AWS-0132
resource "aws_s3_bucket_server_side_encryption_configuration" "audio" {
  bucket = aws_s3_bucket.audio.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Only requests over TLS. Access itself comes from IAM: the resolver Lambda
# may write only under uploads/ (api.tf).
resource "aws_s3_bucket_policy" "audio" {
  bucket = aws_s3_bucket.audio.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource = [
          aws_s3_bucket.audio.arn,
          "${aws_s3_bucket.audio.arn}/*",
        ]
        Condition = {
          Bool = {
            "aws:SecureTransport" = "false"
          }
        }
      },
    ]
  })

  # The policy is rejected while the public access block is being changed.
  depends_on = [aws_s3_bucket_public_access_block.audio]
}

# Browsers send the upload as a cross-origin POST; an upload with progress
# events is preflighted. Only POST, only from the capture app's origins. CORS
# limits browsers, not other HTTP clients: the POST policy is the control.
# https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors.html
resource "aws_s3_bucket_cors_configuration" "audio" {
  bucket = aws_s3_bucket.audio.id

  cors_rule {
    allowed_methods = ["POST"]
    allowed_origins = local.audio_upload_origins
    # Browsers cache the preflight for an hour.
    max_age_seconds = 3600
  }
}

# S3 counts the days from an object's creation, rounded up to the next
# midnight UTC.
# https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html
resource "aws_s3_bucket_lifecycle_configuration" "audio" {
  bucket = aws_s3_bucket.audio.id

  # The pipeline copies each upload within minutes and deletes it; only
  # uploads that were never processed remain, and they go after a day
  # (ADR-0039).
  rule {
    id     = "expire-uploads"
    status = "Enabled"

    filter {
      prefix = "uploads/"
    }

    expiration {
      days = 1
    }
  }

  # Recordings stay playable for 30 days, then move to Glacier Deep Archive
  # (ADR-0007). Objects under 128 KB stay in S3 Standard: lifecycle does not
  # move them by default, and they cost little there.
  rule {
    id     = "archive-recordings"
    status = "Enabled"

    filter {
      prefix = "users/"
    }

    transition {
      days          = 30
      storage_class = "DEEP_ARCHIVE"
    }
  }
}
