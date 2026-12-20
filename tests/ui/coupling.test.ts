// The package stays free of app data: nothing leaves the repo, no app words in the source.
//
// The list of forbidden app words is NOT kept in the repo (it is public). It is read at run time:
//   RAD_NAVI_FORBIDDEN_WORDS       comma-separated words, or
//   RAD_NAVI_FORBIDDEN_WORDS_FILE  path of a file outside the repo, one word per line.
// Locally: RAD_NAVI_FORBIDDEN_WORDS_FILE=<path outside the repo> npm test
// A variable that is set but unusable (empty string, only commas, empty or unreadable file) fails the run loudly.
// Without a list (nothing set, e.g. CI) the word check is skipped and reported as skipped; the generic checks
// (imports only inside src and react packages) always run. The word check covers `src/` and also the
// docs and tests around it (README, CLAUDE.md, CONTRIBUTING.md, SECURITY.md, FEATURES_REQUIRED.md, docs/, manual_tests/, tests/, e2e/; not this file). Matching is case-insensitive substring.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { escapeRegExp } from '../escape-regexp.ts';

/**
 * Reads the word list. A set but unusable file (unreadable, or without a single word) fails the run
 * clearly instead of silently skipping the check; messages name the variable only, never a path or a
 * word.
 */
function loadForbiddenWords(
  env: Record<string, string | undefined> = process.env,
  read: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): string[] {
  const inline = env['RAD_NAVI_FORBIDDEN_WORDS'];
  const file = env['RAD_NAVI_FORBIDDEN_WORDS_FILE'];
  // A variable that is set but yields no word (an empty string, ",", blanks) is as unusable as an
  // empty file: a CI step that passes an unset secret on would otherwise switch the check off
  // silently. Not set at all means no list (the check is skipped).
  const words = (text: string) =>
    text
      .split(',')
      .map((w) => w.trim())
      .filter((w) => w !== '');
  if (inline !== undefined && words(inline).length === 0)
    throw new Error('RAD_NAVI_FORBIDDEN_WORDS is set but holds no word');
  if (file === '') throw new Error('RAD_NAVI_FORBIDDEN_WORDS_FILE is set but empty');
  let fromFile: string[] = [];
  if (file !== undefined) {
    let text: string;
    try {
      text = read(file);
    } catch {
      throw new Error('RAD_NAVI_FORBIDDEN_WORDS_FILE is set but the file cannot be read');
    }
    fromFile = text
      .split(/\r?\n/)
      .map((w) => w.trim())
      .filter((w) => w !== '');
    if (fromFile.length === 0)
      throw new Error('RAD_NAVI_FORBIDDEN_WORDS_FILE is set but the file holds no word');
  }
  return [...words(inline ?? ''), ...fromFile];
}
const forbiddenWords = loadForbiddenWords();

const root = fileURLToPath(new URL('../../src', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
}
/**
 * How many `..` a relative import in `file` may have: as many as the file is deep below `srcRoot`
 * (never out of `src`). Measured from the known `src` root, not by searching the path for `/src/`:
 * a checkout whose own path contains `/src/` (e.g. `~/src/rad-navi`) must not confuse it.
 */
function maxUps(srcRoot: string, file: string): number {
  return relative(srcRoot, file).split(sep).length - 1;
}
const repo = fileURLToPath(new URL('../..', import.meta.url));
const self = fileURLToPath(import.meta.url);
/** Text files outside `src/` that are public too: the docs, the manual tests and the tests themselves. */
function surroundings(): string[] {
  const skip = new Set(['node_modules', '.output', 'dist']);
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? skip.has(e.name)
          ? []
          : walk(join(dir, e.name))
        : /\.(md|ts|tsx|mjs|json|html|yml)$/.test(e.name)
          ? [join(dir, e.name)]
          : [],
    );
  return [
    ...['README.md', 'CLAUDE.md', 'CONTRIBUTING.md', 'SECURITY.md', 'FEATURES_REQUIRED.md'].map(
      (f) => join(repo, f),
    ),
    ...['docs', 'manual_tests', 'tests', 'e2e'].flatMap((d) => walk(join(repo, d))),
  ].filter((p) => p !== self);
}
const sources = files(root).map((path) => ({
  path,
  text: readFileSync(path, 'utf8'),
}));

describe('src coupling', () => {
  it('finds the sources', () => {
    expect(sources.length).toBeGreaterThan(10);
  });

  it('imports only relative paths inside src and react packages', () => {
    for (const { path, text } of sources) {
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
        const spec = m[1] ?? '';
        if (spec.startsWith('.')) {
          // never climb out of src: at most as many `..` as the file is deep
          const ups = spec.split('/').filter((p) => p === '..').length;
          expect(ups, `${path}: ${spec}`).toBeLessThanOrEqual(maxUps(root, path));
        } else {
          expect(['react', 'react-dom'], `${path}: ${spec}`).toContain(spec.split('/')[0]);
        }
      }
    }
  });

  const wordCheck = forbiddenWords.length > 0 ? it : it.skip;
  const wordCheckName =
    forbiddenWords.length > 0
      ? 'contains no app words'
      : 'no word list set: the app word check is skipped';
  wordCheck(wordCheckName, () => {
    const escaped = forbiddenWords.map(escapeRegExp);
    const forbidden = new RegExp(escaped.join('|'), 'i');
    for (const { path, text } of sources) {
      // only the file name is reported, never the matching word
      expect(forbidden.test(text), path).toBe(false);
    }
  });

  wordCheck(
    forbiddenWords.length > 0
      ? 'the docs (README, CLAUDE.md, CONTRIBUTING.md, SECURITY.md, FEATURES_REQUIRED.md, docs/), manual tests, tests and e2e contain no app words'
      : 'no word list set: the app word check of the docs and tests is skipped',
    () => {
      const escaped = forbiddenWords.map(escapeRegExp);
      const forbidden = new RegExp(escaped.join('|'), 'i');
      const others = surroundings();
      expect(others.length).toBeGreaterThan(20); // the walk really found them
      for (const path of others) {
        // only the file name is reported, never the matching word
        expect(forbidden.test(readFileSync(path, 'utf8')), path).toBe(false);
      }
    },
  );
});

describe('import depth', () => {
  it('is measured from the src root, also when the checkout path contains /src/', () => {
    const srcRoot = join(sep, 'home', 'me', 'src', 'work', 'rad-navi', 'src');
    expect(maxUps(srcRoot, join(srcRoot, 'index.ts'))).toBe(0);
    expect(maxUps(srcRoot, join(srcRoot, 'ui', 'WheelNav.tsx'))).toBe(1);
    expect(maxUps(srcRoot, join(srcRoot, 'a', 'b', 'c.ts'))).toBe(2);
    // the real sources: a file at the top of src may not climb at all
    expect(maxUps(root, join(root, 'index.ts'))).toBe(0);
  });
});

describe('word list loading', () => {
  it('an empty or blank word-list file fails clearly, naming neither path nor word', () => {
    for (const text of ['', '\n', '  \r\n \n']) {
      const run = () =>
        loadForbiddenWords({ RAD_NAVI_FORBIDDEN_WORDS_FILE: '/secret/list' }, () => text);
      expect(run).toThrow('RAD_NAVI_FORBIDDEN_WORDS_FILE is set but the file holds no word');
      expect(run).not.toThrow(/secret/);
    }
  });

  it('an empty file fails even when inline words are given', () => {
    expect(() =>
      loadForbiddenWords(
        { RAD_NAVI_FORBIDDEN_WORDS: 'x', RAD_NAVI_FORBIDDEN_WORDS_FILE: '/p' },
        () => '',
      ),
    ).toThrow(/holds no word/);
  });

  it('an empty file path fails clearly (a variable that is set but empty)', () => {
    const run = () => loadForbiddenWords({ RAD_NAVI_FORBIDDEN_WORDS_FILE: '' }, () => 'never read');
    expect(run).toThrow('RAD_NAVI_FORBIDDEN_WORDS_FILE is set but empty');
    // also next to a usable inline list: the broken variable is not ignored
    expect(() =>
      loadForbiddenWords(
        { RAD_NAVI_FORBIDDEN_WORDS: 'x', RAD_NAVI_FORBIDDEN_WORDS_FILE: '' },
        () => 'never read',
      ),
    ).toThrow(/is set but empty/);
  });

  it('an inline list without a word fails clearly (empty, blanks, only commas)', () => {
    for (const list of ['', '  ', ',', ' , ,, ']) {
      const run = () => loadForbiddenWords({ RAD_NAVI_FORBIDDEN_WORDS: list });
      expect(run).toThrow('RAD_NAVI_FORBIDDEN_WORDS is set but holds no word');
    }
    // with a usable file next to it the unusable inline list still fails
    expect(() =>
      loadForbiddenWords(
        { RAD_NAVI_FORBIDDEN_WORDS: ',', RAD_NAVI_FORBIDDEN_WORDS_FILE: '/p' },
        () => 'c',
      ),
    ).toThrow(/holds no word/);
  });

  it('an unreadable file fails clearly without the path', () => {
    const run = () =>
      loadForbiddenWords({ RAD_NAVI_FORBIDDEN_WORDS_FILE: '/secret/list' }, () => {
        throw new Error('ENOENT /secret/list');
      });
    expect(run).toThrow('RAD_NAVI_FORBIDDEN_WORDS_FILE is set but the file cannot be read');
    expect(run).not.toThrow(/secret/);
  });

  it('reads words from the file and the inline list; nothing set means no words', () => {
    expect(
      loadForbiddenWords(
        { RAD_NAVI_FORBIDDEN_WORDS: 'a, b', RAD_NAVI_FORBIDDEN_WORDS_FILE: '/p' },
        () => 'c\n\nd\r\n',
      ),
    ).toEqual(['a', 'b', 'c', 'd']);
    expect(loadForbiddenWords({}, () => 'never read')).toEqual([]);
  });
});
