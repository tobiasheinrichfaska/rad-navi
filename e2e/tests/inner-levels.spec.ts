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
  await nav.entryReady();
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
  const setups = await page.evaluate(() => window.__activitySetups);
  await page.evaluate(() => window.__app.setHidden(false));
  await expect(page.getByTestId('chat')).toBeVisible();
  // visible is not enough: the keys and the views are listened to from the effects on (wave 188, one red run in a full suite)
  await expect.poll(() => page.evaluate(() => window.__activitySetups)).toBeGreaterThan(setups);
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

// Wave 188: one rule for all of these: a later commit lies above an earlier one, in one commit a view lies above those
// it is inside of, and what was hidden together keeps its order. What a test found stands above it.
test.describe('the order of the openings, whatever opens, hides or shows the views', () => {
  const press = (page: Page, name: string) => page.getByRole('button', { name }).click();
  /** Only what is closed from now on counts. */
  const forget = (page: Page) => page.evaluate(() => void (window.__log.length = 1));

  for (const strict of ['', '&strict=1']) {
    const mode = strict && ' (StrictMode)';

    // In wave 186 what was hidden together came first, so the panel around it closed first.
    test(`a panel closed and opened again with a list and a chat in it: the chat closes first, the panel last${mode}`, async ({
      nav,
      page,
    }) => {
      await nav.goto(`keys=1&start=b/b3&levels=panel&activity=1${strict}`);
      for (const name of ['Open panel', 'Open list', 'Open chat', 'Close panel', 'Open panel'])
        await press(page, name);
      const order = ['close chat', 'close list', 'close panel'];
      for (let i = 1; i <= order.length; i++) {
        await nav.entryReady();
        await page.goBack();
        await expect.poll(() => closed(nav)).toEqual(order.slice(0, i));
      }
      await nav.expectOpen(true);
      // the same once more, and the whole page hidden and shown after that
      await forget(page);
      for (const name of ['Open panel', 'Open list', 'Open chat', 'Close panel', 'Open panel'])
        await press(page, name);
      await hideAndShow(page);
      for (let i = 1; i <= order.length; i++) {
        await page.keyboard.press('Escape');
        await expect.poll(() => closed(nav)).toEqual(order.slice(0, i));
      }
    });

    // Wave 186 took the two commits of one task for one (right in v0.2.0).
    for (const by of ['flush', 'layout', 'mount', 'host'])
      test(`the list opens the chat at once in a commit of its own (${by}): the chat closes first${mode}`, async ({
        nav,
        page,
      }) => {
        await nav.goto(`keys=1&start=b/b3&levels=quick&by=${by}${strict}`);
        if (by !== 'mount') await press(page, 'Open list');
        await expect(page.getByTestId('chat')).toBeVisible();
        await nav.entryReady();
        await page.goBack();
        await expect.poll(() => closed(nav)).toEqual(['close chat']);
        await expect(page.getByTestId('list')).toBeVisible();
        await nav.entryReady();
        await page.goBack();
        await expect.poll(() => closed(nav)).toEqual(['close chat', 'close list']);
        await nav.expectOpen(true);
      });

    // The order by the last rendering (waves 184 and 186) failed for a chat that is shown without being rendered again.
    test(`a chat that is not rendered again when it is shown, opened together with the list${mode}`, async ({
      nav,
      page,
    }) => {
      await nav.goto(`keys=1&start=b/b3&levels=kept&memo=1${strict}`);
      await press(page, 'Open both');
      await expectInnerFirst(nav, page, 'Back', true);
    });

    // Wave 187: `level.place = ++places` as `||=` survived every test of wave 186.
    test(`the chat, the list, the chat closed and opened again, the whole page hidden and shown: the chat closes first${mode}`, async ({
      nav,
      page,
    }) => {
      await nav.goto(`keys=1&start=b/b3&levels=kept&activity=1${strict}`);
      await press(page, 'Open chat');
      await press(page, 'Open list');
      await page.evaluate(() => window.__closeChat());
      await expect(page.getByTestId('chat')).toBeHidden();
      await forget(page);
      await press(page, 'Open chat');
      await hideAndShow(page);
      await expectInnerFirst(nav, page, 'Back', true);
    });

    // StrictMode takes the views of each pane off and puts them back on their own, one pane after the other.
    test(`two panes hidden and shown together: the view opened last closes first, against their order in the page${mode}`, async ({
      nav,
      page,
    }) => {
      await nav.goto(`keys=1&start=b/b3&levels=panes${strict}`);
      await press(page, 'Open chat');
      await press(page, 'Open list');
      await page.evaluate(() => window.__setPanes(false));
      await expect(page.getByTestId('chat')).toBeHidden();
      await page.evaluate(() => window.__setPanes(true));
      await expect(page.getByTestId('chat')).toBeVisible();
      await nav.entryReady();
      await page.goBack();
      await expect.poll(() => closed(nav)).toEqual(['close list']);
      await expect(page.getByTestId('chat')).toBeVisible();
    });

    // Nothing but the closing itself puts the views of the newest commit in their order here.
    test(`Esc in the same task as the opening closes the chat, not the list${mode}`, async ({
      nav,
      page,
    }) => {
      await nav.goto(`keys=1&start=b/b3&levels=quick&by=flush${strict}`);
      await nav.entryReady();
      await page.evaluate(() => {
        const open = [...document.querySelectorAll('button')].find(
          (b) => b.textContent === 'Open list',
        )!;
        open.click();
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        );
      });
      await expect.poll(() => closed(nav)).toEqual(['close chat']);
      await expect(page.getByTestId('list')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect.poll(() => closed(nav)).toEqual(['close chat', 'close list']);
      await nav.expectOpen(true);
    });

    // Wave 190: side by side in one update the later one in the page closes first, as in v0.2.0. Since wave 188 the list
    // did, because its component is younger than the dialog's and the dialog's effect runs last: as if it were around it.
    for (const by of ['mount', 'later', 'hidden'])
      test(`a list and after it a dialog, side by side, opened in one update (${by}): the dialog closes first${mode}`, async ({
        nav,
        page,
      }) => {
        await nav.goto(`keys=1&start=b/b3&levels=beside&by=${by}${strict}`);
        await press(page, 'Open both');
        const order = ['close dialog', 'close list'];
        for (let i = 1; i <= order.length; i++) {
          await expect(page.getByTestId('list')).toBeVisible();
          await nav.entryReady();
          await page.goBack();
          await expect.poll(() => closed(nav)).toEqual(order.slice(0, i));
        }
        await nav.expectOpen(true);
      });
  }

  // Wave 190: `nextCommit()` in the layout effect survived every test: only here nothing is rendered at the show and
  // nothing is closed between the two openings, so nothing else puts the list in its place before the chat comes (in
  // StrictMode the second run of its effects does).
  test('a chat hidden, a list opened beside it, the chat shown again without a render: the chat closes first', async ({
    nav,
    page,
  }) => {
    await nav.goto('keys=1&start=b/b3&levels=apart');
    await press(page, 'Show chat');
    await press(page, 'Hide chat');
    await press(page, 'Open list');
    await press(page, 'Show chat');
    await expect(page.getByTestId('chat')).toBeVisible();
    await nav.entryReady();
    await page.goBack();
    await expect.poll(() => closed(nav)).toEqual(['close chat']);
    await expect(page.getByTestId('list')).toBeVisible();
    await nav.entryReady();
    await page.goBack();
    await expect.poll(() => closed(nav)).toEqual(['close chat', 'close list']);
  });
});

// Wave 208: from the outside every Back leaves such a view open, as one that refuses does. In wave 206 the fifth one in a row
// without a touch left the app where nobody tells whose step it was, and the third one after a real Back of the user.
test.describe('one view of many stages: every Back goes one back in it, however many', () => {
  for (const [name, api, clicked] of [
    ['the steps of a script', true, false],
    ['the steps of a script, after one of the user', true, true],
    ['without the Navigation API', false, false],
  ] as const)
    test(name, async ({ nav, page }) => {
      if (!api)
        await page.addInitScript(() =>
          Object.defineProperty(window, 'navigation', { value: undefined }),
        );
      await nav.goto('keys=1&start=b/b3&levels=folders');
      const folder = page.getByTestId('folder');
      for (let depth = 1; depth <= 9; depth++) {
        await page.getByRole('button', { name: 'Deeper' }).click();
        await expect(folder).toHaveAttribute('data-depth', String(depth));
      }
      await nav.quiet(5);
      for (let depth = 8; depth >= 0; depth--) {
        if (clicked && depth === 8) await page.goBack();
        else await page.evaluate(() => void setTimeout(() => history.back()));
        await expect(folder).toHaveAttribute('data-depth', String(depth));
        await nav.quiet(5); // our step forward is over
      }
      await nav.expectOpen(true);
      await page.goBack();
      await nav.expectOpen(false);
    });
});
