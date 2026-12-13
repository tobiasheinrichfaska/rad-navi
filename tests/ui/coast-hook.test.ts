// The flick of a wheel (wave 77): `useGrip` (`onPointerMove` / `onPointerUp`) together with the real
// `usePosition` (`glide`, `coast`), with React's hooks replaced by a tiny runner, a fake window and a fake
// `requestAnimationFrame` on a clock the test owns (no wall clock, no timers). The mutants of
// `src/ui/position.ts` that survived tsc, vitest and the whole e2e suite are named at the test that kills
// them: the 100 ms window of the samples, the speed limit and the direction of the run-on, the first frame,
// the rest that ends the run-on with a glide onto `snap`, the unit of the threshold between settling and
// running on (`w`, radians per page), and the centre of the wheel where the angle jumps.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Ref = { current: unknown };
const runner = {
  refs: [] as Ref[],
  states: [] as unknown[],
  effects: [] as Array<{ fn: () => void | (() => void); cleanup?: (() => void) | void }>,
  ri: 0,
  si: 0,
  ei: 0,
};

vi.mock('react', () => ({
  useRef: (initial: unknown) => {
    const i = runner.ri++;
    return (runner.refs[i] ??= { current: initial });
  },
  useState: (initial: unknown) => {
    const i = runner.si++;
    if (!(i in runner.states)) runner.states[i] = initial;
    return [
      runner.states[i],
      (v: unknown) => {
        runner.states[i] = v;
      },
    ];
  },
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void | (() => void)) => {
    const i = runner.ei++;
    if (runner.effects[i]) return;
    runner.effects[i] = { fn };
    runner.effects[i]!.cleanup = fn();
  },
  useMemo: (fn: () => unknown) => fn(),
}));

import { useGrip, usePosition, type GripWheel } from '../../src/ui/position.ts';
import { layoutOf, pageWidth, positionForTurn, TOP } from '../../src/logic/ring.ts';
import { momentum } from '../../src/logic/wheel.ts';
import { areaNode, distributor } from '../../src/logic/tree.ts';
import { smallTree } from '../logic/fixtures.ts';

let frames: Map<number, (time: number) => void>;
let nextId: number;
let clock: number;
beforeEach(() => {
  runner.refs = [];
  runner.states = [];
  runner.effects = [];
  frames = new Map();
  nextId = 1;
  clock = 0;
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('requestAnimationFrame', (cb: (time: number) => void) => {
    frames.set(nextId, cb);
    return nextId++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id);
  });
});
afterEach(() => {
  for (const e of runner.effects) if (typeof e.cleanup === 'function') e.cleanup();
  vi.unstubAllGlobals();
});

/** Runs the pending frames `n` times, 16 ms apart on the test's own clock. */
function tick(n: number) {
  for (let i = 0; i < n; i++) {
    clock += 16;
    const due = [...frames.entries()];
    frames.clear();
    for (const [, cb] of due) cb(clock);
  }
}

const CX = 100;
const CY = 100;
const R = 60;
/** The snap of the tests: never where the wheel is (a quarter beyond the whole page). */
const snap = (t: number) => Math.floor(t) + 0.25;

function setup(layoutTree = smallTree(), initial?: number, zone: 'turn' | 'piece' = 'turn') {
  runner.refs = [];
  runner.states = [];
  runner.effects = [];
  const layout = layoutOf(layoutTree);
  const wheel: GripWheel = { cx: CX, cy: CY, placement: TOP, zone, snap, tap: vi.fn() };
  const render = () => {
    runner.ri = 0;
    runner.si = 0;
    runner.ei = 0;
    const position = initial === undefined ? usePosition(false) : usePosition(false, initial);
    const grip = useGrip(layout, position, () => wheel, false);
    return { position, grip };
  };
  const { position, grip } = render();
  const w = pageWidth(layout);
  /** A pointer event at the angle `theta` (radians, clockwise from the top) on the circle of the test. */
  const at = (theta: number, timeStamp: number, x?: number, y?: number) =>
    ({
      pointerId: 1,
      pointerType: 'touch',
      button: 0,
      clientX: x ?? CX + R * Math.sin(theta),
      clientY: y ?? CY - R * Math.cos(theta),
      timeStamp,
      currentTarget: {
        getBoundingClientRect: () => ({ left: 0, top: 0 }),
        setPointerCapture: () => undefined,
      },
    }) as never;
  /**
   * A drag that ends at `end` ms (the release, with the last move at the same time): a first jump of one
   * page (it starts the turn, the slop is passed), then, from 120 ms before the end, a move every 10 ms of
   * `v` pages per ms. The samples of the last 100 ms therefore give exactly the speed `v` (pages/ms; a
   * positive `v` turns t up, that is anticlockwise for the top wheel).
   */
  const flick = (v: number, start = 1000) => {
    const angleFor = (pages: number) => -pages * w; // positionForTurn(layout, angle) = -angle / w
    let pages = 0;
    grip.onPointerDown(at(0, start));
    pages += 1;
    grip.onPointerMove(at(angleFor(pages), start + 1));
    for (let ms = 10; ms <= 120; ms += 10) {
      pages += v * 10;
      grip.onPointerMove(at(angleFor(pages), start + ms));
    }
    const release = start + 120;
    grip.onPointerUp(at(angleFor(pages), release));
    return release;
  };
  return { position, grip, layout, w, at, flick, wheel };
}

/** What `coast` does with the speed `v`: a frame of 16 ms each, the first one included. */
function expectedRun(t0: number, v: number, vMax: number, frameCount: number) {
  const out: number[] = [];
  let speed = Math.max(-vMax, Math.min(vMax, v));
  let t = t0;
  for (let i = 0; i < frameCount && speed !== 0; i++) {
    const s = momentum(t, speed, 16);
    t = s.turn;
    speed = s.v;
    out.push(t);
  }
  return { positions: out, speedAtEnd: speed };
}

describe('the flick runs on after the release (`onPointerUp` → `coast`)', () => {
  // mutants (`position.ts`): the window of the samples `e.timeStamp - p.t < 100` as `< 0` or with `+`
  // (only the newest sample is left: speed 0, the wheel settles at once instead of running on);
  // `speed === 0` as `!==` (it would settle after the first frame); `16` as `15` (first frame);
  // `time - last` as `time + last` (later frames)
  for (const direction of [1, -1]) {
    it(`a quick push ${direction > 0 ? 'on' : 'back'} carries t on in the same direction, frame by frame, and then settles on snap`, () => {
      const t = setup();
      const vMax = 0.015 / t.w;
      const v = direction * 0.4 * vMax; // below the limit: the speed is the push's own
      t.flick(v);
      const released = t.position.now.current;
      expect(Number.isFinite(released)).toBe(true);
      const run = expectedRun(released, v, vMax, 400);
      expect(run.positions.length).toBeGreaterThan(5); // it takes a while to run out
      expect(run.speedAtEnd).toBe(0);
      // every frame stands where the run-on says (the first one counts 16 ms, so do the others)
      for (const [i, expected] of run.positions.entries()) {
        tick(1);
        expect(t.position.now.current, `frame ${i + 1}`).toBeCloseTo(expected, 6);
        // and never back across the release against the push
        expect(Math.sign(t.position.now.current - released)).toBe(direction);
      }
      const atRest = t.position.now.current;
      expect(Math.abs(atRest - released)).toBeGreaterThan(0.2); // it did run on
      // after the rest the glide goes to `snap` of the place of the rest: 160 ms, in the glide's ease-out
      const target = snap(atRest);
      expect(target).not.toBe(atRest);
      tick(1); // the glide's first frame stands where the rest was
      expect(t.position.now.current).toBeCloseTo(atRest, 9);
      tick(5); // 80 ms into the glide: halfway in time, 87.5 % of the way
      expect(t.position.now.current).toBeCloseTo(atRest + (target - atRest) * 0.875, 9);
      tick(4); // 144 ms: not yet there (a 160 ms glide)
      expect(t.position.now.current).not.toBeCloseTo(target, 6);
      tick(1); // 160 ms
      expect(t.position.now.current).toBe(target);
      tick(3);
      expect(t.position.now.current).toBe(target);
      expect(frames.size).toBe(0); // nothing runs on
    });
  }

  // mutants: `Math.max(-vMax, Math.min(vMax, v))` as `Math.min(-vMax, …)` (a push on would run backwards),
  // and `Math.min(vMax, v)` as `Math.max(vMax, v)` (no limit at the top and a push back would run on)
  for (const direction of [1, -1]) {
    it(`a very fast push ${direction > 0 ? 'on' : 'back'} is limited to 0.015 rad/ms (vMax) and goes on in its direction`, () => {
      const t = setup();
      const vMax = 0.015 / t.w;
      const v = direction * 4 * vMax;
      t.flick(v);
      const released = t.position.now.current;
      tick(1);
      const expected = momentum(released, direction * vMax, 16).turn; // vMax, not 4 vMax
      expect(t.position.now.current).toBeCloseTo(expected, 6);
      expect(Math.sign(t.position.now.current - released)).toBe(direction);
      // the whole run is the limited one
      const run = expectedRun(released, direction * vMax, vMax, 400);
      for (const [i, p] of run.positions.slice(1).entries()) {
        tick(1);
        expect(t.position.now.current, `frame ${i + 2}`).toBeCloseTo(p, 6);
      }
    });
  }

  // mutant: the window `e.timeStamp - p.t < 100` as `<= 100`: a sample exactly 100 ms before the last move
  // would be kept and `throwOff` (which counts it) would start the speed from it
  it('a sample exactly 100 ms old is dropped when the next move arrives; the speed counts from the rest', () => {
    const t = setup();
    const w = t.w;
    t.grip.onPointerDown(t.at(0, 1000));
    t.grip.onPointerMove(t.at(-1 * w, 1001)); // the jump of one page: far
    // the sample at 1100 is exactly 100 ms before the move at 1200, which is also the release
    t.grip.onPointerMove(t.at(-1.5 * w, 1100));
    t.grip.onPointerMove(t.at(-3.5 * w, 1150)); // fast part: 2 pages in 50 ms
    t.grip.onPointerMove(t.at(-3.6 * w, 1200));
    t.grip.onPointerUp(t.at(-3.6 * w, 1200));
    const released = t.position.now.current;
    expect(released).toBeCloseTo(3.6, 9);
    tick(1);
    // samples that count: 1150 (3.5) and 1200 (3.6): 0.1 page in 50 ms. With the 1100 sample kept it would
    // be 2.1 pages in 100 ms, twenty times as fast
    const expectedSpeed = 0.1 / 50;
    expect(t.position.now.current).toBeCloseTo(momentum(released, expectedSpeed, 16).turn, 9);
  });
});

describe('the threshold between settling and running on (`Math.abs(v) * w < 0.0008`, w = radians per page)', () => {
  // mutant `* w` as `/ w`, `/` as `*` and `*` as `/` in `w = (2 * Math.PI) / Math.max(1, n)`
  // 11 pages: w = 0.571 rad per page; 0.00075 rad/ms is below, 0.00085 rad/ms above the threshold
  it('slightly under 0.0008 rad/ms the wheel settles with a glide: no frame moves it before the glide starts', () => {
    const t = setup();
    t.flick((0.00075 / t.w) * 1);
    const released = t.position.now.current;
    tick(1);
    expect(t.position.now.current).toBe(released); // the glide's first frame: share 0
    tick(10); // 160 ms and a frame
    expect(t.position.now.current).toBe(snap(released));
    expect(frames.size).toBe(0);
  });

  it('slightly over 0.0008 rad/ms the wheel runs on', () => {
    const t = setup();
    const v = 0.00085 / t.w;
    t.flick(v);
    const released = t.position.now.current;
    tick(1);
    expect(t.position.now.current).toBeCloseTo(momentum(released, v, 16).turn, 9);
    expect(t.position.now.current).toBeGreaterThan(released);
    tick(10);
    expect(t.position.now.current).not.toBe(snap(released)); // still sliding after 160 ms
  });

  // with three pages w = 2.09 rad per page (above 1): the unit matters, 0.0009 rad/ms is 0.00043 pages/ms
  it('three pages (w above 1): 0.0009 rad/ms runs on, 0.0007 rad/ms settles', () => {
    const tree3 = distributor('root', 'Root', [
      areaNode({ a: { name: 'A' }, b: { name: 'B' }, c: { name: 'C' } }, 'x', 'X', ['a', 'b', 'c']),
    ]);
    const fast = setup(tree3);
    expect(fast.layout.pages).toHaveLength(3);
    expect(fast.w).toBeGreaterThan(2);
    const vFast = 0.0009 / fast.w;
    fast.flick(vFast);
    const released = fast.position.now.current;
    tick(1);
    expect(fast.position.now.current).toBeCloseTo(momentum(released, vFast, 16).turn, 9);
    expect(fast.position.now.current).toBeGreaterThan(released);
  });

  it('three pages: 0.0007 rad/ms settles', () => {
    const tree3 = distributor('root', 'Root', [
      areaNode({ a: { name: 'A' }, b: { name: 'B' }, c: { name: 'C' } }, 'x', 'X', ['a', 'b', 'c']),
    ]);
    const slow = setup(tree3);
    slow.flick(0.0007 / slow.w);
    const released = slow.position.now.current;
    tick(1);
    expect(slow.position.now.current).toBe(released);
    tick(10);
    expect(slow.position.now.current).toBe(snap(released));
  });

  // mutant `Math.max(1, layout.pages.length)` as `Math.max(0, …)`: with no page w would be infinite
  it('a tree with no pages: w is a whole turn (2 pi), a flick of 0.002 rad/ms runs on with its limit 0.015 / 2 pi', () => {
    const empty = setup(distributor('root', 'Root', []));
    expect(empty.layout.pages).toHaveLength(0);
    expect(empty.w).toBeCloseTo(2 * Math.PI, 12);
    const v = 0.002 / empty.w; // 0.002 rad/ms is above the threshold
    empty.flick(v);
    const released = empty.position.now.current;
    tick(1);
    expect(empty.position.now.current).toBeCloseTo(momentum(released, v, 16).turn, 9);
    expect(empty.position.now.current).toBeGreaterThan(released);
  });
});

describe('a drag through the centre of the wheel does not make the wheel jump (`> 30`)', () => {
  // mutant `Math.hypot(x - g.wheel.cx, …)` as `x + g.wheel.cx`: the distance would be 100 and more
  // everywhere, the angle's jump of 180 degrees at the centre would turn the wheel by half a turn
  it('a straight drag over the centre turns nothing: inside the 30 px the angle is not used', () => {
    const t = setup();
    t.grip.onPointerDown(t.at(0, 1000, CX, CY - 50));
    for (const [i, y] of [80, 100, 120].entries()) {
      t.grip.onPointerMove(t.at(0, 1010 + i * 10, CX, y));
    }
    expect(t.position.now.current).toBe(0);
    // the last point is outside the circle again, on the far side: still the angle of the last point
    // seen inside the circle (it was updated), so the turn is zero
    t.grip.onPointerMove(t.at(0, 1050, CX, CY + 50));
    expect(t.position.now.current).toBeCloseTo(0, 9);
    t.grip.onPointerUp(t.at(0, 1060, CX, CY + 50));
  });

  it('outside the 30 px a move does turn the wheel by the angle (no turn would also pass the test above)', () => {
    const t = setup();
    t.grip.onPointerDown(t.at(0, 1000));
    t.grip.onPointerMove(t.at(-0.5, 1010));
    expect(t.position.now.current).toBeCloseTo(positionForTurn(t.layout, -0.5), 9);
    expect(t.position.now.current).toBeGreaterThan(0);
  });

  it('just inside 30 px nothing turns, just outside it does', () => {
    const inside = setup();
    inside.grip.onPointerDown(inside.at(0, 1000, CX, CY - 60));
    inside.grip.onPointerMove(inside.at(0, 1010, CX + 29.9, CY));
    expect(inside.position.now.current).toBe(0);
    const outside = setup();
    outside.grip.onPointerDown(outside.at(0, 1000, CX, CY - 60));
    outside.grip.onPointerMove(outside.at(0, 1010, CX + 30.1, CY));
    expect(outside.position.now.current).not.toBe(0);
  });
});

describe('usePosition: the start value', () => {
  // mutant `initial = 0` as `1`
  it('without a second argument t and now start at 0, with one at that value', () => {
    expect(setup().position.t).toBe(0);
    expect(setup().position.now.current).toBe(0);
    const t = setup(smallTree(), 2.5);
    expect(t.position.t).toBe(2.5);
    expect(t.position.now.current).toBe(2.5);
  });
});
