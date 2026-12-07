// The published package carries both licence texts (AGPLv3 comes with npm by itself; the commercial one must be listed).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('package.json files', () => {
  it('ships dist and the commercial licence', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as {
      files: string[];
    };
    expect(pkg.files).toContain('dist');
    expect(pkg.files).toContain('LICENSE_COMMERCIAL.md');
  });
});
