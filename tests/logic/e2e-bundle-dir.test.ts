import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BUNDLE_PREFIX,
  isOwnBundleDir,
  makeBundleDir,
  removeBundleDir,
} from '../../e2e/bundle-dir.ts';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('e2e bundle directory (teardown deletes only what the setup made)', () => {
  it('deletes a directory made by makeBundleDir', () => {
    const dir = makeBundleDir();
    made.push(dir);
    writeFileSync(join(dir, 'bundle.js'), 'x');
    expect(isOwnBundleDir(dir)).toBe(true);
    expect(removeBundleDir(dir)).toBe(true);
    expect(existsSync(dir)).toBe(false);
  });

  it('does not delete a foreign path, and warns', () => {
    const foreign = mkdtempSync(join(tmpdir(), 'not-ours-'));
    made.push(foreign);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(removeBundleDir(foreign)).toBe(false);
    expect(existsSync(foreign)).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('refuses the temp directory itself, a nested path, a relative path, the bare prefix and a sibling with the prefix elsewhere', () => {
    const own = makeBundleDir();
    made.push(own);
    const nested = join(own, 'inner');
    mkdirSync(nested);
    expect(isOwnBundleDir(tmpdir())).toBe(false);
    expect(isOwnBundleDir(nested)).toBe(false);
    expect(isOwnBundleDir(BUNDLE_PREFIX + 'abc')).toBe(false);
    expect(isOwnBundleDir(join(tmpdir(), BUNDLE_PREFIX))).toBe(false);
    expect(isOwnBundleDir(join(own, '..', '..', 'x'))).toBe(false);
    expect(isOwnBundleDir(own, join(own, 'elsewhere'))).toBe(false);
  });

  it('does nothing when the variable is unset', () => {
    expect(removeBundleDir(undefined)).toBe(false);
    expect(removeBundleDir('')).toBe(false);
  });
});
