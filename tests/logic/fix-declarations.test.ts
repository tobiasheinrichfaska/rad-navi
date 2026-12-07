import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';

// The build script must work from a checkout whose path has spaces and non-ASCII characters
// (npm puts Git installs in such paths, e.g. Windows profile folders): a URL path would be
// percent-encoded there.
const script = fileURLToPath(new URL('../../scripts/fix-declarations.mjs', import.meta.url));
let base = '';
afterEach(() => {
  if (base) rmSync(base, { recursive: true, force: true });
});

it('fix-declarations.mjs rewrites .d.ts imports under a path with spaces and umlauts', () => {
  base = mkdtempSync(join(tmpdir(), 'pfad mit leerzeichen ä-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist', 'sub'), { recursive: true });
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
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

it('fix-declarations.mjs rewrites double-quoted and dynamic import() specifiers too', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist'), { recursive: true });
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const decl = join(base, 'dist', 'a.d.ts');
  writeFileSync(
    decl,
    'export * from "./x.tsx";\nexport type T = import("./y.ts").Y;\nexport type U = typeof import(\'./z.tsx\');\n',
  );
  execFileSync(process.execPath, [join(base, 'scripts', 'fix-declarations.mjs')], {
    encoding: 'utf8',
  });
  expect(readFileSync(decl, 'utf8')).toBe(
    'export * from "./x.js";\nexport type T = import("./y.js").Y;\nexport type U = typeof import(\'./z.js\');\n',
  );
});
