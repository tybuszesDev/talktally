// The templates a project can start from (ADR-0009). Each one is plain data, checked against
// `templateSchema` from packages/domain when this module loads, so an invalid template fails
// every test that imports it.

import { templateSchema } from '@talktally/domain';
import type { Template } from '@talktally/domain';

import { blank } from './blank';
import { renovation } from './renovation';

/** The current version of every template, in the order the template gallery shows them. */
export const templates: readonly Template[] = [blank, renovation].map((template) =>
  templateSchema.parse(template),
);

/** The current version of the template with this ID, or `undefined` if there is none. */
export function findTemplate(id: string): Template | undefined {
  return templates.find((template) => template.id === id);
}
