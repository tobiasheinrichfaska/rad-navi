// Browser tests (E2E) of the wheel navigation: `npm run e2e`. Not part of `npm test`.
// The browser: Playwright's own Chromium, or the one at PLAYWRIGHT_CHROMIUM_PATH.
import { defineConfig } from '@playwright/test';

const executablePath = process.env['PLAYWRIGHT_CHROMIUM_PATH'];

export default defineConfig({
  testDir: './e2e/tests',
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  outputDir: './e2e/.output',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  retries: 0,
  forbidOnly: !!process.env['CI'],
  reporter: [['list']],
  use: {
    // in CI a failed test leaves a trace and a screenshot in e2e/.output (the workflow uploads it);
    // locally nothing is recorded
    trace: process.env['CI'] ? 'retain-on-failure' : 'off',
    screenshot: process.env['CI'] ? 'only-on-failure' : 'off',
    video: 'off',
    viewport: { width: 390, height: 700 },
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
