// The package stays free of app data: nothing leaves the repo, no app words in the source.
//
// The list of forbidden app words is NOT kept in the repo (it is public). It is read at run time:
//   RAD_NAVI_FORBIDDEN_WORDS       comma-separated words, or
//   RAD_NAVI_FORBIDDEN_WORDS_FILE  path of a file outside the repo, one word per line.
// Locally: RAD_NAVI_FORBIDDEN_WORDS_FILE=<path outside the repo> npm test
// Without a list (e.g. CI) the word check is skipped and reported as skipped; the generic checks
// (imports only inside src and react packages) always run. Matching is case-insensitive substring.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

function loadForbiddenWords(): string[] {
  const inline = process.env.RAD_NAVI_FORBIDDEN_WORDS ?? '';
  const file = process.env.RAD_NAVI_FORBIDDEN_WORDS_FILE;
  const fromFile = file ? readFileSync(file, 'utf8').split(/\r?\n/) : [];
  return [...inline.split(','), ...fromFile].map((w) => w.trim()).filter((w) => w !== '');
}
const forbiddenWords = loadForbiddenWords();

const root = fileURLToPath(new URL('../../src', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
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
          const depth = path.replace(/\\/g, '/').split('/src/')[1]?.split('/').length ?? 1;
          const ups = spec.split('/').filter((p) => p === '..').length;
          expect(ups, `${path}: ${spec}`).toBeLessThanOrEqual(depth - 1);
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
      : 'Wortliste nicht gesetzt: App-Wortprüfung übersprungen';
  wordCheck(wordCheckName, () => {
    const escaped = forbiddenWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const forbidden = new RegExp(escaped.join('|'), 'i');
    for (const { path, text } of sources) {
      expect(forbidden.exec(text)?.[0], path).toBeUndefined();
    }
  });
});
