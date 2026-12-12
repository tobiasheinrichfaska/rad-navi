// Builds the harness bundle once per run into a fresh temp directory (nothing is written into the repo).
import { makeBundleDir } from './bundle-dir.ts';
import { buildHarness } from './build.ts';

export default async function globalSetup(): Promise<void> {
  const dir = makeBundleDir();
  await buildHarness(dir);
  process.env['RAD_NAVI_E2E_BUNDLE'] = dir;
}
