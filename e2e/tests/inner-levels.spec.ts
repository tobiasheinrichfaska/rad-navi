// Two views inside an open page, one inside the other, each with its own `useInnerLevel` (harness `levels=...`). Wave
// 184: the levels were ordered by their effects, and React runs the effects of a child before those of its parent: open
// from the start, or shown again by an `<Activity>`, the outer view closed first and took the inner one with it.
import { expect, test, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

const closed = async (nav: Nav) => (await nav.log).filter((l) => l.startsWith('close '));

/** Esc or the system's Back closes the inner view, then the outer one, then the page. */
async function expectInnerFirst(nav: Nav, page: Page, how: 'Esc' | 'Back'): Promise<void> {
  await nav.entryReady();
  const close = () => (how === 'Esc' ? page.keyboard.press('Escape') : page.goBack());
  await expect(page.getByTestId('chat')).toBeVisible();
  await close();
  await expect.poll(() => closed(nav)).toEqual(['close chat']);
  await expect(page.getByTestId('chat')).toHaveCount(0);
  await expect(page.getByTestId('list')).toBeVisible();
  await nav.entryReady(); // after a Back the page's entry is put back for the next one
  await close();
  await expect.poll(() => closed(nav)).toEqual(['close chat', 'close list']);
  await nav.expectOpen(true);
  await nav.entryReady();
  await close();
  await nav.expectOpen(false);
}

test.describe('two inner levels, the one opened last closes first', () => {
  for (const how of ['Esc', 'Back'] as const) {
    test(`opened one after the other, ${how}`, async ({ nav, page }) => {
      await nav.goto('keys=1&start=b/b3&levels=1');
      await page.getByRole('button', { name: 'Open list' }).click();
      await page.getByRole('button', { name: 'Open chat' }).click();
      await expectInnerFirst(nav, page, how);
    });

    for (const strict of ['', '&strict=1']) {
      test(`both open when the page mounts${strict && ' (StrictMode)'}, ${how}`, async ({
        nav,
        page,
      }) => {
        await nav.goto(`keys=1&start=b/b3&levels=open${strict}`);
        await expectInnerFirst(nav, page, how);
      });
    }

    test(`hidden and shown again in an <Activity>, ${how}`, async ({ nav, page }) => {
      await nav.goto('keys=1&start=b/b3&levels=1&activity=1');
      await page.getByRole('button', { name: 'Open list' }).click();
      await page.getByRole('button', { name: 'Open chat' }).click();
      const before = await page.evaluate(() => window.__activityCleanups);
      await page.evaluate(() => window.__app.setHidden(true));
      await expect.poll(() => page.evaluate(() => window.__activityCleanups)).toBe(before + 1);
      await page.evaluate(() => window.__app.setHidden(false));
      await expect(page.getByTestId('chat')).toBeVisible();
      await expectInnerFirst(nav, page, how);
    });
  }
});
