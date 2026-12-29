import { describe, expect, it } from 'vitest';

import { metricSchema } from './metric';
import { projectSchema } from './project';
import { resourceSchema } from './resource';
import { routineSchema } from './routine';
import { instantiateTemplate, templateIdSchema, templateSchema } from './template';
import type { TemplateInput } from './template';
import { ids, issuePaths, ownerId } from './test-support';

const template = templateSchema.parse({
  id: 'renovation',
  version: 2,
  name: 'Renovation',
  description: 'Materials, area metrics, issues and a shopping list.',
  modules: ['workItems', 'resources', 'metrics', 'routines'],
  attributeDefinitions: [{ key: 'room', label: 'Room', required: false, type: 'TEXT' }],
  vocabulary: [{ term: 'Client', synonyms: ['inwestor'] }],
  resources: [
    { name: 'Tile adhesive', aliases: ['klej'], unit: 'bag' },
    { name: 'Primer', aliases: ['grunt'], unit: 'l', lowStockThreshold: '5' },
  ],
  metrics: [
    { name: 'Tiles laid', aliases: ['płytki'], unit: 'm2', aggregation: 'SUM' },
    { name: 'Wall area', aliases: [], unit: 'm2', aggregation: 'LATEST', target: '40' },
  ],
  routines: [{ title: 'Check deliveries', schedule: { type: 'WEEKDAYS' } }],
} satisfies TemplateInput);

const now = '2026-12-13T09:30:00Z';

/** IDs for the seed items, handed out in order like a ULID generator would. */
function idSequence(): () => string {
  const seedIds = [ids.b, ids.c, ids.d, '01JD5Z8K3M4N5P6Q7R8S9T0V1E', '01JD5Z8K3M4N5P6Q7R8S9T0V1F'];
  return () => {
    const id = seedIds.shift();
    if (id === undefined) throw new Error('No IDs left');
    return id;
  };
}

function instantiate(name = 'Bathroom renovation') {
  return instantiateTemplate({
    template,
    projectId: ids.a,
    ownerId,
    name,
    now,
    newId: idSequence(),
  });
}

describe('templateIdSchema', () => {
  it.each(['blank', 'renovation', 'software-developer', 'v2'])('accepts %s', (id) => {
    expect(templateIdSchema.safeParse(id).success).toBe(true);
  });

  it.each(['', 'Renovation', '-blank', 'blank-', 'two--hyphens', 'remont_2', 'a'.repeat(41)])(
    'rejects "%s"',
    (id) => {
      expect(templateIdSchema.safeParse(id).success).toBe(false);
    },
  );
});

describe('templateSchema', () => {
  it('accepts a template', () => {
    expect(templateSchema.parse(template)).toEqual(template);
  });

  it('accepts a template without seeds or modules', () => {
    const empty = { ...template, modules: [], resources: [], metrics: [], routines: [] };
    expect(templateSchema.safeParse(empty).success).toBe(true);
  });

  it.each(['resources', 'metrics', 'routines'] as const)(
    'rejects %s seeds without their module',
    (module) => {
      const modules = template.modules.filter((enabled) => enabled !== module);
      expect(issuePaths(templateSchema.safeParse({ ...template, modules }))).toEqual([module]);
    },
  );

  it('rejects names that differ only in case', () => {
    const result = templateSchema.safeParse({
      ...template,
      resources: [...template.resources, { name: 'tile ADHESIVE', aliases: [], unit: 'bag' }],
      metrics: [...template.metrics, { ...template.metrics[0], name: 'TILES LAID' }],
      routines: [...template.routines, { title: 'check deliveries', schedule: { type: 'DAILY' } }],
      vocabulary: [...template.vocabulary, { term: 'client', synonyms: [] }],
    });
    expect(issuePaths(result)).toEqual(['resources', 'metrics', 'routines', 'vocabulary']);
  });

  it('rejects an invalid seed', () => {
    const result = templateSchema.safeParse({
      ...template,
      resources: [{ name: 'Tile adhesive', aliases: [], unit: 'sack' }],
    });
    expect(issuePaths(result)).toEqual(['resources.0.unit']);
  });

  it('rejects a version below 1 and duplicate modules', () => {
    const result = templateSchema.safeParse({
      ...template,
      version: 0,
      modules: ['metrics', 'metrics', 'resources', 'routines'],
    });
    expect(issuePaths(result)).toEqual(['version', 'modules']);
  });
});

describe('instantiateTemplate', () => {
  it('creates an active project at 0% that records the template', () => {
    const { project } = instantiate();

    expect(project).toEqual({
      id: ids.a,
      ownerId,
      name: 'Bathroom renovation',
      status: 'ACTIVE',
      engagementPercent: 0,
      templateId: 'renovation',
      templateVersion: 2,
      modules: template.modules,
      attributeDefinitions: template.attributeDefinitions,
      vocabulary: template.vocabulary,
      createdAt: now,
      updatedAt: now,
      version: 1,
    });
    expect(projectSchema.safeParse(project).success).toBe(true);
  });

  it('turns the seeds into items of the project, in order', () => {
    const { resources, metrics, routines } = instantiate();
    const tracked = { projectId: ids.a, ownerId, createdAt: now, updatedAt: now, version: 1 };

    expect(resources).toEqual([
      {
        id: ids.b,
        name: 'Tile adhesive',
        aliases: ['klej'],
        unit: 'bag',
        quantity: '0',
        ...tracked,
      },
      {
        id: ids.c,
        name: 'Primer',
        aliases: ['grunt'],
        unit: 'l',
        lowStockThreshold: '5',
        quantity: '0',
        ...tracked,
      },
    ]);
    expect(metrics.map(({ id, name, value, target }) => ({ id, name, value, target }))).toEqual([
      { id: ids.d, name: 'Tiles laid', value: '0', target: undefined },
      { id: '01JD5Z8K3M4N5P6Q7R8S9T0V1E', name: 'Wall area', value: '0', target: '40' },
    ]);
    expect(routines).toEqual([
      {
        id: '01JD5Z8K3M4N5P6Q7R8S9T0V1F',
        title: 'Check deliveries',
        schedule: { type: 'WEEKDAYS' },
        active: true,
        ...tracked,
      },
    ]);
    expect(resources.every((item) => resourceSchema.safeParse(item).success)).toBe(true);
    expect(metrics.every((item) => metricSchema.safeParse(item).success)).toBe(true);
    expect(routines.every((item) => routineSchema.safeParse(item).success)).toBe(true);
  });

  it('leaves out optional seed fields the template does not set', () => {
    const { resources, metrics } = instantiate();

    expect(resources[0]).not.toHaveProperty('lowStockThreshold');
    expect(metrics[0]).not.toHaveProperty('target');
  });

  it('copies what the project keeps, so later changes never reach the template', () => {
    const { project, resources } = instantiate();

    project.vocabulary[0]?.synonyms.push('klient');
    project.modules.pop();
    resources[0]?.aliases.push('klej do płytek');

    expect(template.vocabulary[0]?.synonyms).toEqual(['inwestor']);
    expect(template.modules).toHaveLength(4);
    expect(template.resources[0]?.aliases).toEqual(['klej']);
  });

  it('trims the project name', () => {
    expect(instantiate('  Kitchen  ').project.name).toBe('Kitchen');
  });

  it.each(['', 'Two\nlines'])('rejects the name %j', (name) => {
    expect(() => instantiate(name)).toThrow();
  });

  it('rejects an ID that is not a ULID', () => {
    expect(() =>
      instantiateTemplate({
        template,
        projectId: ids.a,
        ownerId,
        name: 'Kitchen',
        now,
        newId: () => '1',
      }),
    ).toThrow();
  });

  it('creates only the project from a template without seeds', () => {
    const blank = { ...template, resources: [], metrics: [], routines: [] };
    const result = instantiateTemplate({
      template: blank,
      projectId: ids.a,
      ownerId,
      name: 'Learning English',
      now,
      newId: () => {
        throw new Error('No seed items expected');
      },
    });

    expect(result).toMatchObject({ resources: [], metrics: [], routines: [] });
    expect(result.project.name).toBe('Learning English');
  });
});
