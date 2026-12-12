import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BUNDLE_PREFIX,
  buildInBundleDir,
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

  it('refuses the temp directory itself, a nested path, a relative path, the bare prefix, a prefixed path outside the temp directory and a sibling with the prefix elsewhere', () => {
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

  it('recognises a direct child of a root temp directory (the name is the last segment, not a slice by length)', () => {
    expect(isOwnBundleDir('/' + BUNDLE_PREFIX + 'xyz', '/')).toBe(true);
    expect(isOwnBundleDir('/' + BUNDLE_PREFIX, '/')).toBe(false);
    expect(isOwnBundleDir('/x/' + BUNDLE_PREFIX + 'xyz', '/')).toBe(false);
  });

  it('refuses a path with a NUL byte or a line break', () => {
    const own = makeBundleDir();
    made.push(own);
    expect(isOwnBundleDir(own)).toBe(true);
    for (const bad of [own + '\0', own + '\n', own + '\r', `${own}\nx`]) {
      expect(isOwnBundleDir(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it('makeBundleDir returns an absolute path even for a relative temp directory', () => {
    const relativeRoot = relative(process.cwd(), tmpdir());
    const dir = makeBundleDir(relativeRoot);
    made.push(dir);
    expect(isAbsolute(dir)).toBe(true);
    expect(existsSync(dir)).toBe(true);
    expect(isOwnBundleDir(dir)).toBe(true);
    expect(removeBundleDir(dir, relativeRoot)).toBe(true);
  });

  it('removes the directory again when the build throws, and throws the error on', async () => {
    let seen = '';
    await expect(
      buildInBundleDir(async (dir) => {
        seen = dir;
        writeFileSync(join(dir, 'partial.js'), 'x');
        throw new Error('build failed');
      }),
    ).rejects.toThrow('build failed');
    expect(seen).not.toBe('');
    expect(existsSync(seen)).toBe(false);
  });

  it('keeps the directory when the build succeeds and returns it', async () => {
    const dir = await buildInBundleDir(async (d) => writeFileSync(join(d, 'main.js'), 'x'));
    made.push(dir);
    expect(isOwnBundleDir(dir)).toBe(true);
    expect(existsSync(join(dir, 'main.js'))).toBe(true);
  });
});
