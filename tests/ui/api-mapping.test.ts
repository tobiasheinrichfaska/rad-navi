import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { escapeRegExp } from '../escape-regexp.ts';

const root = new URL('../../', import.meta.url);
const indexSrc = readFileSync(new URL('src/index.ts', root), 'utf8');
const mapping = readFileSync(new URL('docs/api-mapping.md', root), 'utf8');

/** Every name exported by src/index.ts (values and types). */
function exportedNames(src: string): string[] {
  const names: string[] = [];
  const blocks = src.replace(/\/\/.*$/gm, '').matchAll(/export\s*\{([^}]*)\}/g);
  for (const m of blocks) {
    for (const part of m[1]!.split(',')) {
      const name = part
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)
        .pop()!
        .trim();
      if (name) names.push(name);
    }
  }
  return names;
}

describe('docs/api-mapping.md', () => {
  const names = exportedNames(indexSrc);

  it('finds the exports of src/index.ts', () => {
    expect(names.length).toBeGreaterThan(100);
  });

  /** Names that appear as inline code (`Name`, `Name(...)`, `a / b`) or table cell, not in prose. */
  const codeTokens = new Set<string>();
  for (const m of mapping.matchAll(/`([^`]+)`/g)) {
    for (const t of m[1]!.split(/[^\w]+/)) if (t) codeTokens.add(t);
  }

  it('mentions every exported name as a whole word', () => {
    const missing = names.filter(
      (n) => !new RegExp(`(?<![\\w])${escapeRegExp(n)}(?![\\w])`).test(mapping),
    );
    expect(missing).toEqual([]);
  });

  it('lists every exported name in backticks, not only in prose', () => {
    const prose = names.filter((n) => !codeTokens.has(n));
    expect(prose).toEqual([]);
  });

  // A pipe inside a table cell (even in backticks) must be written `\|`, otherwise the row grows an
  // extra column: every row of a table has as many columns as its header.
  it('has the same number of columns in every row of a table', () => {
    const bad: string[] = [];
    let columns = -1;
    for (const line of mapping.split('\n')) {
      if (!line.startsWith('|')) {
        columns = -1;
        continue;
      }
      const count = line.replace(/\\\|/g, '').split('|').length - 2;
      if (columns < 0) columns = count;
      else if (count !== columns) bad.push(line);
    }
    expect(bad).toEqual([]);
  });

  // Reverse direction: what the document promises as "New" must still exist.
  //
  // Checked: every backtick token in the "New" column of every table. A token passes when it is
  //   - an export of src/index.ts, or
  //   - a member that is still declared in src (`name:` / `name?:` as property, parameter or
  //     field, e.g. the `WheelNav` props, `WheelTexts` entries, `GripWheel.zone`), or
  //   - a string literal used in src (`'ring'`, `'group'`, `'page'` of `Step.type`), or
  //   - the name of a source file (`innerLevels`), or a file extension (`ts`).
  // Limit: the member and literal rules only prove that the word is declared somewhere in src, not
  // that it belongs to the type the row names (a renamed prop would pass while another type still
  // has a member of that name). Exported names are checked exactly. The "Old" column and the
  // "Meaning" column are free text and are not checked.
  describe('every documented new name still exists', () => {
    const srcDir = fileURLToPath(new URL('src/', root));
    const srcFiles = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? srcFiles(`${dir}${e.name}/`) : [`${dir}${e.name}`],
      );
    const files = srcFiles(srcDir);
    const srcText = files.map((f) => readFileSync(f, 'utf8')).join('\n');
    const fileBases = new Set(
      files.map((f) =>
        f
          .split('/')
          .pop()!
          .replace(/\.[^.]+$/, ''),
      ),
    );
    const exported = new Set(names);

    function newColumnTokens(): { token: string; line: string }[] {
      const found: { token: string; line: string }[] = [];
      let col = -1;
      for (const line of mapping.split('\n')) {
        if (!line.startsWith('|')) {
          col = -1;
          continue;
        }
        const cells = line
          .replace(/\\\|/g, '\u0001')
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());
        const header = cells.indexOf('New');
        if (header >= 0) {
          col = header;
          continue;
        }
        if (col < 0 || /^[-\s]+$/.test(cells[0] ?? '')) continue;
        for (const m of (cells[col] ?? '').matchAll(/`([^`]+)`/g)) {
          for (const token of m[1]!.split(/[^\w]+/)) if (token) found.push({ token, line });
        }
      }
      return found;
    }

    const declared = (t: string): boolean =>
      exported.has(t) ||
      ['ts', 'tsx'].includes(t) ||
      fileBases.has(t) ||
      new RegExp(`(?<![\\w])${escapeRegExp(t)}\\??\\s*:`).test(srcText) ||
      srcText.includes(`'${t}'`);

    it('reads the New column of the tables', () => {
      expect(newColumnTokens().length).toBeGreaterThan(150);
    });

    it('finds each of them in src', () => {
      const gone = newColumnTokens()
        .filter(({ token }) => !declared(token))
        .map(({ token }) => token);
      expect([...new Set(gone)]).toEqual([]);
    });

    it('is not vacuous: a vanished name would be caught', () => {
      expect(declared('noSuchExportAnywhere')).toBe(false);
      expect(declared('WheelNav')).toBe(true);
    });
  });
});
