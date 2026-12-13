// Items a new project starts with: the resources, metrics and routines its template seeds
// (ADR-0009). Each type has its own `schemaVersion` (ADR-0020). Only writers exist so far; the
// readers, with a Zod schema per version, come with the features that show these items.
import { NumberValue } from '@aws-sdk/lib-dynamodb';
import type { Metric, Resource, Routine } from '@talktally/domain';

import { metricSortKey, projectPartition, resourceSortKey, routineSortKey } from '../keys';

/** The versions that writers use. Version 1 stores the fields of the domain type. */
const resourceSchemaVersion = 1;
const metricSchemaVersion = 1;
const routineSchemaVersion = 1;

/**
 * A decimal string as a DynamoDB number with exactly its digits, never through a JavaScript
 * float (docs/DOMAIN.md, "Conventions").
 */
function exactNumber(decimal: string): NumberValue {
  return NumberValue.from(decimal);
}

/** The attribute only when the value is present: the document client rejects `undefined`. */
function optionalNumber(key: string, decimal: string | undefined): Record<string, NumberValue> {
  return decimal === undefined ? {} : { [key]: exactNumber(decimal) };
}

/** Key and signal attributes (ADR-0018) of an item below a project. */
function projectChild(item: { projectId: string; id: string }, sortKey: string, type: string) {
  return {
    PK: projectPartition(item.projectId),
    SK: sortKey,
    entityType: type,
    entityId: item.id,
  };
}

export function resourceItem(resource: Resource): Record<string, unknown> {
  const { quantity, lowStockThreshold, ...fields } = resource;
  return {
    ...projectChild(resource, resourceSortKey(resource.id), 'RESOURCE'),
    schemaVersion: resourceSchemaVersion,
    ...fields,
    quantity: exactNumber(quantity),
    ...optionalNumber('lowStockThreshold', lowStockThreshold),
  };
}

export function metricItem(metric: Metric): Record<string, unknown> {
  const { value, target, ...fields } = metric;
  return {
    ...projectChild(metric, metricSortKey(metric.id), 'METRIC'),
    schemaVersion: metricSchemaVersion,
    ...fields,
    value: exactNumber(value),
    ...optionalNumber('target', target),
  };
}

export function routineItem(routine: Routine): Record<string, unknown> {
  return {
    ...projectChild(routine, routineSortKey(routine.id), 'ROUTINE'),
    schemaVersion: routineSchemaVersion,
    ...routine,
  };
}
