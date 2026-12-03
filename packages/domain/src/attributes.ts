// Custom attributes (ADR-0009). A template defines the attributes of a kind of project; the
// project keeps a copy of the definitions, and each work item stores its values. Every value is a
// string (text, decimal, date or option), so items can be stored before their definitions are
// known; `attributesSchemaFor` validates them against the project's definitions.

import { z } from 'zod';

import { decimalSchema } from './decimal';
import { isUnique, localDateSchema, nameSchema } from './primitives';

/** A key such as `room` or `tileSize`: camelCase ASCII, so it is safe in any storage format. */
const attributeKeySchema = z.string().regex(/^[a-z][a-zA-Z0-9]{0,39}$/, 'Expected a camelCase key');

const definitionBase = {
  key: attributeKeySchema,
  label: nameSchema,
  required: z.boolean(),
};

export const attributeDefinitionSchema = z.discriminatedUnion('type', [
  z.object({ ...definitionBase, type: z.literal('TEXT') }),
  z.object({ ...definitionBase, type: z.literal('NUMBER') }),
  z.object({ ...definitionBase, type: z.literal('DATE') }),
  z.object({
    ...definitionBase,
    type: z.literal('SELECT'),
    options: z.array(nameSchema).min(1).refine(isUnique, 'Options must be unique'),
  }),
]);

export type AttributeDefinition = z.infer<typeof attributeDefinitionSchema>;

export const attributeDefinitionsSchema = z
  .array(attributeDefinitionSchema)
  .refine((definitions) => isUnique(definitions.map(({ key }) => key)), 'Keys must be unique');

/** Stored attribute values by key, before they are checked against definitions. */
export const attributeValuesSchema = z.record(attributeKeySchema, z.string());

export type AttributeValues = z.infer<typeof attributeValuesSchema>;

function valueSchemaFor(definition: AttributeDefinition): z.ZodType<string, string> {
  switch (definition.type) {
    case 'TEXT':
      return nameSchema;
    case 'NUMBER':
      return decimalSchema;
    case 'DATE':
      return localDateSchema;
    case 'SELECT':
      return z.enum(definition.options);
  }
}

/**
 * A schema for the attribute values of an item whose project has these definitions. Values of
 * required attributes must be present; keys without a definition are rejected.
 */
export function attributesSchemaFor(
  definitions: readonly AttributeDefinition[],
): z.ZodType<AttributeValues, AttributeValues> {
  const shape: Record<string, z.ZodType<string, string>> = Object.fromEntries(
    definitions.map((definition) => {
      const value = valueSchemaFor(definition);
      // `exactOptional` lets the key be missing but rejects an explicit `undefined` value.
      return [definition.key, definition.required ? value : value.exactOptional()];
    }),
  );
  // Every value schema above takes and returns a string, and optional keys are left out, never
  // `undefined`, so the object matches `AttributeValues` without a type assertion.
  return z.strictObject(shape);
}
