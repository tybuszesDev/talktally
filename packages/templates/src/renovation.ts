// Renovation (ADR-0009, docs/VISION.md "Templates"): materials, area metrics, issues and a
// shopping list. Names are in English like the rest of the interface; aliases and vocabulary hold
// the Polish words of dictations. Targets and low-stock thresholds differ from job to job, so the
// user sets them per project.

import type { TemplateInput } from '@talktally/domain';

export const renovation = {
  id: 'renovation',
  version: 1,
  name: 'Renovation',
  description: 'Materials, area metrics, issues and a shopping list for renovation work.',
  modules: ['workItems', 'resources', 'metrics', 'routines'],
  attributeDefinitions: [{ key: 'room', label: 'Room', required: false, type: 'TEXT' }],
  vocabulary: [
    { term: 'Client', synonyms: ['inwestor', 'klient'] },
    { term: 'Sanitary fittings installation', synonyms: ['biały montaż'] },
    { term: 'Notched trowel', synonyms: ['paca zębata'] },
    { term: 'Water pump pliers', synonyms: ['żabka'] },
    { term: 'Plumbing', synonyms: ['hydraulika'] },
  ],
  resources: [
    { name: 'Tile adhesive', aliases: ['klej', 'klej do płytek'], unit: 'bag' },
    { name: 'Primer', aliases: ['grunt', 'unigrunt'], unit: 'l' },
    { name: 'Waterproofing', aliases: ['hydroizolacja'], unit: 'kg' },
    { name: 'Grout', aliases: ['fuga'], unit: 'kg' },
    { name: 'Sanitary silicone', aliases: ['silikon', 'silikon sanitarny'], unit: 'tube' },
    { name: 'Tile spacers', aliases: ['krzyżyki'], unit: 'piece' },
    {
      name: 'Tile levelling clips',
      aliases: ['samopoziom', 'kołki samopoziomujące'],
      unit: 'piece',
    },
  ],
  metrics: [
    { name: 'Tiles laid', aliases: ['płytki', 'położone płytki'], unit: 'm2', aggregation: 'SUM' },
    { name: 'Floor panels laid', aliases: ['panele'], unit: 'm2', aggregation: 'SUM' },
  ],
  routines: [{ title: 'Check deliveries', schedule: { type: 'WEEKDAYS' } }],
} satisfies TemplateInput;
