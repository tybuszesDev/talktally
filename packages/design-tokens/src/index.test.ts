import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { colors, fontSizes, fontWeights, radius, spacingUnit } from './index';

const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf8');

/** The value of a CSS custom property in theme.css. */
function variable(name: string): string | undefined {
  return new RegExp(`--${name}:\\s*([^;]+);`).exec(theme)?.[1]?.trim();
}

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

describe('theme.css', () => {
  it('has every colour token with the same value', () => {
    for (const [name, value] of Object.entries(colors)) {
      expect(variable(`color-${kebab(name)}`), name).toBe(value.toLowerCase());
    }
  });

  it('defines no colour outside the tokens', () => {
    const defined = [...theme.matchAll(/--color-([a-z-]+):/g)].map((match) => match[1]);
    expect(defined.sort()).toEqual(Object.keys(colors).map(kebab).sort());
  });

  it('has the type scale, weights, spacing and radius', () => {
    for (const [name, px] of Object.entries(fontSizes)) {
      expect(variable(`text-${name}`), name).toBe(`${String(px)}px`);
    }
    for (const [name, weight] of Object.entries(fontWeights)) {
      expect(variable(`font-weight-${name}`), name).toBe(String(weight));
    }
    expect(variable('spacing')).toBe(`${String(spacingUnit)}px`);
    expect(variable('radius-md')).toBe(`${String(radius)}px`);
  });
});
