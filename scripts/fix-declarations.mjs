// tsc rewrites relative `.ts`/`.tsx` imports to `.js` in the emitted JavaScript, but not in the
// declaration files; consumers would then look for `./x.tsx` next to `x.d.ts`. Rewrite them here:
// `from './x.ts'` (also `export ... from`), `import('./x.ts')`, the side-effect `import './x.ts'`,
// `import x = require('./x.ts')` (all to `./x.js`) and `/// <reference path="./x.ts" />` (to
// `./x.d.ts`: a reference path needs a declaration file). A specifier that already ends in `.d.ts`
// is left alone. The CI step "Declarations must not point at .ts/.tsx files" greps for the same set.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist', import.meta.url));
let changed = 0;

// 1: what comes before the quote, 2: the quote, 3: the specifier without its extension
const SPECIFIER =
  /((?:\bfrom|\bimport\(|\bimport|\brequire\(|<reference\s+path\s*=)\s*)(['"])(\.{1,2}\/[^'"]+?)(?<!\.d)\.tsx?\2/g;

function rewrite(text) {
  return text.replace(
    SPECIFIER,
    (_all, before, quote, spec) =>
      `${before}${quote}${spec}${before.includes('reference') ? '.d.ts' : '.js'}${quote}`,
  );
}

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith('.d.ts')) {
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
