import { expect, test } from './fixtures.ts';
test('ci artifact probe (temporary, will be reverted)', async ({ nav }) => {
  await nav.goto();
  expect(1).toBe(2);
});
