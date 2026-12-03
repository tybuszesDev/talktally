// Units of resources and metrics (docs/DOMAIN.md, "Conventions"). The list is fixed; there is no
// conversion between units in the MVP, so a quantity in another unit becomes a clarification.

import { z } from 'zod';

export const units = [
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
] as const;

export const unitSchema = z.enum(units);

export type Unit = z.infer<typeof unitSchema>;

/**
 * Words and abbreviations that name each unit, in Polish and English, as extraction meets them.
 * Polish nouns are listed in the forms that follow numbers and verbs: nominative, accusative and
 * genitive, singular and plural ("worek", "2 worki", "5 worków", "pół worka"). Every alias is in
 * the form `normalizeUnitText` produces: lower case, single spaces, no trailing dot.
 */
export const unitAliases: Readonly<Record<Unit, readonly string[]>> = {
  piece: ['sztuka', 'sztukę', 'sztuki', 'sztuk', 'szt', 'piece', 'pieces', 'pc', 'pcs'],
  bag: ['worek', 'worka', 'worki', 'worków', 'bag', 'bags', 'sack', 'sacks'],
  pack: [
    'opakowanie',
    'opakowania',
    'opakowań',
    'op',
    'paczka',
    'paczkę',
    'paczki',
    'paczek',
    'pack',
    'packs',
    'package',
    'packages',
  ],
  tube: [
    'tuba',
    'tubę',
    'tuby',
    'tub',
    'tubka',
    'tubkę',
    'tubki',
    'tubek',
    'kartusz',
    'kartusza',
    'kartusze',
    'kartuszy',
    'tube',
    'tubes',
    'cartridge',
    'cartridges',
  ],
  roll: ['rolka', 'rolkę', 'rolki', 'rolek', 'roll', 'rolls'],
  m: [
    'm',
    'metr',
    'metra',
    'metry',
    'metrów',
    'mb',
    'metr bieżący',
    'metra bieżącego',
    'metry bieżące',
    'metrów bieżących',
    'meter',
    'meters',
    'metre',
    'metres',
  ],
  m2: [
    'm2',
    'mkw',
    'm kw',
    'metr kwadratowy',
    'metra kwadratowego',
    'metry kwadratowe',
    'metrów kwadratowych',
    'sqm',
    'sq m',
    'square meter',
    'square meters',
    'square metre',
    'square metres',
  ],
  m3: [
    'm3',
    'metr sześcienny',
    'metra sześciennego',
    'metry sześcienne',
    'metrów sześciennych',
    'cubic meter',
    'cubic meters',
    'cubic metre',
    'cubic metres',
  ],
  l: ['l', 'litr', 'litra', 'litry', 'litrów', 'liter', 'liters', 'litre', 'litres'],
  kg: ['kg', 'kilogram', 'kilograma', 'kilogramy', 'kilogramów', 'kilo', 'kilograms'],
  hour: ['godzina', 'godzinę', 'godziny', 'godzin', 'godz', 'h', 'hour', 'hours', 'hr', 'hrs'],
};

/**
 * Brings a unit as written or transcribed to the form of the aliases: Unicode NFC, Polish lower
 * case, single spaces, superscript and caret powers as digits (`m²`, `m^2` → `m2`), and no
 * trailing dot (`szt.` → `szt`).
 */
export function normalizeUnitText(text: string): string {
  return text
    .normalize('NFC')
    .toLocaleLowerCase('pl')
    .replace(/²/g, '2')
    .replace(/³/g, '3')
    .replace(/\^/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.$/, '');
}

const unitByAlias: ReadonlyMap<string, Unit> = new Map(
  units.flatMap((unit) => unitAliases[unit].map((alias) => [alias, unit] as const)),
);

/** The unit a word or abbreviation names, or `undefined` if it names none. */
export function parseUnit(text: string): Unit | undefined {
  return unitByAlias.get(normalizeUnitText(text));
}
