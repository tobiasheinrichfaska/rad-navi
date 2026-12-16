import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guard against invisible and direction-changing characters in the source (the "Trojan Source"
// pattern): a range boundary or a test string that is a raw U+200B or U+202E cannot be told from
// nothing in a review. Such characters are written as `\u` escapes, with a comment naming them.
// Raw combining marks (Mn, Mc, Me) stay allowed outside `src/logic/text.ts`, because the words of
// the tests that need them are written in their own script.

const root = fileURLToPath(new URL('../../', import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.(?:ts|tsx|mts)$/.test(e.name))
    .map((e) => join(e.parentPath, e.name))
    .filter((p) => !p.includes('node_modules') && !p.includes(`${join(root, 'e2e')}/.output`));
}

const OTHER_FILE = /\.(?:md|mjs|ya?ml|json|html|css)$/;
/** Not walked without git: dependencies, build and test output (git would not list them either). */
const NOT_WALKED = new Set(['node_modules', 'dist', '.git', 'test-results', 'playwright-report']);

/** The same files a checkout without `.git` (an unpacked archive) has: a walk of the directory tree. */
function walkOtherFiles(dir: string, from = dir): string[] {
  return readdirSync(from, { withFileTypes: true }).flatMap((e) => {
    const path = join(from, e.name);
    const rel = relative(dir, path).split('\\').join('/');
    if (e.isDirectory())
      return NOT_WALKED.has(e.name) || rel === 'e2e/.output' ? [] : walkOtherFiles(dir, path);
    return e.isFile() && OTHER_FILE.test(e.name) && rel !== 'package-lock.json' ? [path] : [];
  });
}

/**
 * The documentation, config and script files (without the lock file, which is generated): the files
 * git tracks; without a `.git` directory, or when `git ls-files` fails (not installed, a repository
 * owned by someone else), a walk of the tree instead, so an unpacked archive is guarded as well.
 * There is no exception list: an emoji example that needs a joiner is written as `U+...` code points,
 * never as the raw sequence.
 */
function otherFiles(dir: string = root): string[] {
  if (existsSync(join(dir, '.git'))) {
    try {
      // The ceiling keeps git from walking up out of `dir`: a directory with an empty `.git` inside
      // a temporary directory that lies in some other repository (`TMPDIR` set to a path in a checkout)
      // would otherwise list that repository's files instead of failing (wave 70).
      return execFileSync('git', ['ls-files', '-z'], {
        cwd: dir,
        encoding: 'utf8',
        stdio: 'pipe',
        env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(dir) },
      })
        .split('\0')
        .filter((f) => OTHER_FILE.test(f) && f !== 'package-lock.json')
        .map((f) => join(dir, f));
    } catch {
      // fall through to the walk
    }
  }
  return walkOtherFiles(dir);
}

/** Where `pattern` matches in `text`, as `file:line U+XXXX` (the character itself is never printed). */
function findings(path: string, pattern: RegExp): string[] {
  const found: string[] = [];
  readFileSync(path, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      for (const match of line.matchAll(pattern)) {
        const code = (match[0].codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');
        found.push(`${relative(root, path)}:${index + 1} U+${code}`);
      }
    });
  return found;
}

/** Line numbers of the code lines (outside comment lines and trailing `//` comments) with a non-ASCII character. */
function nonAsciiCodeLines(text: string): number[] {
  return text
    .split(/\r?\n/)
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => !/^\s*(?:\/\*\*|\*|\/\/)/.test(line))
    .map(({ line, number }) => ({ number, code: line.replace(/\s\/\/\s.*$/, '') }))
    .filter(({ code }) => /[^\x00-\x7F]/.test(code))
    .map(({ number }) => number);
}

// control characters other than tab, line feed and carriage return; format characters (zero-width
// space and joiners, direction marks and overrides, isolates, word joiner, BOM, soft hyphen);
// unassigned, private use and line/paragraph separators
const INVISIBLE = /(?![\t\n\r])[\p{Cc}\p{Cf}\p{Cn}\p{Co}\p{Zl}\p{Zp}]/gu;
const MARKS = /[\p{Mn}\p{Mc}\p{Me}]/gu;

describe('the source holds no invisible characters', () => {
  it('src, tests and e2e write zero-width, direction, control, unassigned, private-use and line/paragraph separator characters as escapes', () => {
    const all = ['src', 'tests', 'e2e'].flatMap(sourceFiles);
    expect(all.length).toBeGreaterThan(50);
    expect(all.flatMap((path) => findings(path, INVISIBLE))).toEqual([]);
  });

  it('the .md, .mjs, .yml, .json and .html files hold none either (no raw zero-width joiner in the notes)', () => {
    const all = otherFiles();
    expect(all.length).toBeGreaterThan(15);
    expect(all.some((p) => p.endsWith('CLAUDE.md'))).toBe(true);
    expect(all.some((p) => p.endsWith('index.html'))).toBe(true);
    expect(all.flatMap((path) => findings(path, INVISIBLE))).toEqual([]);
  });

  it('without git (an unpacked archive) the same guard walks the tree and still catches a raw zero-width space', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rad-navi-chars-'));
    try {
      mkdirSync(join(dir, 'docs'));
      mkdirSync(join(dir, 'node_modules/x'), { recursive: true });
      mkdirSync(join(dir, 'e2e/.output'), { recursive: true });
      // every directory name the walk leaves out (at any depth), each with a raw zero-width space in a
      // file it would read; `.git` only nested, a top-level one would make this a checkout
      for (const skipped of NOT_WALKED) {
        mkdirSync(join(dir, 'pkg', skipped), { recursive: true });
        writeFileSync(join(dir, 'pkg', skipped, 'bad.md'), String.fromCodePoint(0x200b));
        if (skipped !== '.git') {
          mkdirSync(join(dir, skipped), { recursive: true });
          writeFileSync(join(dir, skipped, 'bad.md'), String.fromCodePoint(0x200b));
        }
      }
      writeFileSync(join(dir, 'README.md'), 'clean\n');
      writeFileSync(join(dir, 'package-lock.json'), `{"a":"${String.fromCodePoint(0x200b)}"}`);
      writeFileSync(join(dir, 'node_modules/x/bad.json'), `"${String.fromCodePoint(0x200b)}"`);
      writeFileSync(join(dir, 'e2e/.output/bad.md'), String.fromCodePoint(0x200b));
      expect(existsSync(join(dir, '.git'))).toBe(false);
      expect(otherFiles(dir).map((p) => relative(dir, p))).toEqual(['README.md']);
      expect(otherFiles(dir).flatMap((path) => findings(path, INVISIBLE))).toEqual([]);
      // the character in a doc: red, with the file and line, never the character itself
      writeFileSync(join(dir, 'docs/notes.md'), `fine\nbad ${String.fromCodePoint(0x200b)} here\n`);
      const found = otherFiles(dir).flatMap((path) => findings(path, INVISIBLE));
      expect(found).toHaveLength(1); // paths are shown relative to the repo root, here outside it
      expect(found[0]?.split('\\').join('/')).toMatch(/\/docs\/notes\.md:2 U\+200B$/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a directory with a .git that is not a repository falls back to the walk too; the walk finds what git tracks', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rad-navi-chars-'));
    try {
      mkdirSync(join(dir, '.git')); // looks like a checkout, but `git ls-files` fails
      writeFileSync(join(dir, 'a.md'), 'x\n');
      expect(otherFiles(dir).map((p) => relative(dir, p))).toEqual(['a.md']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    // in this checkout the walk lists at least every file git tracks
    const walked = new Set(walkOtherFiles(root));
    for (const tracked of otherFiles()) expect(walked.has(tracked), tracked).toBe(true);
  });

  it('src/logic/text.ts also has no raw combining marks: every range boundary is an escape', () => {
    const path = join(root, 'src/logic/text.ts');
    expect(findings(path, MARKS)).toEqual([]);
    // and none of its code lines (outside comments) holds a non-ASCII character at all
    expect(
      nonAsciiCodeLines(readFileSync(path, 'utf8')).map((n) => `src/logic/text.ts:${n}`),
    ).toEqual([]);
  });

  it('the code line check does not depend on the line ending (a checkout with CRLF line endings)', () => {
    // wave 97: `.` does not match `\r`, so with CRLF the trailing `// comment` of a code line was not cut
    // off and the test failed on a checkout that git had converted (`core.autocrlf`)
    const lines = [
      'const a = 1; // \u00e4',
      '// \u00e4',
      ' * \u00e4',
      'const b = "\u00e4";',
      'const c = 2; // x',
    ];
    expect(nonAsciiCodeLines(lines.join('\n'))).toEqual([4]);
    expect(nonAsciiCodeLines(lines.join('\r\n'))).toEqual([4]);
    expect(nonAsciiCodeLines(lines.join('\r\n') + '\r\n')).toEqual([4]);
  });

  it('finds what it looks for (a raw BOM, a zero-width space, a right-to-left override)', () => {
    for (const code of [0xfeff, 0x200b, 0x202e, 0x2066, 0x2060, 0x061c, 0x200d]) {
      expect(`a${String.fromCodePoint(code)}b`.match(INVISIBLE), code.toString(16)).not.toBeNull();
    }
    expect('a\tb\r\n'.match(INVISIBLE)).toBeNull();
  });

  it('also finds unassigned, private-use, line and paragraph separator code points, and combining marks', () => {
    // U+0378 and U+0530 are unassigned (Cn), U+E000 private use (Co), U+2028 Zl, U+2029 Zp
    for (const code of [0x0378, 0x0530, 0xe000, 0x2028, 0x2029]) {
      expect(`a${String.fromCodePoint(code)}b`.match(INVISIBLE), code.toString(16)).not.toBeNull();
    }
    expect('é'.match(MARKS)).not.toBeNull();
  });
});
