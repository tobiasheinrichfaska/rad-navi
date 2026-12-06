import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

// The build script must work from a checkout whose path has spaces and non-ASCII characters
// (npm puts Git installs in such paths, e.g. Windows profile folders): `URL.pathname` would be
// percent-encoded there.
let base = '';
afterEach(() => {
  if (base) rmSync(base, { recursive: true, force: true });
});

it('fix-declarations.mjs rewrites .d.ts imports under a path with spaces and umlauts', () => {
  base = mkdtempSync(join(tmpdir(), 'pfad mit leerzeichen ä-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist', 'sub'), { recursive: true });
  copyFileSync(
    join(process.cwd(), 'scripts', 'fix-declarations.mjs'),
    join(base, 'scripts', 'fix-declarations.mjs'),
  );
  const decl = join(base, 'dist', 'sub', 'a.d.ts');
  writeFileSync(decl, "import type { X } from './b.tsx';\nexport * from '../c.ts';\n");
  const out = execFileSync(process.execPath, [join(base, 'scripts', 'fix-declarations.mjs')], {
    encoding: 'utf8',
  });
  expect(out).toContain('declarations rewritten: 1 files');
  expect(readFileSync(decl, 'utf8')).toBe(
    "import type { X } from './b.js';\nexport * from '../c.js';\n",
  );
});
