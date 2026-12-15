// Removes `dist/` before a build, so files of renamed or deleted sources cannot stay behind and be
// packed or imported by mistake. Node only (no `rm -rf`), so it works the same on Windows; the path
// comes from `fileURLToPath` (a checkout path with spaces or umlauts must work). A `dist/` that cannot
// be removed (read-only, owned by another user, in use) ends the build with one line and exit code 1,
// not with a stack trace.
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
try {
  rmSync(dist, { recursive: true, force: true });
  console.log('dist removed');
} catch (e) {
  const reason = e && typeof e === 'object' && 'code' in e ? e.code : String(e);
  console.error(`clean-dist: could not remove dist/ (permissions?): ${reason}`);
  process.exitCode = 1;
}
