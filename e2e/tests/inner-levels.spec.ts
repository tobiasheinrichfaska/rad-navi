// Two views inside an open page, one inside the other, each with its own `useInnerLevel` (harness `levels=...`). Wave
// 184: the levels were ordered by their effects, and React runs the effects of a child before those of its parent: open
// from the start, or shown again by an `<Activity>`, the outer view closed first and took the inner one with it.
// Wave 186: the number that wave 184 gave while rendering came too early for a chat kept in an `<Activity>`: React renders
// it before it is opened, so the list opened first closed first (`levels=kept`).
import { expect, test, type Nav } from './fixtures.ts';
import type { Page } from '@playwright/test';

const closed = async (nav: Nav) => (await nav.log).filter((l) => l.startsWith('close '));

/** Esc or the system's Back closes the inner view, then the outer one, then the page. */
async function expectInnerFirst(
  nav: Nav,
  page: Page,
  how: 'Esc' | 'Back',
  kept = false,
): Promise<void> {
  await nav.entryReady();
  const close = () => (how === 'Esc' ? page.keyboard.press('Escape') : page.goBack());
  await expect(page.getByTestId('chat')).toBeVisible();
  await close();
  await expect.poll(() => closed(nav)).toEqual(['close chat']);
  if (kept) await expect(page.getByTestId('chat')).toBeHidden();
  else await expect(page.getByTestId('chat')).toHaveCount(0);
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
      await hideAndShow(page);
      await expectInnerFirst(nav, page, how);
    });
  }
});

/** The whole navigation is hidden and shown again; both views were open. */
async function hideAndShow(page: Page): Promise<void> {
  const before = await page.evaluate(() => window.__activityCleanups);
  await page.evaluate(() => window.__app.setHidden(true));
  await expect.poll(() => page.evaluate(() => window.__activityCleanups)).toBe(before + 1);
  await page.evaluate(() => window.__app.setHidden(false));
  await expect(page.getByTestId('chat')).toBeVisible();
}

test.describe('a chat kept in an <Activity>, rendered before the list is opened: the view shown last closes first', () => {
  const open = (page: Page, name: string) => page.getByRole('button', { name: `Open ${name}` });

  for (const how of ['Esc', 'Back'] as const) {
    const close = (page: Page) => (how === 'Esc' ? page.keyboard.press('Escape') : page.goBack());

    for (const strict of ['', '&strict=1']) {
      const mode = strict && ' (StrictMode)';
      test(`the list, then the chat${mode}, ${how}`, async ({ nav, page }) => {
        await nav.goto(`keys=1&start=b/b3&levels=kept${strict}`);
        await open(page, 'list').click();
        await open(page, 'chat').click();
        await expectInnerFirst(nav, page, how, true);
      });

      test(`the list, then the chat, the whole page hidden and shown again${mode}, ${how}`, async ({
        nav,
        page,
      }) => {
        await nav.goto(`keys=1&start=b/b3&levels=kept&activity=1${strict}`);
        await open(page, 'list').click();
        await open(page, 'chat').click();
        await hideAndShow(page);
        await expectInnerFirst(nav, page, how, true);
      });
    }

    test(`the chat, then the list, the whole page hidden and shown again: the list closes first, ${how}`, async ({
      nav,
      page,
    }) => {
      // against the order of the rendering: only the place each view had before says it
      await nav.goto('keys=1&start=b/b3&levels=kept&activity=1');
      await open(page, 'chat').click();
      await open(page, 'list').click();
      await hideAndShow(page);
      await nav.entryReady();
      await close(page);
      await expect.poll(() => closed(nav)).toEqual(['close list']);
      await expect(page.getByTestId('chat')).toBeVisible();
      await nav.entryReady();
      await close(page);
      await expect.poll(() => closed(nav)).toEqual(['close list', 'close chat']);
      await nav.expectOpen(true);
    });

    test(`the chat alone and closed, then the list and the chat, ${how}`, async ({ nav, page }) => {
      await nav.goto('keys=1&start=b/b3&levels=kept');
      await open(page, 'chat').click();
      await close(page);
      await expect(page.getByTestId('chat')).toBeHidden();
      await nav.entryReady();
      await page.evaluate(() => (window.__log.length = 1)); // `open:b/b3` stays, `entryReady` reads it
      await open(page, 'list').click();
      await open(page, 'chat').click();
      await expectInnerFirst(nav, page, how, true);
    });

    test(`the chat alone and closed, then both at once, ${how}`, async ({ nav, page }) => {
      await nav.goto('keys=1&start=b/b3&levels=kept');
      await open(page, 'chat').click();
      await close(page);
      await expect(page.getByTestId('chat')).toBeHidden();
      await nav.entryReady();
      await page.evaluate(() => (window.__log.length = 1));
      await open(page, 'both').click();
      await expectInnerFirst(nav, page, how, true);
    });
  }
});
