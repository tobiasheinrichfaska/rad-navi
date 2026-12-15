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

describe('package.json metadata', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
    repository?: { type?: string; url?: string };
    bugs?: { url?: string };
    homepage?: string;
    version?: string;
    author?: unknown;
    keywords?: unknown;
  };
  it('points at the public repository (repository, bugs, homepage)', () => {
    expect(pkg.repository).toEqual({
      type: 'git',
      url: 'git+https://github.com/tobiasheinrichfaska/rad-navi.git',
    });
    expect(pkg.bugs?.url).toBe('https://github.com/tobiasheinrichfaska/rad-navi/issues');
    expect(pkg.homepage).toBe('https://github.com/tobiasheinrichfaska/rad-navi#readme');
  });
  it('carries no author field, only neutral keywords, and keeps the tag version', () => {
    expect(pkg.author).toBeUndefined();
    expect(pkg.keywords).toEqual(['react', 'navigation', 'wheel', 'swipe', 'svg']);
    // main is ahead of the tag on purpose; the version changes only with Tobias' tag decision
    expect(pkg.version).toBe('0.2.0');
  });
});

describe('README install references (wave 93)', () => {
  it('every `#v<version>` install reference names the same tag', () => {
    // The install line, the npm 12 command and the three yarn commands each carry the tag. At a release they are
    // changed together (CLAUDE.md, "Release state and README"); one left behind would install another version.
    const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
    const tags = [...readme.matchAll(/#v(\d+\.\d+\.\d+)\b/g)].map((m) => m[1]);
    expect(tags.length).toBeGreaterThan(0);
    expect([...new Set(tags)]).toHaveLength(1);
  });
});
