# Application data (ADR-0006): one table holds every item of the environment,
# with the single-table key design from docs/DOMAIN.md. On-demand capacity is
# billed per request, so the table costs nothing at idle (ADR-0002).
#
# Accepted Trivy findings:
# - AWS-0024: point-in-time recovery is a prod setting (ADR-0006); dev relies
#   on deletion protection (F-21a, #104).
# - AWS-0025: the AWS owned key (the default) encrypts the table at no charge.
#   AWS managed and customer managed keys add AWS KMS charges, and access is
#   already limited by IAM.
#trivy:ignore:AWS-0024
#trivy:ignore:AWS-0025
resource "aws_dynamodb_table" "main" {
  name         = "${local.name_prefix}main"
  billing_mode = "PAY_PER_REQUEST"

  # Generic string keys such as USER#<sub> and PROJECT#<id>; each item type
  # fills them as DOMAIN describes. Changing a key replaces the table.
  hash_key  = "PK"
  range_key = "SK"

  # Only key attributes are declared. Every other attribute is free-form, and
  # declaring one that no key uses makes every plan show a change.
  attribute {
    name = "PK"
    type = "S"
  }

  attribute {
    name = "SK"
    type = "S"
  }

  attribute {
    name = "GSI1PK"
    type = "S"
  }

  attribute {
    name = "GSI1SK"
    type = "S"
  }

  # Sparse index: only open work items and entries waiting for review carry
  # GSI1PK and GSI1SK, so it holds just those (access patterns AP3 and AP9).
  global_secondary_index {
    name            = "GSI1"
    projection_type = "ALL"

    key_schema {
      attribute_name = "GSI1PK"
      key_type       = "HASH"
    }

    key_schema {
      attribute_name = "GSI1SK"
      key_type       = "RANGE"
    }
  }

  # Every write goes to the stream, which feeds the event bus through Pipes
  # (ADR-0013, ADR-0018). Old and new images show transitions such as a work
  # item going from OPEN to DONE.
  stream_enabled   = true
  stream_view_type = "NEW_AND_OLD_IMAGES"

  # Usage and idempotency items expire. DynamoDB deletes an item some time
  # after the epoch second in expiresAt; items without it never expire.
  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }

  # Deleting the table deletes all user data. AWS refuses to delete it while
  # protection is on, and Terraform refuses any plan that would destroy or
  # replace it.
  deletion_protection_enabled = true

  lifecycle {
    prevent_destroy = true
  }
}
