import { rmSync } from 'node:fs';

export default function globalTeardown(): void {
  const dir = process.env['RAD_NAVI_E2E_BUNDLE'];
  if (dir) rmSync(dir, { recursive: true, force: true });
}
