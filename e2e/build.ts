// Bundles the harness (esbuild) into a directory: index.html + main.js. No dev server needed:
// the tests serve these files from a fake origin through Playwright's request routing.
import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export async function buildHarness(outDir: string) {
  await mkdir(outDir, { recursive: true });
  await build({
    entryPoints: [join(here, 'harness', 'main.tsx')],
    outfile: join(outDir, 'main.js'),
    bundle: true,
    format: 'esm',
    jsx: 'automatic',
    target: 'es2022',
    // React's development build by default: it reports what the production build hides (two children
    // with the same key, a bad prop), and the fixtures fail a test on any console error or warning.
    // RAD_NAVI_E2E_NODE_ENV=production tests the minified build instead.
    define: {
      'process.env.NODE_ENV': JSON.stringify(process.env['RAD_NAVI_E2E_NODE_ENV'] ?? 'development'),
    },
    logLevel: 'warning',
  });
  await copyFile(join(here, 'harness', 'index.html'), join(outDir, 'index.html'));
}
