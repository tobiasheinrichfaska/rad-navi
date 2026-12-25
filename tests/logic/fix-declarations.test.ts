import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it, type TestContext } from 'vitest';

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

it('fix-declarations.mjs does not follow a symbolic link out of dist', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-link-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist', 'sub'), { recursive: true });
  mkdirSync(join(base, 'outside'));
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const inside = join(base, 'dist', 'sub', 'a.d.ts');
  const outside = join(base, 'outside', 'foreign.d.ts');
  const text = "export * from './x.ts';\n";
  writeFileSync(inside, text);
  writeFileSync(outside, text);
  // a link to a directory outside dist (a 'junction' on Windows, the type is ignored elsewhere)
  symlinkSync(join(base, 'outside'), join(base, 'dist', 'linked'), 'junction');
  const out = execFileSync(process.execPath, [join(base, 'scripts', 'fix-declarations.mjs')], {
    encoding: 'utf8',
  });
  expect(out).toContain('declarations rewritten: 1 files');
  expect(readFileSync(inside, 'utf8')).toBe("export * from './x.js';\n"); // the control: a normal file is rewritten
  expect(readFileSync(outside, 'utf8')).toBe(text); // the file behind the link is untouched
});

it('fix-declarations.mjs survives a symbolic link back into dist (no ELOOP crash)', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-loop-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist', 'sub'), { recursive: true });
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const decl = join(base, 'dist', 'sub', 'a.d.ts');
  writeFileSync(decl, "export * from './x.tsx';\n");
  symlinkSync(join(base, 'dist'), join(base, 'dist', 'sub', 'loop'), 'junction');
  const out = execFileSync(process.execPath, [join(base, 'scripts', 'fix-declarations.mjs')], {
    encoding: 'utf8',
  });
  expect(out).toContain('declarations rewritten: 1 files');
  expect(readFileSync(decl, 'utf8')).toBe("export * from './x.js';\n");
});

it('fix-declarations.mjs does not follow a symbolic link to a declaration file outside dist either', (ctx: TestContext) => {
  // wave 87: the guard `entry.isSymbolicLink()` is not dead. A link to a directory is never walked anyway
  // (`lstatSync` does not call it a directory), but a link NAMED like a declaration file looks like a file
  // and `readFileSync` / `writeFileSync` would follow it and change the file outside dist/.
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-filelink-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist'), { recursive: true });
  mkdirSync(join(base, 'outside'));
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const inside = join(base, 'dist', 'a.d.ts');
  const target = join(base, 'outside', 'foreign.d.ts');
  const link = join(base, 'dist', 'x.d.ts');
  const text = "export * from './x.ts';\n";
  writeFileSync(inside, text);
  writeFileSync(target, text);
  try {
    symlinkSync(target, link, 'file');
  } catch (e) {
    // Windows without the right to create symbolic links: only this case cannot be set up (the others use
    // junctions, which need no right), so only this one is skipped, and only here
    if ((e as NodeJS.ErrnoException).code === 'EPERM') return ctx.skip();
    throw e;
  }
  const out = execFileSync(process.execPath, [join(base, 'scripts', 'fix-declarations.mjs')], {
    encoding: 'utf8',
  });
  expect(out).toContain('declarations rewritten: 1 files');
  expect(readFileSync(inside, 'utf8')).toBe("export * from './x.js';\n"); // the control
  expect(readFileSync(target, 'utf8')).toBe(text); // the file behind the link is untouched
  expect(lstatSync(link).isSymbolicLink()).toBe(true); // and the link is still a link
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

// Audit wave 91 (B-1): a dist/ that cannot be removed ended in a raw EACCES stack trace. It must be one
// clear line and exit code 1. A read-only dist/ is set up by the owner of the test run; as root (where
// permissions do not stop `rmSync`) the script runs as the user `nobody` (uid 65534) instead. Only where
// neither works (Windows, no right to switch the user) the test is skipped, and the probe below says so.
it('clean-dist.mjs: a dist that cannot be removed gives one clear line and exit code 1, not a stack trace', (ctx) => {
  if (process.platform === 'win32') return ctx.skip();
  base = mkdtempSync(join(tmpdir(), 'ciq-clean-ro-'));
  const dist = join(base, 'dist');
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(dist, 'sub'), { recursive: true });
  copyFileSync(cleanScript, join(base, 'scripts', 'clean-dist.mjs'));
  writeFileSync(join(dist, 'sub', 'a.d.ts'), 'export {};\n');
  writeFileSync(join(dist, 'old.js'), 'export {};\n');
  const asRoot = process.getuid?.() === 0;
  const who = asRoot ? { uid: 65534, gid: 65534 } : {};
  const restore = () => {
    chmodSync(join(dist, 'sub'), 0o755);
    chmodSync(dist, 0o755);
  };
  try {
    if (asRoot) {
      // the user `nobody` must be able to reach the script and the node binary
      chmodSync(base, 0o755);
      chmodSync(join(base, 'scripts'), 0o755);
      chmodSync(join(base, 'scripts', 'clean-dist.mjs'), 0o644); // the copy has the mode of a checkout, 600 with `umask 077`
    }
    chmodSync(join(dist, 'sub'), 0o555);
    chmodSync(dist, 0o555);
    // probe: can that user create a file in dist/ anyway? Then the set-up does not work here: skip
    const probe = spawnSync(
      process.execPath,
      ['-e', "require('fs').writeFileSync(process.argv[1] + '/probe', '')", dist],
      { encoding: 'utf8', ...who },
    );
    if (probe.error || probe.status === 0) return ctx.skip();
    const run = spawnSync(process.execPath, [join(base, 'scripts', 'clean-dist.mjs')], {
      encoding: 'utf8',
      ...who,
    });
    expect(run.error).toBeUndefined();
    expect(run.status).toBe(1);
    expect(run.stdout).not.toContain('dist removed');
    // one line, no stack trace
    const lines = run.stderr.trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^clean-dist: could not remove dist\/ \(permissions\?\): E[A-Z]+$/);
    expect(existsSync(join(dist, 'old.js'))).toBe(true); // dist/ is still there, nothing was removed
  } finally {
    restore();
  }
});

it('clean-dist.mjs: a foreign file in dist is removed, and a dist that is a symbolic link is replaced, not followed', (ctx) => {
  base = mkdtempSync(join(tmpdir(), 'ciq-clean-more-'));
  mkdirSync(join(base, 'scripts'));
  copyFileSync(cleanScript, join(base, 'scripts', 'clean-dist.mjs'));
  mkdirSync(join(base, 'dist'));
  writeFileSync(join(base, 'dist', 'foreign.txt'), 'not ours');
  execFileSync(process.execPath, [join(base, 'scripts', 'clean-dist.mjs')], { encoding: 'utf8' });
  expect(existsSync(join(base, 'dist'))).toBe(false);
  // dist as a link to a directory elsewhere: the link goes, the directory behind it stays
  mkdirSync(join(base, 'elsewhere'));
  writeFileSync(join(base, 'elsewhere', 'keep.txt'), 'x');
  try {
    symlinkSync(join(base, 'elsewhere'), join(base, 'dist'), 'junction');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EPERM') return ctx.skip();
    throw e;
  }
  execFileSync(process.execPath, [join(base, 'scripts', 'clean-dist.mjs')], { encoding: 'utf8' });
  expect(existsSync(join(base, 'dist'))).toBe(false);
  expect(existsSync(join(base, 'elsewhere', 'keep.txt'))).toBe(true);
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
  // a file named dist is no dist either: the same one clear line, not the ENOTDIR stack trace of
  // `readdirSync` (wave 162: `|| !statSync(root).isDirectory()` removed was green, only the code was checked)
  writeFileSync(join(base, 'dist'), 'x');
  const file = runIn(base);
  expect(file.code).toBe(1);
  expect(file.err.trim().split('\n')).toHaveLength(1);
  expect(file.err).toContain('dist/ not found');
  expect(file.err).not.toMatch(/ENOTDIR|at |node:internal/);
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
    "type T = import ('./y.ts').Y;", // whitespace before the parenthesis
    "import x = require ('./r.ts');",
    "export * from './m.mts';",
    "export * from './c.cts';",
    '/// <reference path="g.ts" />', // without ./
    "/// <reference path = 'g.tsx'/>",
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
    "import type { T } from './t.d.mts';",
    "export * from './m.mjs';",
    '/// <reference path="g.d.ts" />',
    '/// <reference path="./g.d.cts" />',
  ])
    expect(grep.test(good), good).toBe(false);
});

// The step itself, run as the CI runs it (bash -e): extract its `run:` script and execute it in a
// directory with and without dist/, with a clean and a bad declaration, and with a grep that fails.
function ciStep(): string {
  const workflow = readFileSync(
    fileURLToPath(new URL('../../.github/workflows/tests.yml', import.meta.url)),
    'utf8',
  );
  const lines = workflow.split(/\r?\n/);
  const at = lines.findIndex((l) => l.includes('name: Declarations must not point at'));
  expect(at, 'the step in the workflow').toBeGreaterThan(-1);
  const run = lines.findIndex((l, i) => i > at && /^\s+run: \|\s*$/.test(l));
  const indent = /^(\s*)/.exec(lines[run + 1]!)![1]!.length;
  const body: string[] = [];
  for (let i = run + 1; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.trim() !== '' && !l.startsWith(' '.repeat(indent))) break;
    body.push(l.slice(indent));
  }
  return body.join('\n');
}

const hasBash = (() => {
  const r = spawnSync('bash', ['-c', 'echo x | grep -P x'], { encoding: 'utf8' });
  return r.status === 0;
})();

function runStep(dir: string, path = process.env['PATH'] ?? ''): number {
  return (
    spawnSync('bash', ['-e', '-c', ciStep()], { cwd: dir, env: { ...process.env, PATH: path } })
      .status ?? -1
  );
}

it('the CI step is not a bare `! grep` (a missing dist or a failing grep must fail it)', () => {
  const step = ciStep();
  expect(step).not.toMatch(/^\s*!\s*grep/m);
  expect(step).toMatch(/test -d dist/);
  // exit 2 of grep (an error) is handled apart from exit 1 (nothing found)
  expect(step).toMatch(/-ne 1/);
});

it.skipIf(!hasBash)(
  'the CI step fails without dist/, on a bad declaration and on a failing grep',
  () => {
    base = mkdtempSync(join(tmpdir(), 'ciq-step-'));
    // no dist: the old `! grep` passed here (grep exits 2, `!` makes it 0)
    expect(runStep(base)).not.toBe(0);
    // a file named dist is no dist either
    writeFileSync(join(base, 'dist'), 'x');
    expect(runStep(base)).not.toBe(0);
    rmSync(join(base, 'dist'));
    mkdirSync(join(base, 'dist'));
    writeFileSync(join(base, 'dist', 'a.d.ts'), "export * from './ok.js';\nimport './t.d.ts';\n");
    expect(runStep(base)).toBe(0);
    writeFileSync(join(base, 'dist', 'b.d.ts'), "export * from './bad.tsx';\n");
    expect(runStep(base)).not.toBe(0);
    rmSync(join(base, 'dist', 'b.d.ts'));
    expect(runStep(base)).toBe(0);
    // a grep that fails (exit 2) fails the step, it is not read as "nothing found"
    const bin = join(base, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'grep'), '#!/bin/sh\nexit 2\n');
    chmodSync(join(bin, 'grep'), 0o755);
    expect(runStep(base, `${bin}:${process.env['PATH'] ?? ''}`)).not.toBe(0);
  },
);

it('fix-declarations.mjs: whitespace before the parenthesis, .mts/.cts and bare reference paths', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-edge-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist'), { recursive: true });
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const decl = join(base, 'dist', 'a.d.ts');
  writeFileSync(
    decl,
    [
      "export type A = import ('./x.ts').A;",
      "export type B = import(  './x.tsx'  ).B;",
      "import y = require ('./y.cts');",
      "export * from './m.mts';",
      'export * from "../c.cts";',
      "/// <reference path='x.ts'/>",
      '/// <reference path = "sub/y.mts" />',
      '/// <reference path="z.cts" />',
      // untouched: declaration files, already compiled, bare packages
      "export * from './d.d.mts';",
      "export * from './d.d.cts';",
      "export * from './done.mjs';",
      '/// <reference path="k.d.ts" />',
      "import 'pkg/file.ts';",
      '/// <reference types="node" />',
      '',
    ].join('\n'),
  );
  expect(runIn(base).code).toBe(0);
  expect(readFileSync(decl, 'utf8')).toBe(
    [
      "export type A = import ('./x.js').A;",
      "export type B = import(  './x.js'  ).B;",
      "import y = require ('./y.cjs');",
      "export * from './m.mjs';",
      'export * from "../c.cjs";',
      "/// <reference path='x.d.ts'/>",
      '/// <reference path = "sub/y.d.mts" />',
      '/// <reference path="z.d.cts" />',
      "export * from './d.d.mts';",
      "export * from './d.d.cts';",
      "export * from './done.mjs';",
      '/// <reference path="k.d.ts" />',
      "import 'pkg/file.ts';",
      '/// <reference types="node" />',
      '',
    ].join('\n'),
  );
});

// Wave 176 (mutant: the lookbehind `(?<!\.d)` as `(?<!d)` in `RELATIVE` or in `REFERENCE`, green before): only
// `.d.ts` marks a declaration file, a module whose name merely ends in the letter d (`bad.ts`) is rewritten.
it('fix-declarations.mjs also rewrites a specifier and a reference path whose file name ends in the letter d', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-letter-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist'), { recursive: true });
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const decl = join(base, 'dist', 'a.d.ts');
  writeFileSync(decl, '/// <reference path="./bad.ts" />\nexport * from \'./bad.ts\';\n');
  expect(runIn(base).code).toBe(0);
  expect(readFileSync(decl, 'utf8')).toBe(
    '/// <reference path="./bad.d.ts" />\nexport * from \'./bad.js\';\n',
  );
});

it('fix-declarations.mjs also rewrites import-like text in comments and strings (documented, harmless)', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-comment-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist'), { recursive: true });
  const source = readFileSync(script, 'utf8');
  expect(source).toMatch(/comment or a string literal/);
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const decl = join(base, 'dist', 'a.d.ts');
  writeFileSync(
    decl,
    "/** Use `from './x.ts'` here. */\nexport declare const s = \"from './y.tsx'\";\n",
  );
  expect(runIn(base).code).toBe(0);
  expect(readFileSync(decl, 'utf8')).toBe(
    "/** Use `from './x.js'` here. */\nexport declare const s = \"from './y.js'\";\n",
  );
});

it('*.tgz (npm pack) is ignored by git', () => {
  const ignore = readFileSync(
    fileURLToPath(new URL('../../.gitignore', import.meta.url)),
    'utf8',
  ).split(/\r?\n/);
  expect(ignore).toContain('*.tgz');
});

it('fix-declarations.mjs processes .d.mts and .d.cts files too, not only .d.ts (and leaves other files alone)', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-ext-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist', 'sub'), { recursive: true });
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const bad = "export * from './x.ts';\n";
  const fixed = "export * from './x.js';\n";
  for (const name of ['m.d.mts', 'c.d.cts', 'sub/n.d.mts', 'sub/d.d.cts', 'a.d.ts']) {
    writeFileSync(join(base, 'dist', name), bad);
  }
  // not a declaration file: stays as it is (a source map, a plain script that quotes such a line)
  writeFileSync(join(base, 'dist', 'notes.txt'), bad);
  writeFileSync(join(base, 'dist', 'x.js'), bad);
  expect(runIn(base).code).toBe(0);
  for (const name of ['m.d.mts', 'c.d.cts', 'sub/n.d.mts', 'sub/d.d.cts', 'a.d.ts']) {
    expect(readFileSync(join(base, 'dist', name), 'utf8'), name).toBe(fixed);
  }
  expect(readFileSync(join(base, 'dist', 'notes.txt'), 'utf8')).toBe(bad);
  expect(readFileSync(join(base, 'dist', 'x.js'), 'utf8')).toBe(bad);
});

// Wave 162 (mutant: `if (after !== before)` as `if (true)` in `walk`, green in every test before: the script
// wrote the unchanged files too and counted them, "declarations rewritten: 32 files" instead of 19, with the
// same dist/ hash): a declaration file that needs no change is neither written nor counted.
it('fix-declarations.mjs counts and writes only the files it changed (a clean .d.ts keeps its modification time)', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-count-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist', 'sub'), { recursive: true });
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const bad = join(base, 'dist', 'bad.d.ts');
  const clean = join(base, 'dist', 'sub', 'clean.d.ts');
  const cleanMts = join(base, 'dist', 'clean.d.mts');
  writeFileSync(bad, "export * from './x.ts';\n");
  for (const path of [clean, cleanMts]) {
    writeFileSync(path, "export * from './x.js';\nexport type T = number;\n");
    utimesSync(path, 1_000_000_000, 1_000_000_000); // 2001: a write now would show
  }
  const before = [clean, cleanMts].map((path) => statSync(path).mtimeMs);
  const { out, code } = runIn(base);
  expect(code).toBe(0);
  expect(out.trim()).toBe('declarations rewritten: 1 files');
  expect([clean, cleanMts].map((path) => statSync(path).mtimeMs)).toEqual(before);
  expect(readFileSync(bad, 'utf8')).toBe("export * from './x.js';\n");
  // a second run has nothing left to do: 0 files
  expect(runIn(base).out.trim()).toBe('declarations rewritten: 0 files');
});

// Wave 162 (mutant: the `$` removed from `/\.d\.[mc]?ts$/` in `walk`, green before): a file whose name only
// CONTAINS `.d.ts` (a source map `x.d.ts.map`, a backup `x.d.ts.bak`) is not a declaration file and stays as it is.
it('fix-declarations.mjs leaves files alone whose name merely contains .d.ts (x.d.ts.map, x.d.ts.bak)', () => {
  base = mkdtempSync(join(tmpdir(), 'ciq-decl-suffix-'));
  mkdirSync(join(base, 'scripts'));
  mkdirSync(join(base, 'dist'), { recursive: true });
  copyFileSync(script, join(base, 'scripts', 'fix-declarations.mjs'));
  const bad = "export * from './x.ts';\n";
  for (const name of ['x.d.ts.map', 'x.d.ts.bak', 'y.d.mts.map', 'z.d.cts.old']) {
    writeFileSync(join(base, 'dist', name), bad);
  }
  writeFileSync(join(base, 'dist', 'a.d.ts'), bad); // the control: a real declaration file is rewritten
  const { out, code } = runIn(base);
  expect(code).toBe(0);
  expect(out.trim()).toBe('declarations rewritten: 1 files');
  for (const name of ['x.d.ts.map', 'x.d.ts.bak', 'y.d.mts.map', 'z.d.cts.old']) {
    expect(readFileSync(join(base, 'dist', name), 'utf8'), name).toBe(bad);
  }
  expect(readFileSync(join(base, 'dist', 'a.d.ts'), 'utf8')).toBe("export * from './x.js';\n");
});
