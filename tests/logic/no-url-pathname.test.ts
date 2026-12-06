import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// `new URL(..., import.meta.url).pathname` is percent-encoded (spaces, umlauts) and breaks in
// checkouts under such paths. Use fileURLToPath(...) instead, or pass the URL to fs directly.
const repo = fileURLToPath(new URL('../../', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
}

it('no .pathname on import.meta.url based URLs in src, tests, scripts', () => {
  const self = fileURLToPath(import.meta.url);
  const offenders = ['src', 'tests', 'scripts']
    .flatMap((d) => files(join(repo, d)))
    .filter((f) => /\.(m?[jt]sx?)$/.test(f) && f !== self)
    .filter((f) => {
      const t = readFileSync(f, 'utf8');
      return t.includes('import.meta.url') && /\.pathname\b/.test(t);
    });
  expect(offenders).toEqual([]);
});
