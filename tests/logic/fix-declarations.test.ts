import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';

// The build script must work from a checkout whose path has spaces and non-ASCII characters
// (npm puts Git installs in such paths, e.g. Windows profile folders): a URL path would be
// percent-encoded there.
const script = fileURLToPath(new URL('../../scripts/fix-declarations.mjs', import.meta.url));
const cleanScript = fileURLToPath(new URL('../../scripts/clean-dist.mjs', import.meta.url));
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

it('clean-dist.mjs removes dist (stale files of renamed sources included) and only dist, under a path with spaces and umlauts', () => {
  base = mkdtempSync(join(tmpdir(), 'pfad mit leerzeichen ö-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist', 'sub'), { recursive: true });
  copyFileSync(cleanScript, join(base, 'scripts', 'clean-dist.mjs'));
  writeFileSync(join(base, 'dist', 'sub', 'stale.d.ts'), 'export {};\n');
  writeFileSync(join(base, 'dist', 'old.js'), 'export {};\n');
  writeFileSync(join(base, 'keep.txt'), 'x');
  execFileSync(process.execPath, [join(base, 'scripts', 'clean-dist.mjs')], { encoding: 'utf8' });
  expect(existsSync(join(base, 'dist'))).toBe(false);
  expect(existsSync(join(base, 'keep.txt'))).toBe(true);
  // no dist yet (a first build): nothing to remove, no error
  execFileSync(process.execPath, [join(base, 'scripts', 'clean-dist.mjs')], { encoding: 'utf8' });
});

it('the build script cleans dist before it compiles', () => {
  const pkg = JSON.parse(
    readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8'),
  ) as { scripts: { build: string } };
  expect(pkg.scripts.build.startsWith('node scripts/clean-dist.mjs && tsc')).toBe(true);
});
