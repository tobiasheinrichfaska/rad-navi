// Shared source guard for the `onOpenChange` effect in WheelNav.tsx (used by navigation-ui and
// review-fixes). The behaviour itself is covered by e2e `activity.spec.ts`; this only pins the shape:
//  - a block body (a callback result must not become a cleanup) with the `[openNode]` dependency only
//    (the callback is read through a ref and must not be a dependency),
//  - a ref that starts as `undefined` (not `null`: `null` would swallow the "wheel shows" report that
//    the first run must tell), compared with `openNode` before the callback runs and set to it.
// It does not depend on the ref's name or on the order of the two ref lines.
const squash = (text: string) => text.replace(/\s+/g, ' ');

export function openChangeEffectProblems(source: string): string[] {
  const text = squash(source);
  const problems: string[] = [];
  const init = /const (\w+) = useRef<string \| null \| undefined>\(undefined\)/.exec(text);
  if (!init) problems.push('no ref typed string | null | undefined and initialised to undefined');
  const effects = [...text.matchAll(/useEffect\(\(\) => \{([^}]*)\}, \[openNode\]\)/g)].filter(
    (m) => (m[1] ?? '').includes('openChange.current?.(openNode)'),
  );
  if (effects.length !== 1) {
    problems.push(`${effects.length} block-body effects on [openNode] call onOpenChange, not 1`);
    return problems;
  }
  const body = effects[0]?.[1] ?? '';
  const ref = init?.[1] ?? '?';
  if (!new RegExp(`if \\(${ref}\\.current === openNode\\) return;`).test(body))
    problems.push('no early return when the ref already holds openNode');
  if (!new RegExp(`${ref}\\.current = openNode;`).test(body))
    problems.push('the ref is not set to openNode');
  if (body.indexOf(`${ref}.current = openNode`) > body.indexOf('openChange.current?.(openNode)'))
    problems.push('the ref is set after the callback ran');
  return problems;
}
