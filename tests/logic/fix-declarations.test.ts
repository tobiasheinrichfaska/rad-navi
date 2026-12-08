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

function runIn(dir: string): { out: string; code: number; err: string } {
  try {
    const out = execFileSync(process.execPath, [join(dir, 'scripts', 'fix-declarations.mjs')], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { out, code: 0, err: '' };
  } catch (e) {
    const x = e as { status: number; stdout: string; stderr: string };
    return { out: x.stdout, code: x.status, err: x.stderr };
  }
}

it('fix-declarations.mjs also rewrites side-effect imports, require() and reference paths', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-more-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist'), { recursive: true });
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const decl = join(base, 'dist', 'a.d.ts');
  writeFileSync(
    decl,
    [
      '/// <reference path="./g.ts" />',
      "/// <reference path='../h.tsx' />",
      '/// <reference path="./already.d.ts" />',
      "import './side.ts';",
      'import "../side2.tsx";',
      "import x = require('./r.ts');",
      "import type { T } from './t.d.ts';", // already a declaration file: left alone
      "export * from './ok.js';",
      "import 'react';",
      '',
    ].join('\n'),
  );
  const { out, code } = runIn(base);
  expect(code).toBe(0);
  expect(out).toContain('declarations rewritten: 1 files');
  expect(readFileSync(decl, 'utf8')).toBe(
    [
      '/// <reference path="./g.d.ts" />',
      "/// <reference path='../h.d.ts' />",
      '/// <reference path="./already.d.ts" />',
      "import './side.js';",
      'import "../side2.js";',
      "import x = require('./r.js');",
      "import type { T } from './t.d.ts';",
      "export * from './ok.js';",
      "import 'react';",
      '',
    ].join('\n'),
  );
});

it('fix-declarations.mjs without dist/ prints one clear line and exits 1 (no stack trace)', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-none-'));
  mkdirSync(join(base, 'scripts'));
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const { code, err } = runIn(base);
  expect(code).toBe(1);
  expect(err.trim().split('\n')).toHaveLength(1);
  expect(err).toContain('dist/ not found');
  expect(err).not.toMatch(/ENOENT|at |node:internal/);
  // a file named dist is no dist either
  writeFileSync(join(base, 'dist'), 'x');
  expect(runIn(base).code).toBe(1);
});

it('the CI grep finds what the script rewrites and ignores what it leaves alone', () => {
  const workflow = readFileSync(
    fileURLToPath(new URL('../../.github/workflows/tests.yml', import.meta.url)),
    'utf8',
  );
  const line = /grep -rPn '([^']+)' dist/.exec(workflow);
  expect(line, 'the grep step of the workflow').not.toBeNull();
  const grep = new RegExp(line![1]!.replace(/\\x27/g, "'"));
  for (const bad of [
    "import type { X } from './b.tsx';",
    'export * from "../c.ts";',
    'type T = import("./y.ts").Y;',
    "import './side.ts';",
    'import "../side.tsx";',
    "import x = require('./r.ts');",
    '/// <reference path="./g.ts" />',
    "/// <reference path='../h.tsx' />",
  ])
    expect(grep.test(bad), bad).toBe(true);
  for (const good of [
    "import type { X } from './b.js';",
    "import 'react';",
    "import './side.js';",
    '/// <reference path="./g.d.ts" />',
    '/// <reference types="node" />',
    "export * from './sd.js';",
    "import type { T } from './t.d.ts';",
  ])
    expect(grep.test(good), good).toBe(false);
});

it('*.tgz (npm pack) is ignored by git', () => {
  const ignore = readFileSync(
    fileURLToPath(new URL('../../.gitignore', import.meta.url)),
    'utf8',
  ).split(/\r?\n/);
  expect(ignore).toContain('*.tgz');
});
