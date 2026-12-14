// tsc rewrites relative `.ts`/`.tsx` imports to `.js` in the emitted JavaScript, but not in the
// declaration files; consumers would then look for `./x.tsx` next to `x.d.ts`. Rewrite them here:
// `from './x.ts'` (also `export ... from`), `import('./x.ts')` (also `import ('./x.ts')`, with
// whitespace), the side-effect `import './x.ts'`, `import x = require('./x.ts')` (all to `./x.js`;
// `.mts` to `.mjs`, `.cts` to `.cjs`) and `/// <reference path="./x.ts" />` (to `./x.d.ts`, `.mts` to
// `.d.mts`, `.cts` to `.d.cts`: a reference path needs a declaration file; its path may also be
// written without `./`). A specifier that already ends in `.d.ts`/`.d.mts`/`.d.cts` is left alone. The
// CI step "Declarations must not point at .ts/.tsx files" greps for the same set (line by line).
//
// This is a text rewrite, not a parse: import-like text inside a comment or a string literal of a
// declaration file (a doc comment that shows `from './x.ts'`) is rewritten too. That is harmless:
// declaration files carry no runtime code, and such text only ever documents a specifier.
import { existsSync, lstatSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist', import.meta.url));
let changed = 0;

// A relative specifier. 1: what comes before the quote, 2: the quote, 3: the specifier without its
// extension, 4: the extension
const RELATIVE =
  /((?:\bfrom|\bimport\s*\(|\bimport|\brequire\s*\()\s*)(['"])(\.{1,2}\/[^'"]+?)(?<!\.d)\.(tsx?|mts|cts)\2/g;
// `/// <reference path="x.ts" />`, relative or not. 1: what comes before the quote, 2: the quote,
// 3: the path without its extension, 4: the extension
const REFERENCE = /(<reference\s+path\s*=\s*)(['"])([^'"]+?)(?<!\.d)\.(tsx?|mts|cts)\2/g;

const SCRIPT = { ts: 'js', tsx: 'js', mts: 'mjs', cts: 'cjs' };
const DECLARATION = { ts: 'd.ts', tsx: 'd.ts', mts: 'd.mts', cts: 'd.cts' };

function rewrite(text) {
  return text
    .replace(
      RELATIVE,
      (_all, before, quote, spec, ext) => `${before}${quote}${spec}.${SCRIPT[ext]}${quote}`,
    )
    .replace(
      REFERENCE,
      (_all, before, quote, spec, ext) => `${before}${quote}${spec}.${DECLARATION[ext]}${quote}`,
    );
}

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const entry = lstatSync(path);
    // A symbolic link (or junction) is not followed and not rewritten: it could lead out of dist/
    // (declarations of another package would be changed) or back into it (endless recursion, ELOOP).
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walk(path);
    else if (/\.d\.[mc]?ts$/.test(name)) {
      const before = readFileSync(path, 'utf8');
      const after = rewrite(before);
      if (after !== before) {
        writeFileSync(path, after);
        changed++;
      }
    }
  }
}

if (!existsSync(root) || !statSync(root).isDirectory()) {
  console.error('fix-declarations: dist/ not found. Run "npm run build" (it compiles first).');
  process.exit(1);
}
walk(root);
console.log(`declarations rewritten: ${changed} files`);
