// Gaps found by the mutation test of audit wave 81: every test passes on the original and fails on a
// hand-applied mutant of the rule named in its title (the mutant is named in a comment). No clocks,
// no randomness.
import { describe, expect, it } from 'vitest';
import { backgroundGearAt, gearTrain, tipRadius, type Gear } from '../../src/logic/gears.ts';
import { frictionSizes } from '../../src/logic/ring.ts';
import { fitLabel } from '../../src/logic/shortcuts.ts';
import { zoneAt, type ZoneGeometry } from '../../src/logic/zones.ts';

describe('zones.ts zoneAt: a drawing without a size has no outside', () => {
  const geometry = (extra: { width?: number; height?: number }): ZoneGeometry => {
    const { rTop, rBottom, contact, topY, bottomY } = frictionSizes(390, 700);
    const cx = 195;
    return {
      train: gearTrain({ x: cx, y: bottomY }, { x: cx, y: topY }),
      cx,
      contact,
      topY,
      bottomY,
      rTop,
      rBottom,
      innerTop: rTop * 0.42,
      innerBottom: rBottom * 0.42,
      ...extra,
    };
  };

  it('without `height` a point above or below the screen is in a zone, with it it is in none (`g.height !== undefined &&` as `true &&`)', () => {
    expect(zoneAt(geometry({}), 150, -5)).toEqual({ zone: 'turn', wheel: 'top' });
    expect(zoneAt(geometry({}), 150, 5000)).toEqual({ zone: 'turn', wheel: 'bottom' });
    // control: the same points with the size given are outside
    expect(zoneAt(geometry({ width: 390, height: 700 }), 150, -5)).toEqual({ zone: 'none' });
    expect(zoneAt(geometry({ width: 390, height: 700 }), 150, 5000)).toEqual({ zone: 'none' });
  });

  it('without `width` a point left or right of the screen is in a zone (`g.width !== undefined &&` as `true &&`)', () => {
    expect(zoneAt(geometry({}), -5, 300)).toEqual({ zone: 'piece', wheel: 'top' });
    expect(zoneAt(geometry({}), 5000, 300)).toEqual({ zone: 'turn', wheel: 'top' });
    expect(zoneAt(geometry({ width: 390, height: 700 }), -5, 300)).toEqual({ zone: 'none' });
    expect(zoneAt(geometry({ width: 390, height: 700 }), 5000, 300)).toEqual({ zone: 'none' });
  });
});

describe('shortcuts.ts fitLabel: the rest of the short way', () => {
  it('a name that fits at the smallest size is kept whole at that size (`total <= budget`)', () => {
    // five letters of 0.58 em (2.9 em) are 23.2 px at 8 px, the width of 100 px leaves lots of room;
    // the base size 6 is under the smallest size 8, so the size is 8 and not a cut
    expect(fitLabel('Hello', 100, 6, 8)).toEqual({ text: 'Hello', size: 8 });
  });

  it('a single letter is kept, not cut to an ellipsis, even when it is wider than the room (`letters.length <= 1`)', () => {
    // a CJK letter is 1.02 em, 8.16 px at 8 px, over the width of 4.5 px; a cut would leave `字…`, which is wider still
    expect(fitLabel('字', 4.5, 12)).toEqual({ text: '字', size: 8 });
    // control: a narrow letter fits the budget of 56.25 units by itself (`total <= budget`), also kept
    expect(fitLabel('i', 4.5, 12)).toEqual({ text: 'i', size: 8 });
  });
});

describe('gears.ts backgroundGearAt: the hubs are not background gears, the tip belongs to the gear', () => {
  // The hub gears stand at x = 0, the idler's distances are exact (checked below).
  const train = gearTrain({ x: 0, y: 400 }, { x: 0, y: 100 });
  const gearNamed = (name: string) => train.gears.find((g) => g.name === name) as Gear;

  it('a point inside a hub gear that no other gear covers gives none (filter on `bottom` and `top` as `true`)', () => {
    const top = gearNamed('top');
    const bottom = gearNamed('bottom');
    const topTip = tipRadius(top, train.module);
    const bottomTip = tipRadius(bottom, train.module);
    expect(backgroundGearAt(train, top.x, top.y)).toBeUndefined();
    expect(backgroundGearAt(train, top.x + topTip * 0.9, top.y)).toBeUndefined();
    // the compound gear covers the middle of the lower hub; straight below it nothing does
    expect(backgroundGearAt(train, bottom.x, bottom.y + bottomTip * 0.9)).toBeUndefined();
    // control: the same hub's middle is covered by the compound gear, which is a background gear
    expect(backgroundGearAt(train, bottom.x, bottom.y)?.name).toBe('compoundLarge');
  });

  it('a point exactly on the tip radius belongs to the gear (`<=` not `<`), one beyond it does not', () => {
    const idler = gearNamed('idler');
    const tip = tipRadius(idler, train.module);
    // the premise: the distance is exactly the tip radius, no rounding in between
    expect(Math.hypot(idler.x + tip - idler.x, 0)).toBe(tip);
    expect(backgroundGearAt(train, idler.x + tip, idler.y)?.name).toBe('idler');
    expect(backgroundGearAt(train, idler.x + tip + 0.01, idler.y)).toBeUndefined();
  });
});
