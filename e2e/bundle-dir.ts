// The temp directory of the harness bundle: created by global-setup, removed by global-teardown.
// Shared so that the teardown only ever deletes what the setup could have made.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

export const BUNDLE_PREFIX = 'rad-navi-e2e-';

/** A fresh directory `<tmpdir>/rad-navi-e2e-XXXXXX`, always as an absolute path (a relative TMPDIR would give a relative one). */
export function makeBundleDir(tempRoot: string = tmpdir()): string {
  return resolve(mkdtempSync(join(tempRoot, BUNDLE_PREFIX)));
}

/**
 * Makes the bundle directory and runs `build` in it. When the build throws, the directory is removed
 * again (nothing stays behind in the temp directory) and the error is thrown on.
 */
export async function buildInBundleDir(
  build: (dir: string) => Promise<void>,
  tempRoot: string = tmpdir(),
): Promise<string> {
  const dir = makeBundleDir(tempRoot);
  try {
    await build(dir);
  } catch (error) {
    removeBundleDir(dir, tempRoot);
    throw error;
  }
  return dir;
}

/** True for an absolute path that is a direct child of the temp directory with the setup's prefix. */
export function isOwnBundleDir(path: string, tempRoot: string = tmpdir()): boolean {
  if (!isAbsolute(path) || /[\0\r\n]/.test(path)) return false;
  const resolved = resolve(path);
  const name = basename(resolved);
  return (
    dirname(resolved) === resolve(tempRoot) &&
    name.startsWith(BUNDLE_PREFIX) &&
    name.length > BUNDLE_PREFIX.length
  );
}

/** Removes the directory when it is one the setup made; otherwise deletes nothing and warns. Returns whether it deleted. */
export function removeBundleDir(path: string | undefined, tempRoot: string = tmpdir()): boolean {
  if (!path) return false;
  if (!isOwnBundleDir(path, tempRoot)) {
    console.warn(
      `rad-navi e2e: not deleting "${path}" (not a ${BUNDLE_PREFIX}* directory under the temp directory)`,
    );
    return false;
  }
  rmSync(path, { recursive: true, force: true });
  return true;
}
