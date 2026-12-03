import { describe, expect, it } from 'vitest';

import { projectSchema } from './project';
import { ids, issuePaths, ownerId, tracked } from './test-support';

const project = {
  id: ids.a,
  ownerId,
  name: 'Bathroom renovation',
  status: 'ACTIVE',
  engagementPercent: 60,
  templateId: 'renovation',
  templateVersion: 1,
  modules: ['workItems', 'resources', 'metrics', 'routines'],
  attributeDefinitions: [{ key: 'room', label: 'Room', required: false, type: 'TEXT' }],
  vocabulary: [{ term: 'Tile adhesive', synonyms: ['klej', 'klej do płytek'] }],
  ...tracked,
};

describe('projectSchema', () => {
  it('accepts a project', () => {
    expect(projectSchema.parse(project)).toEqual(project);
  });

  it('accepts an archived project without engagement', () => {
    expect(
      projectSchema.safeParse({ ...project, status: 'ARCHIVED', engagementPercent: 0 }).success,
    ).toBe(true);
  });

  it('rejects an archived project that keeps its engagement', () => {
    const result = projectSchema.safeParse({ ...project, status: 'ARCHIVED' });
    expect(issuePaths(result)).toEqual(['engagementPercent']);
  });

  it.each([-1, 101, 12.5])('rejects the engagement %d', (engagementPercent) => {
    expect(issuePaths(projectSchema.safeParse({ ...project, engagementPercent }))).toEqual([
      'engagementPercent',
    ]);
  });

  it('rejects unknown or duplicate modules', () => {
    expect(projectSchema.safeParse({ ...project, modules: ['calendar'] }).success).toBe(false);
    expect(
      issuePaths(projectSchema.safeParse({ ...project, modules: ['metrics', 'metrics'] })),
    ).toEqual(['modules']);
  });

  it('rejects a version below 1', () => {
    expect(issuePaths(projectSchema.safeParse({ ...project, version: 0 }))).toEqual(['version']);
  });
});
