// planPosition: where the wheel stands after `goTo`. Regression (audit wave 18): the route to the root
// ring has no `t`; a stale place remembered from an earlier visit to a container replaced the open page's
// position. The behaviour in the browser is in e2e/tests/navigate-to.spec.ts.
import { describe, expect, it } from 'vitest';
import { planPosition } from '../../src/ui/position.ts';

describe('planPosition', () => {
  it("the plan's own t always wins", () => {
    expect(planPosition(3, [1], 0, 1)).toBe(3);
    expect(planPosition(3, [1], 0, 0)).toBe(3);
  });

  it('no t, coming up from a deeper ring: the remembered place of the target ring', () => {
    expect(planPosition(undefined, [2, 5], 0, 1)).toBe(2);
    expect(planPosition(undefined, [], 0, 1)).toBeUndefined();
  });

  it('no t, a target ring other than the root: the place of that ring, not of the first one', () => {
    expect(planPosition(undefined, [2, 5], 1, 2)).toBe(5);
    expect(planPosition(undefined, [2], 1, 2)).toBeUndefined();
    expect(planPosition(undefined, [2, 5], 1, 1)).toBeUndefined();
  });

  it('no t, the target ring is shown already: the wheel stays, a stale place is not used', () => {
    expect(planPosition(undefined, [2], 0, 0)).toBeUndefined();
  });
});
