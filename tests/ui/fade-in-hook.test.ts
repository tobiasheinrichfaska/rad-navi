// FadeIn plays its animation once per appearance, not with reduced motion, and tolerates a missing
// `Element.animate`. React's hooks are replaced by a tiny runner and `useReducedMotion` by a switch, so
// this runs without a DOM (the browser side is in e2e/tests/activity.spec.ts). Wave 64: the four
// FadeIn mutants that only e2e killed (useRef(false) -> true, `if (played.current) return` without
// return, `played.current = true` -> false, `if (reducedMotion) return` without return) die here too.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Ref = { current: unknown };
const runner = { refs: [] as Ref[], ri: 0, effects: [] as Array<() => void>, reduced: false };

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: (initial: unknown) => {
    const i = runner.ri++;
    return (runner.refs[i] ??= { current: initial });
  },
  useEffect: (fn: () => void) => {
    runner.effects.push(fn);
  },
}));
vi.mock('../../src/ui/colors.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/ui/colors.ts')>()),
  useReducedMotion: () => runner.reduced,
}));

import { FadeIn } from '../../src/ui/Frame.tsx';

const animate = vi.fn();
/** Renders FadeIn; `withAnimate` puts an `animate` spy on the element ref (React would set the ref). */
function render(withAnimate = true) {
  runner.ri = 0;
  runner.effects = [];
  FadeIn({ children: null });
  if (runner.refs[0]) runner.refs[0].current = withAnimate ? { animate } : {};
}
/** Sets every effect up (a mount, a show of an `<Activity>`, the second pass of StrictMode). */
const setUp = () => runner.effects.forEach((f) => f());

beforeEach(() => {
  runner.refs = [];
  runner.reduced = false;
  animate.mockClear();
});

describe('FadeIn', () => {
  it('plays once when the page appears', () => {
    render();
    setUp();
    expect(animate).toHaveBeenCalledTimes(1);
    const [frames, options] = animate.mock.calls[0]!;
    expect(frames).toHaveLength(2);
    expect(options).toMatchObject({ duration: 200 });
  });

  it('does not play again when the effects are set up again (Activity show, StrictMode)', () => {
    render();
    setUp();
    render();
    setUp();
    render();
    setUp();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('with reduced motion it does not play, and a later setup does not play either', () => {
    runner.reduced = true;
    render();
    setUp();
    expect(animate).not.toHaveBeenCalled();
    runner.reduced = false;
    render();
    setUp();
    expect(animate).not.toHaveBeenCalled();
  });

  it('a missing Element.animate is tolerated and still counts as played', () => {
    render(false);
    expect(setUp).not.toThrow();
    render();
    setUp();
    expect(animate).not.toHaveBeenCalled();
  });
});
