// canLeave in the first render and in the source: the prop alone changes nothing on the server
// (nothing is asked at render); the wiring is guarded in the source. The behaviour in a browser is
// in MT-12 and the e2e spec e2e/tests/leave.spec.ts.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WheelNav } from '../../src/index.ts';
import { smallTree } from '../logic/fixtures.ts';

const src = (file: string) => readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
const render = (props: Partial<Parameters<typeof WheelNav>[0]> = {}) =>
  renderToString(createElement(WheelNav, { tree: smallTree(), ...props }));

describe('canLeave', () => {
  it('does not change the first render and is not asked while rendering', () => {
    const ask = vi.fn(() => false);
    const plain = render();
    expect(render({ canLeave: ask })).toBe(plain);
    expect(render({ canLeave: undefined })).toBe(plain);
    expect(render({ startNode: 'two/gamma', canLeave: ask })).toBe(
      render({ startNode: 'two/gamma' }),
    );
    expect(ask).not.toHaveBeenCalled();
  });

  it('source check (regex on WheelNav.tsx): every way off an open page is wired through requestLeave; the behaviour is in e2e/tests/leave.spec.ts', () => {
    const nav = src('ui/WheelNav.tsx');
    // path bar and small wheel, neighbour buttons and swipe, system back, navigateTo
    expect(nav).toMatch(/const goBack = \(i: number\) => requestLeave\(null, \(\) => back\(i\)\)/);
    expect(nav).toMatch(/const leaveOneLevel = \(\) => requestLeave\(null, oneLevel\)/);
    expect(nav).toMatch(
      /const changeTo = \(node: NavNode\) => requestLeave\(node\.id, \(\) => change\(node\)\)/,
    );
    expect(nav).toMatch(/onJump=\{goBack\}/);
    expect(nav).not.toMatch(/onJump=\{back\}/);
    expect(nav).toMatch(/onBack=\{leaveOneLevel\}/);
    expect(nav).not.toMatch(/onBack=\{oneLevel\}/);
    expect(nav).toMatch(/onChange=\{changeTo\}/);
    expect(nav).toMatch(/if \(target\) changeTo\(target\)/);
    expect(nav).not.toMatch(/onChange=\{change\}|if \(target\) change\(target\)/);
    expect(nav).toMatch(/useBackGesture\(openNode, oneLevel, canLeave \? /);
    expect(nav).toMatch(/else requestLeave\(id, apply\)/);
  });

  it('source guard: the check never touches the transition lock, the zones or the wheels', () => {
    const gate = src('logic/leave.ts');
    expect(gate).toMatch(/export function createLeaveGate/);
    expect(gate).not.toMatch(/transition|zone|position|history|window|document/i);
    const nav = src('ui/WheelNav.tsx');
    // the lock the wheels already had is read, never set by the question
    expect(nav).toMatch(/locked: \(\) => !!transition \|\| grip\.busy\(\)/);
    expect(nav).not.toMatch(/gate\.pending/);
  });

  it('source guard: is asked only for an open page: the opening path and the wheel are not wired to it', () => {
    const nav = src('ui/WheelNav.tsx');
    expect(nav).toMatch(/if \(initial \|\| force \|\| openNode === null\) \{/);
    // openPage / open are called raw (opening from the wheel is never asked)
    expect(nav).not.toMatch(/requestLeave\([^)]*openPage/);
  });

  // Wave 62: on show (`<Activity>`) `connect` applies a "yes" that was parked while hidden. It must run
  // after the effect of `useNavigateTo` (a request that came meanwhile), and a request that changes the
  // way without a question invalidates the gate before it applies.
  it('source guard: the gate connects after useNavigateTo; a request without a question invalidates first', () => {
    const nav = src('ui/WheelNav.tsx');
    const navigate = nav.indexOf('useNavigateTo(navigateTo,');
    const connect = nav.indexOf('return gate.connect();');
    expect(navigate).toBeGreaterThan(0);
    expect(connect).toBeGreaterThan(navigate);
    expect(nav.match(/gate\.connect\(\)/g)).toHaveLength(1);
    expect(nav).toMatch(
      /if \(initial \|\| force \|\| openNode === null\) \{\s*\/\/[^\n]*\n\s*gate\.invalidate\(\);\s*apply\(\);/,
    );
  });

  it('source guard: is exported with its types (the prop type and the entry exports)', () => {
    const props = src('ui/props.ts');
    expect(props).toMatch(/readonly canLeave\?: CanLeave \| undefined;/);
    expect(src('index.ts')).toMatch(/createLeaveGate/);
    expect(src('index.ts')).toMatch(/type CanLeave/);
  });
});
