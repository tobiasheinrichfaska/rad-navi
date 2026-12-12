// Builds the harness bundle once per run into a fresh temp directory (nothing is written into the repo).
// When the build throws, the directory is removed again.
import { buildInBundleDir } from './bundle-dir.ts';
import { buildHarness } from './build.ts';

export default async function globalSetup(): Promise<void> {
  process.env['RAD_NAVI_E2E_BUNDLE'] = await buildInBundleDir(buildHarness);
}
