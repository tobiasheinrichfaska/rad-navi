import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openChangeEffectProblems } from './open-change-guard.ts';

// The shared source guard for the `onOpenChange` effect, tested against strings: the real file passes,
// each broken variant is named, and a `}` in the effect body is no false alarm (the old regex took
// `[^}]*` as the body and found "0 effects").

const GOOD = `
  const openChange = useRef(onOpenChange);
  const toldOpen = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (toldOpen.current === openNode) return;
    toldOpen.current = openNode;
    openChange.current?.(openNode);
  }, [openNode]);
`;

describe('openChangeEffectProblems', () => {
  it('finds nothing wrong with the real WheelNav.tsx', () => {
    const file = fileURLToPath(new URL('../../src/ui/WheelNav.tsx', import.meta.url));
    expect(openChangeEffectProblems(readFileSync(file, 'utf8'))).toEqual([]);
  });

  it('accepts the good shape, whatever the ref is called', () => {
    expect(openChangeEffectProblems(GOOD)).toEqual([]);
    expect(openChangeEffectProblems(GOOD.replaceAll('toldOpen', 'reported'))).toEqual([]);
  });

  it('a `}` inside the effect body is no false alarm', () => {
    const withBlock = GOOD.replace(
      'if (toldOpen.current === openNode) return;',
      'if (toldOpen.current === openNode) { return; }',
    ).replace(
      'openChange.current?.(openNode);',
      'try { openChange.current?.(openNode); } catch { /* app */ }',
    );
    expect(withBlock).toContain('{ return; }');
    // the early return as a block no longer matches the pinned `return;` form: reported by name, not as "0 effects"
    expect(openChangeEffectProblems(withBlock)).toEqual([
      'no early return when the ref already holds openNode',
    ]);
    const onlyTry = GOOD.replace(
      'openChange.current?.(openNode);',
      'try { openChange.current?.(openNode); } catch { /* app */ }',
    );
    expect(openChangeEffectProblems(onlyTry)).toEqual([]);
  });

  it('a ref initialised with null is reported', () => {
    const bad = GOOD.replace(
      'useRef<string | null | undefined>(undefined)',
      'useRef<string | null | undefined>(null)',
    );
    expect(openChangeEffectProblems(bad)).toContain(
      'no ref typed string | null | undefined and initialised to undefined',
    );
    const untyped = GOOD.replace('useRef<string | null | undefined>(undefined)', 'useRef(null)');
    expect(openChangeEffectProblems(untyped)).toContain(
      'no ref typed string | null | undefined and initialised to undefined',
    );
  });

  it('an extra dependency is reported', () => {
    const bad = GOOD.replace('[openNode]', '[openNode, onOpenChange]');
    expect(openChangeEffectProblems(bad)).toEqual([
      'the effect does not depend on [openNode] alone',
    ]);
  });

  it('a missing effect is reported as such', () => {
    expect(openChangeEffectProblems(GOOD.replace(/useEffect[\s\S]*$/, ''))).toEqual([
      '0 block-body effects call onOpenChange, not 1',
    ]);
  });

  it('an effect with an expression body is reported', () => {
    const bad = `
      const toldOpen = useRef<string | null | undefined>(undefined);
      useEffect(() => openChange.current?.(openNode), [openNode]);
    `;
    const problems = openChangeEffectProblems(bad);
    expect(problems[0]).toMatch(/expression body/);
    expect(problems).toContain('0 block-body effects call onOpenChange, not 1');
  });

  it('a returned callback result is reported, a bare return is not', () => {
    const bad = GOOD.replace(
      '    openChange.current?.(openNode);',
      '    return openChange.current?.(openNode);',
    );
    expect(openChangeEffectProblems(bad)).toEqual([
      'the effect returns a value (it would become the cleanup)',
    ]);
    const value = GOOD.replace('    toldOpen.current = openNode;', '    return toldOpen;');
    expect(openChangeEffectProblems(value)).toContain(
      'the effect returns a value (it would become the cleanup)',
    );
    // the bare early return of the good shape stays accepted
    expect(openChangeEffectProblems(GOOD)).toEqual([]);
  });

  it('two such effects are reported', () => {
    expect(openChangeEffectProblems(GOOD + GOOD)).toEqual([
      '2 block-body effects call onOpenChange, not 1',
    ]);
  });

  it('the ref the effect uses must be the declared one', () => {
    const other = GOOD.replaceAll('toldOpen.current', 'elsewhere.current');
    expect(openChangeEffectProblems(other)).toEqual([
      'the effect does not use the declared ref',
      'no early return when the ref already holds openNode',
      'the ref is not set to openNode',
    ]);
  });

  it('a callback that runs before the ref is set is reported', () => {
    const late = GOOD.replace(
      `    toldOpen.current = openNode;
    openChange.current?.(openNode);`,
      `    openChange.current?.(openNode);
    toldOpen.current = openNode;`,
    );
    expect(openChangeEffectProblems(late)).toEqual(['the ref is set after the callback ran']);
    expect(
      openChangeEffectProblems(GOOD.replace('    toldOpen.current = openNode;\n', '')),
    ).toEqual(['the ref is not set to openNode']);
    expect(
      openChangeEffectProblems(
        GOOD.replace('    if (toldOpen.current === openNode) return;\n', ''),
      ),
    ).toEqual(['no early return when the ref already holds openNode']);
  });
});
