// Blank (ADR-0009): every module, nothing seeded. For projects no other template fits, such as
// learning a language.

import type { TemplateInput } from '@talktally/domain';

export const blank = {
  id: 'blank',
  version: 1,
  name: 'Blank',
  description: 'An empty project with work items, resources, metrics and routines to fill in.',
  modules: ['workItems', 'resources', 'metrics', 'routines'],
  attributeDefinitions: [],
  vocabulary: [],
  resources: [],
  metrics: [],
  routines: [],
} satisfies TemplateInput;
