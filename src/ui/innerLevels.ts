// Views opened inside a page of the wheel (a child from a list, a chat from a chat list): the
// system's back gesture closes the innermost of them first — the same as its own "Back" — and the
// page only when none is open. The page's one history entry stays meanwhile.
import { useEffect, useMemo, useRef } from 'react';

/** The open views; `order` counts the openings, the largest one was opened last. */
const open: Array<{ readonly back: () => void; readonly order: number }> = [];
let openings = 0;

function add(back: () => void, order: number): () => void {
  const level = { back, order };
  open.push(level);
  return () => {
    const i = open.indexOf(level);
    if (i >= 0) open.splice(i, 1);
  };
}

/** Marks a view as open; the returned function takes it off again. */
export function registerLevel(back: () => void): () => void {
  return add(back, ++openings);
}

/** Closes the view opened last; false when no view inside the page is open. */
export function closeInnerLevel(): boolean {
  if (open.length === 0) return false;
  open.reduce((last, level) => (level.order > last.order ? level : last)).back();
  return true;
}

/** While `isOpen`, the system's back gesture calls `back`. */
export function useInnerLevel(isOpen: boolean, back: () => void): void {
  const current = useRef(back);
  useEffect(() => {
    current.current = back;
  });
  // The number is given while rendering (a parent renders before its children) and kept while the view stays
  // open. The effects cannot give it: React runs a child's before its parent's, so two views that are open at
  // the mount, or shown again by an `<Activity>`, would register the wrong way round. A render that React
  // throws away only leaves a gap in the numbers.
  const order = useMemo(() => (isOpen ? ++openings : 0), [isOpen]);
  useEffect(() => (isOpen ? add(() => current.current(), order) : undefined), [isOpen, order]);
}
