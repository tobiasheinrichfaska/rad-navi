// Removes `dist/` before a build, so files of renamed or deleted sources cannot stay behind and be
// packed or imported by mistake. Node only (no `rm -rf`), so it works the same on Windows; the path
// comes from `fileURLToPath` (a checkout path with spaces or umlauts must work).
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
rmSync(dist, { recursive: true, force: true });
console.log('dist removed');
