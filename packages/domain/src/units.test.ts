import { describe, expect, it } from 'vitest';

import { normalizeUnitText, parseUnit, unitAliases, units, unitSchema } from './units';

describe('units', () => {
  it('lists the units of docs/DOMAIN.md', () => {
    expect(units).toEqual([
      'piece',
      'bag',
      'pack',
      'tube',
      'roll',
      'm',
      'm2',
      'm3',
      'l',
      'kg',
      'hour',
    ]);
  });

  it('validates unit names', () => {
    expect(unitSchema.parse('m2')).toBe('m2');
    expect(unitSchema.safeParse('worek').success).toBe(false);
  });
});

describe('unitAliases', () => {
  const allAliases = units.flatMap((unit) => unitAliases[unit]);

  it('maps every alias to exactly one unit', () => {
    expect(new Set(allAliases).size).toBe(allAliases.length);
  });

  it('stores every alias in normalized form', () => {
    for (const alias of allAliases) {
      expect(normalizeUnitText(alias)).toBe(alias);
    }
  });

  it('lets every unit name itself be an alias', () => {
    for (const unit of units) {
      expect(parseUnit(unit)).toBe(unit);
    }
  });
});

describe('parseUnit', () => {
  it.each([
    // Examples from docs/DOMAIN.md
    ['worek', 'bag'],
    ['metr kwadratowy', 'm2'],
    ['m²', 'm2'],
    ['kartusz', 'tube'],
    // Polish forms after numbers and verbs
    ['4 worki', undefined],
    ['worki', 'bag'],
    ['worków', 'bag'],
    ['pół worka', undefined],
    ['worka', 'bag'],
    ['sztukę', 'piece'],
    ['sztuk', 'piece'],
    ['metrów kwadratowych', 'm2'],
    ['metry sześcienne', 'm3'],
    ['litrów', 'l'],
    ['godzinę', 'hour'],
    ['rolek', 'roll'],
    ['opakowań', 'pack'],
    // Abbreviations, case, spacing and powers
    ['szt.', 'piece'],
    ['Szt.', 'piece'],
    ['op.', 'pack'],
    ['godz.', 'hour'],
    ['KG', 'kg'],
    ['  Metrów   Kwadratowych ', 'm2'],
    ['m^2', 'm2'],
    ['m³', 'm3'],
    ['M3', 'm3'],
    ['m kw.', 'm2'],
    ['mb', 'm'],
    // English
    ['bags', 'bag'],
    ['square metres', 'm2'],
    ['cartridge', 'tube'],
    ['hrs', 'hour'],
    // Unknown
    ['', undefined],
    ['paleta', undefined],
    ['cm', undefined],
  ] as const)('parses %j as %s', (text, expected) => {
    expect(parseUnit(text)).toBe(expected);
  });

  it('accepts decomposed Polish letters, as some keyboards and transcripts produce them', () => {
    expect(parseUnit('worków')).toBe('bag');
    expect(parseUnit('godzinę')).toBe('hour');
  });
});
