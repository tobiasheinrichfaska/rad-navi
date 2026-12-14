// Shared source guard for the `onOpenChange` effect in WheelNav.tsx (used by navigation-ui and
// review-fixes; the guard itself is tested in open-change-guard.test.ts). The behaviour is covered by
// e2e `activity.spec.ts`; this only pins the shape:
//  - a block body (a callback result must not become a cleanup) with the `[openNode]` dependency only
//    (the callback is read through a ref and must not be a dependency),
//  - no `return <value>` in the effect body (only a bare `return;`),
//  - a ref that starts as `undefined` (not `null`: `null` would swallow the "wheel shows" report that
//    the first run must tell), compared with `openNode` before the callback runs and set to it, and
//    that ref is the one the effect uses.
// It does not depend on the ref's name or on the order of the two ref lines. The effect body is found
// by counting braces, so a `}` inside it (an `if` block, a template string) does not cut it short.

import { escapeRegExp } from '../escape-regexp.ts';
const squash = (text: string) => text.replace(/\s+/g, ' ');

const CALL = 'openChange.current?.(openNode)';

/** The text between the braces that open at `open` (the index of `{`), or undefined when unbalanced. */
function braceBody(text: string, open: number): { body: string; end: number } | undefined {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const c = text[i];
    if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) return { body: text.slice(open + 1, i), end: i + 1 };
    }
  }
  return undefined;
}

export function openChangeEffectProblems(source: string): string[] {
  const text = squash(source);
  const problems: string[] = [];
  const init = /const (\w+) = useRef<string \| null \| undefined>\(undefined\)/.exec(text);
  if (!init) problems.push('no ref typed string | null | undefined and initialised to undefined');
  if (text.includes(`useEffect(() => ${CALL}`))
    problems.push(
      'an effect with an expression body hands the callback result to React as cleanup',
    );
  const effects: Array<{ body: string; rest: string }> = [];
  for (const m of text.matchAll(/useEffect\(\(\) => \{/g)) {
    const found = braceBody(text, m.index + m[0].length - 1);
    if (found && found.body.includes(CALL))
      effects.push({ body: found.body, rest: text.slice(found.end) });
  }
  if (effects.length !== 1) {
    problems.push(`${effects.length} block-body effects call onOpenChange, not 1`);
    return problems;
  }
  const { body, rest } = effects[0] ?? { body: '', rest: '' };
  // a `return <call>` would hand the app callback's result (a Promise, say) to React as the cleanup:
  // only a bare `return;` is allowed in the effect body
  if (/\breturn\b(?!\s*;)/.test(body))
    problems.push('the effect returns a value (it would become the cleanup)');
  if (!rest.startsWith(', [openNode])'))
    problems.push('the effect does not depend on [openNode] alone');
  const declared = init?.[1];
  if (!declared) return problems; // the rest names the ref
  // the name goes into a regular expression: escape every character that means something there
  // (backslash and `$` included; `$` is legal in an identifier)
  const ref = escapeRegExp(declared);
  if (!new RegExp(`\\b${ref}\\.current\\b`).test(body))
    problems.push('the effect does not use the declared ref');
  if (!new RegExp(`if \\(${ref}\\.current === openNode\\) return;`).test(body))
    problems.push('no early return when the ref already holds openNode');
  if (!new RegExp(`${ref}\\.current = openNode;`).test(body))
    problems.push('the ref is not set to openNode');
  if (body.indexOf(`${declared}.current = openNode`) > body.indexOf(CALL))
    problems.push('the ref is set after the callback ran');
  return problems;
}
