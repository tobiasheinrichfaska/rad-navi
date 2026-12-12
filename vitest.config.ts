import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    environment: 'node',
    pool: 'forks',
    globals: true,
    unstubGlobals: true, // a `vi.stubGlobal` never leaks into the next test of a worker
    restoreMocks: true, // nor does a `vi.spyOn` (no test relies on a spy surviving its test)
    testTimeout: 60000, // the zone grids are exhaustive and take up to ~15 s on a slow machine
  },
});
