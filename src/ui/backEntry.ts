// Which popstate is a real step back out of the page's history entry (pure, no DOM). A fragment
// navigation inside the open page (`<a href="#x">`, `location.hash = …`) fires popstate too, but it
// moves forward to a new entry that differs from the page's entry only by the hash; going back from
// that new entry lands on the page's entry itself again (state still ENTRY). Neither closes the page.

/** The state object the page's history entry carries. */
export const ENTRY = { radNavi: 'page' };

export function isEntryState(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as { radNavi?: unknown }).radNavi === ENTRY.radNavi
  );
}

function withoutHash(href: string): string {
  const i = href.indexOf('#');
  return i < 0 ? href : href.slice(0, i);
}

/**
 * True when the popstate came from moving between the page's own entry and fragment entries of the
 * same document, so it is not the back gesture. `entryHref` is `location.href` at the push.
 */
export function isFragmentStep(entryHref: string, href: string, state: unknown): boolean {
  if (isEntryState(state)) return true; // landed on the page's entry itself: still inside the page
  return href !== entryHref && withoutHash(href) === withoutHash(entryHref);
}
