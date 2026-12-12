import { removeBundleDir } from './bundle-dir.ts';

export default function globalTeardown(): void {
  removeBundleDir(process.env['RAD_NAVI_E2E_BUNDLE']);
}
