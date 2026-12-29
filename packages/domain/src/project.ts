// Project (docs/DOMAIN.md, "Project"). A project is created from a template and keeps a copy of
// what it needs from it (ADR-0009).

import { z } from 'zod';

import { attributeDefinitionsSchema } from './attributes';
import { idSchema, isUnique, nameSchema, trackedFields, userIdSchema } from './primitives';

export const projectStatuses = ['ACTIVE', 'ARCHIVED'] as const;

export const projectModules = ['workItems', 'resources', 'metrics', 'routines'] as const;

export type ProjectModule = (typeof projectModules)[number];

/** The modules a project or template enables, each at most once. */
export const projectModulesSchema = z
  .array(z.enum(projectModules))
  .refine(isUnique, 'Modules must be unique');

/** A term that helps transcription and extraction, with the words people use for it. */
export const vocabularyTermSchema = z.object({
  term: nameSchema,
  synonyms: z.array(nameSchema),
});

export type VocabularyTerm = z.infer<typeof vocabularyTermSchema>;

export const projectSchema = z
  .object({
    id: idSchema,
    ownerId: userIdSchema,
    name: nameSchema,
    status: z.enum(projectStatuses),
    /** Share of the daily capacity; the shares of active projects sum to 100. */
    engagementPercent: z.int().min(0).max(100),
    templateId: z.string().min(1),
    templateVersion: z.int().positive(),
    modules: projectModulesSchema,
    attributeDefinitions: attributeDefinitionsSchema,
    vocabulary: z.array(vocabularyTermSchema),
    ...trackedFields,
  })
  .refine((project) => project.status === 'ACTIVE' || project.engagementPercent === 0, {
    message: 'An archived project has no engagement',
    path: ['engagementPercent'],
  });

export type Project = z.infer<typeof projectSchema>;
