import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { escapeRegExp } from '../escape-regexp.ts';
import * as api from '../../src/index.ts';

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

// Documentation to export (wave 113). The tests above read `src/index.ts` as text, so removing an
// export there also removes it from their list and they stay green; the other tests import from
// `src/ui/*` directly. This block starts from the documents: what they promise must be exported by
// `import * as api from 'src/index.ts'`, as a value that exists at run time or, for a type (which has
// no run-time trace), as a `type` name that `src/index.ts` still exports.
describe('what the documents name is exported by src/index.ts', () => {
  const typeNames = new Set<string>();
  for (const m of indexSrc.replace(/\/\/.*$/gm, '').matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1]!.split(',')) {
      const t = part.trim();
      if (/^type\s+/.test(t))
        typeNames.add(
          t
            .replace(/^type\s+/, '')
            .split(/\s+as\s+/)
            .pop()!
            .trim(),
        );
    }
  }
  const values = new Set(Object.keys(api));
  const isExport = (n: string): boolean => values.has(n) || typeNames.has(n);

  // Tokens of the "New" column that are no export: props and texts of `WheelNav`, members of types,
  // `Step.type` literals, and file names. Each is checked to be documented, and none may be an export.
  const NOT_EXPORTS = new Set(
    (
      'tree pages pageFor fullHeight startArea startNode jumpTarget onOpenChange onStep onPage ' +
      'status extraAction label onActivate ownGestureSelector texts navigateTo canLeave badge ' +
      'keyboardEscape keyboardArrows node type ring group page ts innerLevels wheelDrawing zone ' +
      'release onPointerCancel onLostPointerCapture onIdle startPage initial shortcuts ' +
      'onShortcutsChange shortcutsStorageKey shortcutFor shortcutAssign shortcutEmpty ' +
      'shortcutDelete rememberKey rememberStorage jumpToTargetNamed shortcutAssigned ' +
      'shortcutRemoved shortcutRemovedFrom badged'
    ).split(' '),
  );

  const documented = new Set<string>();
  let column = -1;
  for (const line of mapping.split('\n')) {
    if (!line.startsWith('|')) {
      column = -1;
      continue;
    }
    const cells = line
      .replace(/\\\|/g, '\u0001')
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    const header = cells.indexOf('New');
    if (header >= 0) {
      column = header;
      continue;
    }
    if (column < 0 || /^[-\s]+$/.test(cells[0] ?? '')) continue;
    for (const m of (cells[column] ?? '').matchAll(/`([^`]+)`/g)) {
      for (const t of m[1]!.split(/[^\w]+/)) if (t) documented.add(t);
    }
  }

  it('reads the names of the New column', () => {
    expect(documented.size).toBeGreaterThan(150);
    expect(values.size).toBeGreaterThan(100);
    expect(typeNames.size).toBeGreaterThan(30);
  });

  it('has every documented new name as an export of src/index.ts', () => {
    const missing = [...documented].filter((n) => !NOT_EXPORTS.has(n) && !isExport(n));
    expect(missing).toEqual([]);
  });

  it('keeps the list of non-exports honest: none is an export, each is still documented', () => {
    expect([...NOT_EXPORTS].filter((n) => isExport(n))).toEqual([]);
    expect([...NOT_EXPORTS].filter((n) => !documented.has(n))).toEqual([]);
  });

  // The functions and components the README tells an app to import work at run time too.
  it('has every name the README imports from the package', () => {
    const readme = readFileSync(new URL('README.md', root), 'utf8');
    const imported: string[] = [];
    for (const m of readme.matchAll(/import\s*\{([^}]*)\}\s*from\s*'rad-navi'/g)) {
      for (const part of m[1]!.split(',')) {
        const name = part.trim().replace(/^type\s+/, '');
        if (name) imported.push(name);
      }
    }
    expect(imported).toContain('WheelNav');
    expect(imported.filter((n) => !isExport(n))).toEqual([]);
  });

  it('is not vacuous: values are found at run time, a vanished name is caught', () => {
    expect(typeof api.WheelNav).toBe('function');
    expect(typeof api.MiniWheel).toBe('function');
    expect(typeof api.useShortcuts).toBe('function');
    expect(typeof api.useBackGesture).toBe('function');
    expect(typeof api.useNavigateTo).toBe('function');
    expect(isExport('noSuchExportAnywhere')).toBe(false);
    expect(isExport('NavNode')).toBe(true);
  });
});
