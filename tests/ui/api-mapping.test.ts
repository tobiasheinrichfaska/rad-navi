import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url);
const indexSrc = readFileSync(new URL('src/index.ts', root), 'utf8');
const mapping = readFileSync(new URL('docs/api-mapping.md', root), 'utf8');

/** Every name exported by src/index.ts (values and types). */
function exportedNames(src: string): string[] {
  const names: string[] = [];
  const blocks = src.replace(/\/\/.*$/gm, '').matchAll(/export\s*\{([^}]*)\}/g);
  for (const m of blocks) {
    for (const part of m[1]!.split(',')) {
      const name = part
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)
        .pop()!
        .trim();
      if (name) names.push(name);
    }
  }
  return names;
}

describe('docs/api-mapping.md', () => {
  const names = exportedNames(indexSrc);

  it('finds the exports of src/index.ts', () => {
    expect(names.length).toBeGreaterThan(100);
  });

  it('mentions every exported name', () => {
    const missing = names.filter((n) => !new RegExp(`(?<![\\w])${n}(?![\\w])`).test(mapping));
    expect(missing).toEqual([]);
  });
});
