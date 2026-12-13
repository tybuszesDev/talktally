import { instantiateTemplate, templateSchema } from '@talktally/domain';
import { describe, expect, it } from 'vitest';

import { blank } from './blank';
import { findTemplate, templates } from './index';
import { renovation } from './renovation';

const projectId = '01JD5Z8K3M4N5P6Q7R8S9T0V1A';
const ownerId = '3f2c8a1e-5b7d-4c9e-8a2b-1d3e5f7a9b0c';
const now = '2026-12-13T09:30:00Z';

/** ULIDs that differ in the last character; enough for the seeds of one template. */
function idSequence(): () => string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let next = 0;
  return () => {
    next += 1;
    return `01JD5Z8K3M4N5P6Q7R8S9T0V2${alphabet.charAt(next)}`;
  };
}

function instantiate(templateId: string) {
  const template = findTemplate(templateId);
  if (template === undefined) throw new Error(`No template ${templateId}`);
  return instantiateTemplate({
    template,
    projectId,
    ownerId,
    name: 'Flat',
    now,
    newId: idSequence(),
  });
}

describe('templates', () => {
  it.each([blank, renovation])('$id validates against templateSchema', (template) => {
    expect(templateSchema.safeParse(template).success).toBe(true);
  });

  it('lists Blank first, then Renovation, with unique IDs', () => {
    expect(templates.map(({ id }) => id)).toEqual(['blank', 'renovation']);
  });

  it('finds a template by its ID', () => {
    expect(findTemplate('renovation')).toMatchObject({ id: 'renovation', version: 1 });
    expect(findTemplate('sales')).toBeUndefined();
  });
});

describe('a project from Blank', () => {
  it('enables every module and starts empty', () => {
    const { project, resources, metrics, routines } = instantiate('blank');

    expect(project).toMatchObject({
      templateId: 'blank',
      templateVersion: 1,
      modules: ['workItems', 'resources', 'metrics', 'routines'],
      attributeDefinitions: [],
      vocabulary: [],
    });
    expect([...resources, ...metrics, ...routines]).toEqual([]);
  });
});

describe('a project from Renovation', () => {
  it('starts with materials at 0, area metrics and a weekday routine', () => {
    const { project, resources, metrics, routines } = instantiate('renovation');

    expect(project).toMatchObject({ templateId: 'renovation', templateVersion: 1 });
    expect(project.vocabulary.map(({ term }) => term)).toContain('Client');
    expect(resources.map(({ name, unit, quantity }) => `${name} ${quantity} ${unit}`)).toEqual([
      'Tile adhesive 0 bag',
      'Primer 0 l',
      'Waterproofing 0 kg',
      'Grout 0 kg',
      'Sanitary silicone 0 tube',
      'Tile spacers 0 piece',
      'Tile levelling clips 0 piece',
    ]);
    expect(
      metrics.map(({ name, unit, aggregation, value }) => [name, unit, aggregation, value]),
    ).toEqual([
      ['Tiles laid', 'm2', 'SUM', '0'],
      ['Floor panels laid', 'm2', 'SUM', '0'],
    ]);
    expect(routines).toMatchObject([
      { title: 'Check deliveries', schedule: { type: 'WEEKDAYS' }, active: true },
    ]);
    expect(new Set([...resources, ...metrics, ...routines].map(({ id }) => id)).size).toBe(10);
  });
});
