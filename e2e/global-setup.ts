// Builds the harness bundle once per run into a fresh temp directory (nothing is written into the repo).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildHarness } from './build.ts';

export default async function globalSetup(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'rad-navi-e2e-'));
  await buildHarness(dir);
  process.env['RAD_NAVI_E2E_BUNDLE'] = dir;
}
