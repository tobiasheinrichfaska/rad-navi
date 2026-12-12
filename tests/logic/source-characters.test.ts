import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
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

/**
 * The tracked documentation, config and script files (git ls-files, without the lock file, which is
 * generated). There is no exception list: an emoji example that needs a joiner is written as `U+...`
 * code points, never as the raw sequence.
 */
function otherTrackedFiles(): string[] {
  return execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((f) => /\.(?:md|mjs|ya?ml|json|html|css)$/.test(f) && f !== 'package-lock.json')
    .map((f) => join(root, f));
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

  it('the tracked .md, .mjs, .yml, .json and .html files hold none either (no raw zero-width joiner in the notes)', () => {
    const all = otherTrackedFiles();
    expect(all.length).toBeGreaterThan(15);
    expect(all.some((p) => p.endsWith('CLAUDE.md'))).toBe(true);
    expect(all.some((p) => p.endsWith('index.html'))).toBe(true);
    expect(all.flatMap((path) => findings(path, INVISIBLE))).toEqual([]);
  });

  it('src/logic/text.ts also has no raw combining marks: every range boundary is an escape', () => {
    const path = join(root, 'src/logic/text.ts');
    expect(findings(path, MARKS)).toEqual([]);
    // and none of its code lines (outside comments) holds a non-ASCII character at all
    const code = readFileSync(path, 'utf8')
      .split('\n')
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => !/^\s*(?:\/\*\*|\*|\/\/)/.test(line))
      .map(({ line, number }) => ({ number, code: line.replace(/\s\/\/\s.*$/, '') }))
      .filter(({ code: text }) => /[^\x00-\x7F]/.test(text))
      .map(({ number }) => `src/logic/text.ts:${number}`);
    expect(code).toEqual([]);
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
