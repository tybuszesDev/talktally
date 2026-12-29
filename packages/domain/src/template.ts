// Template (docs/DOMAIN.md, "Template"; ADR-0009): plain data that configures a new project with
// modules, custom attributes, vocabulary and seed items. Creating a project copies what it needs
// from the template, so later template versions never change existing projects.

import { z } from 'zod';

import { attributeDefinitionsSchema } from './attributes';
import { metricSchema } from './metric';
import type { Metric } from './metric';
import { projectModulesSchema, projectSchema, vocabularyTermSchema } from './project';
import type { Project, ProjectModule } from './project';
import { isUnique, nameSchema } from './primitives';
import { resourceSchema } from './resource';
import type { Resource } from './resource';
import { routineSchema } from './routine';
import type { Routine } from './routine';

/** A template ID such as `renovation`: lower-case ASCII words joined by hyphens. */
export const templateIdSchema = z
  .string()
  .max(40)
  .regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'Expected a lower-case ID with hyphens');

/** A resource a new project starts with; its quantity starts at 0. */
const resourceSeedSchema = resourceSchema.pick({
  name: true,
  aliases: true,
  unit: true,
  lowStockThreshold: true,
});

/** A metric a new project starts with; its value starts at 0. */
const metricSeedSchema = metricSchema.pick({
  name: true,
  aliases: true,
  unit: true,
  aggregation: true,
  target: true,
});

/** A routine a new project starts with; it starts active. */
const routineSeedSchema = routineSchema.pick({ title: true, schedule: true });

/** True if no two texts are equal when the case is ignored. */
function isUniqueIgnoringCase(texts: readonly string[]): boolean {
  return isUnique(texts.map((text) => text.toLowerCase()));
}

export const templateSchema = z
  .object({
    id: templateIdSchema,
    /** Goes up with every change; a project records the version it was created from. */
    version: z.int().positive(),
    name: nameSchema,
    /** One line for the template gallery. */
    description: nameSchema,
    modules: projectModulesSchema,
    attributeDefinitions: attributeDefinitionsSchema,
    vocabulary: z.array(vocabularyTermSchema),
    resources: z.array(resourceSeedSchema),
    metrics: z.array(metricSeedSchema),
    routines: z.array(routineSeedSchema),
  })
  .superRefine((template, context) => {
    // Each seed list has the name of the module it belongs to.
    const seedCounts: [ProjectModule, number][] = [
      ['resources', template.resources.length],
      ['metrics', template.metrics.length],
      ['routines', template.routines.length],
    ];
    for (const [module, count] of seedCounts) {
      if (count > 0 && !template.modules.includes(module)) {
        context.addIssue({
          code: 'custom',
          message: `Seeds ${module} without enabling the module`,
          path: [module],
        });
      }
    }
    const names = {
      resources: template.resources.map(({ name }) => name),
      metrics: template.metrics.map(({ name }) => name),
      routines: template.routines.map(({ title }) => title),
      vocabulary: template.vocabulary.map(({ term }) => term),
    };
    for (const [list, texts] of Object.entries(names)) {
      if (!isUniqueIgnoringCase(texts)) {
        context.addIssue({ code: 'custom', message: 'Names must be unique', path: [list] });
      }
    }
  });

/** A template as `templateSchema` returns it, with canonical decimals. */
export type Template = z.infer<typeof templateSchema>;

/** A template as written in code, before parsing. */
export type TemplateInput = z.input<typeof templateSchema>;

export interface TemplateInstantiation {
  template: Template;
  projectId: string;
  ownerId: string;
  /** The name the user gives the project. */
  name: string;
  /** The creation time, a UTC timestamp. */
  now: string;
  /** Returns a new ULID; called once for each seed item, in the order of the template's lists. */
  newId: () => string;
}

/** A new project and the items it starts with, ready to be stored together. */
export interface ProjectFromTemplate {
  project: Project;
  resources: Resource[];
  metrics: Metric[];
  routines: Routine[];
}

/**
 * Creates a project from a template: copies the template's modules, attribute definitions and
 * vocabulary into the project and turns its seeds into items of the project. The project starts
 * active with 0% engagement (docs/DOMAIN.md, "Daily plan allocation"). Every item is checked
 * against its schema, so an invalid name or ID throws a `ZodError`.
 */
export function instantiateTemplate({
  template,
  projectId,
  ownerId,
  name,
  now,
  newId,
}: TemplateInstantiation): ProjectFromTemplate {
  const tracked = { createdAt: now, updatedAt: now, version: 1 };
  const owned = { projectId, ownerId };
  // Parsing also copies the arrays and objects, so the items never share them with the template.
  return {
    project: projectSchema.parse({
      id: projectId,
      ownerId,
      name,
      status: 'ACTIVE',
      engagementPercent: 0,
      templateId: template.id,
      templateVersion: template.version,
      modules: template.modules,
      attributeDefinitions: template.attributeDefinitions,
      vocabulary: template.vocabulary,
      ...tracked,
    }),
    resources: template.resources.map((seed) =>
      resourceSchema.parse({ ...seed, id: newId(), ...owned, quantity: '0', ...tracked }),
    ),
    metrics: template.metrics.map((seed) =>
      metricSchema.parse({ ...seed, id: newId(), ...owned, value: '0', ...tracked }),
    ),
    routines: template.routines.map((seed) =>
      routineSchema.parse({ ...seed, id: newId(), ...owned, active: true, ...tracked }),
    ),
  };
}
