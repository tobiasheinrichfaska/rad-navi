// Zones: every point of the wheel screen is in exactly one zone, fixed at pointer-down; the hub
// zone is small enough to leave the teeth for turning; a drag on the teeth turns from the first
// pixels on.
import { describe, expect, it } from 'vitest';
import {
  backgroundGearAt,
  gearTrain,
  ringRadius,
  rootRadius,
  tipRadius,
  type Gear,
} from '../../src/logic/gears.ts';
import { frictionSizes } from '../../src/logic/ring.ts';
import {
  MIN_HUB_RADIUS,
  TAP_SLOP,
  TOUCH_LIFT,
  TURN_SLOP,
  copyPoint,
  dropTarget,
  gesture,
  hubRadius,
  isHubKeyUse,
  isPrimaryPress,
  zoneAt,
  type Zone,
  type ZoneGeometry,
} from '../../src/logic/zones.ts';

const SIZES = [
  [390, 700],
  [390, 844],
  [768, 1024],
  [1280, 800],
  [320, 480],
] as const;

/** The geometry as WheelNav builds it. */
function geometryFor(width: number, height: number): ZoneGeometry {
  const { rTop, rBottom, contact, topY, bottomY } = frictionSizes(width, height);
  const cx = width / 2;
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
    width,
    height,
  };
}
const gear = (g: ZoneGeometry, name: string) => g.train.gears.find((x) => x.name === name) as Gear;
const KINDS = ['hub', 'turn', 'piece', 'none'];

describe('zones: one zone for every point', () => {
  it('a grid over several screens: every point has exactly one valid zone, the same every time', () => {
    for (const [w, h] of SIZES) {
      const g = geometryFor(w, h);
      const seen = new Set<string>();
      // beyond the drawing on every side too
      for (let x = -20; x <= w + 20; x += 7) {
        for (let y = -20; y <= h + 20; y += 7) {
          const z = zoneAt(g, x, y);
          expect(KINDS, `${w}x${h} ${x},${y}`).toContain(z.zone);
          expect(zoneAt(g, x, y)).toEqual(z);
          if (z.zone === 'hub') expect(['bottom', 'top']).toContain(z.hub);
          if (z.zone === 'piece' || z.zone === 'turn') {
            expect(['bottom', 'top', 'behind']).toContain(z.wheel);
          }
          seen.add(z.zone);
        }
      }
      // the grid sees every kind (the hubs are hit by the grid's step only at some sizes)
      for (const kind of ['turn', 'piece', 'none']) expect(seen, `${w}x${h}`).toContain(kind);
    }
  });

  it('the centre of each hub gear (where it is on the screen) is its hub, nothing else', () => {
    let checked = 0;
    for (const [w, h] of SIZES) {
      const g = geometryFor(w, h);
      for (const hub of ['bottom', 'top'] as const) {
        const c = gear(g, hub);
        // on a wide screen the upper hub stands above the top edge: then no point of it is touched
        if (c.y < 0 || c.y > h) {
          expect(zoneAt(g, c.x, c.y)).toEqual({ zone: 'none' });
          continue;
        }
        expect(zoneAt(g, c.x, c.y), `${w}x${h} ${hub}`).toEqual({ zone: 'hub', hub });
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(SIZES.length);
  });

  it('the hub is smaller than the gear root and at least the smaller of 0.95 of the root and the drawn ring (and at least the minimum of 32 px where 0.95 of the root reaches it)', () => {
    for (const [w, h] of SIZES) {
      const g = geometryFor(w, h);
      for (const hub of ['bottom', 'top'] as const) {
        const c = gear(g, hub);
        const r = hubRadius(c, g.train.module);
        expect(r, `${w}x${h} ${hub}`).toBeLessThan(rootRadius(c, g.train.module));
        expect(r).toBeGreaterThanOrEqual(
          Math.min(rootRadius(c, g.train.module) * 0.95, ringRadius(c, g.train.module)),
        );
        expect(r).toBeGreaterThan(0);
        // below that the 0.95 of the root wins and the radius is under the minimum (a root of 32 to 33.7 px)
        if (rootRadius(c, g.train.module) * 0.95 >= MIN_HUB_RADIUS) {
          expect(r).toBeGreaterThanOrEqual(MIN_HUB_RADIUS);
        }
      }
    }
  });

  it("the teeth and the body of a hub gear around the hub are never a hub, and inside the ring's hole they only turn", () => {
    for (const [w, h] of SIZES) {
      const g = geometryFor(w, h);
      for (const hub of ['bottom', 'top'] as const) {
        const c = gear(g, hub);
        const from = hubRadius(c, g.train.module) + 0.5;
        const to = tipRadius(c, g.train.module);
        for (let r = from; r <= to; r += 3) {
          for (let a = 0; a < 360; a += 15) {
            const x = c.x + r * Math.cos((a * Math.PI) / 180);
            const y = c.y + r * Math.sin((a * Math.PI) / 180);
            const z = zoneAt(g, x, y);
            // the lower gear lies inside the lower wheel's inner hole or on its first ring part:
            // either way never a hub, and never a tap zone inside the ring's hole
            expect(z.zone === 'hub', `${w}x${h} ${hub} r${r} a${a}`).toBe(false);
            if (r < (hub === 'bottom' ? g.innerBottom : g.innerTop) - 1 && z.zone !== 'none') {
              expect(z.zone, `${w}x${h} ${hub} r${r} a${a}`).toBe('turn');
            }
          }
        }
      }
    }
  });

  it('the rings are pieces, the empty middle is turn, outside the screen is none', () => {
    const g = geometryFor(390, 844);
    expect(zoneAt(g, g.cx + 5, g.contact - 30)).toEqual({ zone: 'piece', wheel: 'top' });
    expect(zoneAt(g, g.cx + 5, g.contact + 30)).toEqual({ zone: 'piece', wheel: 'bottom' });
    // the empty middle of the upper wheel, away from the hub
    expect(zoneAt(g, g.cx + g.innerTop * 0.8, g.topY)).toEqual({ zone: 'turn', wheel: 'top' });
    expect(zoneAt(g, -5, 10)).toEqual({ zone: 'none' });
    expect(zoneAt(g, 10, 900)).toEqual({ zone: 'none' });
  });

  it('beyond the wheels: a gear behind turns by itself, the bare rest turns the wheel of its half', () => {
    for (const [w, h] of SIZES) {
      const g = geometryFor(w, h);
      let behind = 0;
      let bare = 0;
      for (let x = 0; x <= w; x += 4) {
        for (let y = 0; y <= h; y += 4) {
          const free =
            Math.hypot(x - g.cx, y - g.bottomY) > g.rBottom &&
            Math.hypot(x - g.cx, y - g.topY) > g.rTop;
          if (!free) continue;
          const z = zoneAt(g, x, y);
          const hit = backgroundGearAt(g.train, x, y);
          if (hit) {
            // a hub gear is never "behind": its own zones apply
            expect(z).toEqual({ zone: 'turn', wheel: 'behind', gear: hit.name });
            behind += 1;
          } else {
            expect(z.zone).toBe('turn');
            if (z.zone === 'turn') expect(z.wheel).toBe(y < g.contact ? 'top' : 'bottom');
            bare += 1;
          }
        }
      }
      expect(behind + bare, `${w}x${h}`).toBeGreaterThan(0);
    }
  });

  it('the idler inside the upper wheel is no hub and no gear-behind zone', () => {
    const g = geometryFor(390, 844);
    const idler = gear(g, 'idler');
    const z: Zone = zoneAt(g, idler.x, idler.y);
    expect(z.zone).not.toBe('hub');
    expect(z.zone === 'turn' && z.wheel === 'behind').toBe(false);
  });
});

describe('zones: a drag on small radii turns, a hub tap stays a tap', () => {
  it('on the teeth of the lower gear a drag of 5°, 10° or 25° turns from the first pixels', () => {
    for (const [w, h] of SIZES) {
      const g = geometryFor(w, h);
      const c = gear(g, 'bottom');
      const from = hubRadius(c, g.train.module) + 0.5;
      for (const deg of [5, 10, 25]) {
        const arc = (from * deg * Math.PI) / 180;
        // the smallest radius a turn can start on is the hub's edge: even 5° there is a turn
        expect(gesture('turn', arc), `${w}x${h} ${deg}°`).toBe('active');
      }
      expect(gesture('turn', 1)).toBe('pending');
    }
  });

  it('a hub drag of 5° or 10° on the drawn ring is still a tap, 25° grabs', () => {
    const g = geometryFor(390, 844);
    const c = gear(g, 'bottom');
    const r = ringRadius(c, g.train.module);
    const arc = (deg: number) => (r * deg * Math.PI) / 180;
    expect(gesture('hub', arc(5))).toBe('pending');
    expect(gesture('hub', arc(10))).toBe('pending');
    expect(gesture('hub', arc(25))).toBe('active');
    expect(gesture('hub', TAP_SLOP)).toBe('pending');
    expect(gesture('hub', TAP_SLOP + 0.1)).toBe('active');
  });

  it('only the hub and the pieces keep the tap tolerance; the turn zone starts at about 2 px', () => {
    expect(gesture('hub', TAP_SLOP)).toBe('pending');
    expect(TURN_SLOP).toBeLessThanOrEqual(2);
    expect(gesture('turn', TURN_SLOP)).toBe('active');
    expect(gesture('piece', 5)).toBe('pending');
    expect(gesture('piece', 9)).toBe('active');
  });
});

describe('the hub zone in absolute numbers (not measured against ringRadius itself)', () => {
  // A gear of pitch radius 100 and module 2: root 100 - 2.2 = 97.8, the drawn ring 62 % of it = 60.636.
  const module = 2;
  const big: Gear = { name: 'bottom', x: 200, y: 600, teeth: 100, pitchRadius: 100 };

  it('the ring inside a gear is 62 % of its root radius', () => {
    expect(rootRadius(big, module)).toBeCloseTo(97.8, 9);
    expect(ringRadius(big, module)).toBeCloseTo(60.636, 3);
    expect(ringRadius(big, module) / rootRadius(big, module)).toBeCloseTo(0.62, 3);
    // a second gear size, so a constant offset instead of a ratio would not pass
    const small: Gear = { ...big, pitchRadius: 50 };
    expect(ringRadius(small, module)).toBeCloseTo(0.62 * 47.8, 3);
  });

  it('a hub taps and grabs up to 60.6 px from its centre, the teeth beyond turn', () => {
    const g: ZoneGeometry = {
      train: { module, gears: [big] },
      cx: 200,
      contact: 350,
      topY: 100,
      bottomY: 600,
      rBottom: 150,
      rTop: 150,
      innerTop: 50,
      innerBottom: 50,
    };
    // the floor (32 px) and the root cap (92.9 px) are not in play here: the ring decides
    expect(hubRadius(big, module)).toBeCloseTo(60.636, 3);
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const) {
      expect(zoneAt(g, 200 + dx * 60.4, 600 + dy * 60.4), `${dx},${dy} inside`).toEqual({
        zone: 'hub',
        hub: 'bottom',
      });
      expect(zoneAt(g, 200 + dx * 60.9, 600 + dy * 60.9).zone, `${dx},${dy} outside`).not.toBe(
        'hub',
      );
    }
  });
});

describe('drop targets', () => {
  const g = geometryFor(390, 844);
  const near = (name: string, dx = 0) => {
    const c = gear(g, name);
    return [c.x + dx, c.y] as const;
  };

  it('the other hub gear takes the drop on its whole area, up to the tip radius', () => {
    const top = gear(g, 'top');
    expect(dropTarget(g.train, 'bottom', ...near('top'))).toBe('top');
    expect(dropTarget(g.train, 'bottom', top.x + tipRadius(top, g.train.module) - 3, top.y)).toBe(
      'top',
    );
    expect(dropTarget(g.train, 'bottom', top.x + tipRadius(top, g.train.module) + 30, top.y)).toBe(
      undefined,
    );
    expect(dropTarget(g.train, 'top', ...near('bottom', 40))).toBe('bottom');
  });

  it('a gear dropped on its own place is no target; the idler deletes', () => {
    expect(dropTarget(g.train, 'bottom', ...near('bottom'))).toBeUndefined();
    expect(dropTarget(g.train, 'top', ...near('idler'))).toBe('delete');
    expect(dropTarget(g.train, 'bottom', ...near('idler', 10))).toBe('delete');
    const idler = gear(g, 'idler');
    expect(
      dropTarget(g.train, 'bottom', idler.x + tipRadius(idler, g.train.module) + 2, idler.y),
    ).toBe(undefined);
  });

  it('the copy rides above a finger and under a mouse', () => {
    expect(copyPoint(100, 300, 'mouse')).toEqual({ x: 100, y: 300 });
    expect(copyPoint(100, 300, 'touch')).toEqual({ x: 100, y: 300 - TOUCH_LIFT });
  });
});

describe('touch lift value', () => {
  it('is 56 px: a finger lifts the carried copy 56 px, a mouse not at all', () => {
    expect(TOUCH_LIFT).toBe(56);
    expect(copyPoint(10, 100, 'touch')).toEqual({ x: 10, y: 44 });
    expect(copyPoint(10, 100, 'pen')).toEqual({ x: 10, y: 44 });
    expect(copyPoint(10, 100, 'mouse')).toEqual({ x: 10, y: 100 });
  });
});

describe('isHubKeyUse: which key press on a hub counts as keyboard use', () => {
  it('a plain key does (Enter, Space, Tab, letters)', () => {
    for (const key of ['Enter', ' ', 'Tab', 'a', 'ArrowLeft'])
      expect(isHubKeyUse({ key }), key).toBe(true);
  });
  it('Delete and Backspace do not (they use the flag, they do not set it)', () => {
    for (const key of ['Delete', 'Backspace']) expect(isHubKeyUse({ key }), key).toBe(false);
  });
  it('the pure modifiers Shift, AltGraph and CapsLock do not', () => {
    for (const key of ['Shift', 'AltGraph', 'CapsLock'])
      expect(isHubKeyUse({ key }), key).toBe(false);
  });
  it('the Control/Alt/Meta keys carry their own flag, a combination does not count either', () => {
    expect(isHubKeyUse({ key: 'Control', ctrlKey: true })).toBe(false);
    expect(isHubKeyUse({ key: 'Alt', altKey: true })).toBe(false);
    expect(isHubKeyUse({ key: 'Meta', metaKey: true })).toBe(false);
    expect(isHubKeyUse({ key: 'c', ctrlKey: true })).toBe(false);
    expect(isHubKeyUse({ key: 'r', metaKey: true })).toBe(false);
    expect(isHubKeyUse({ key: 'x', altKey: true })).toBe(false);
    expect(isHubKeyUse({ key: 'Enter', ctrlKey: false, altKey: false, metaKey: false })).toBe(true);
  });
});

describe('isPrimaryPress', () => {
  it('mouse: primary button without Ctrl only', () => {
    expect(isPrimaryPress({ pointerType: 'mouse', button: 0 })).toBe(true);
    expect(isPrimaryPress({ pointerType: 'mouse' })).toBe(true);
    for (const button of [1, 2, 3, 4])
      expect(isPrimaryPress({ pointerType: 'mouse', button })).toBe(false);
    expect(isPrimaryPress({ pointerType: 'mouse', button: 0, ctrlKey: true })).toBe(false);
  });
  it('pen: the tip (button 0) only, not the barrel button (2), middle (1) or eraser (5); Ctrl does not matter', () => {
    expect(isPrimaryPress({ pointerType: 'pen', button: 0 })).toBe(true);
    expect(isPrimaryPress({ pointerType: 'pen' })).toBe(true);
    expect(isPrimaryPress({ pointerType: 'pen', button: 0, ctrlKey: true })).toBe(true);
    for (const button of [1, 2, 5])
      expect(isPrimaryPress({ pointerType: 'pen', button })).toBe(false);
  });
  it('touch always counts', () => {
    expect(isPrimaryPress({ pointerType: 'touch', button: 0 })).toBe(true);
    expect(isPrimaryPress({ pointerType: 'touch', button: -1, ctrlKey: true })).toBe(true);
  });
});
