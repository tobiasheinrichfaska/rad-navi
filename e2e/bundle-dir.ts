// The temp directory of the harness bundle: created by global-setup, removed by global-teardown.
// Shared so that the teardown only ever deletes what the setup could have made.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

export const BUNDLE_PREFIX = 'rad-navi-e2e-';

/** A fresh directory `<tmpdir>/rad-navi-e2e-XXXXXX`. */
export function makeBundleDir(): string {
  return mkdtempSync(join(tmpdir(), BUNDLE_PREFIX));
}

/** True for an absolute path that is a direct child of the temp directory with the setup's prefix. */
export function isOwnBundleDir(path: string, tempRoot: string = tmpdir()): boolean {
  if (!isAbsolute(path)) return false;
  const resolved = resolve(path);
  const name = resolved.slice(dirname(resolved).length + 1);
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
