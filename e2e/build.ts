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
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  });
  await copyFile(join(here, 'harness', 'index.html'), join(outDir, 'index.html'));
}
