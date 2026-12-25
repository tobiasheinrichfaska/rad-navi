// Views opened inside a page of the wheel (a child from a list, a chat from a chat list): the
// system's back gesture closes the innermost of them first — the same as its own "Back" — and the
// page only when none is open. The page's one history entry stays meanwhile.
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';

interface Level {
  back: () => void;
  /** When its component was rendered for the first time: always before the components inside it. */
  mounted: number;
  /** Its place among the open views; kept while an `<Activity>` hides it. */
  place: number;
  /** The commit in which it was hidden (0: never); views with the same one were hidden together. */
  hidden: number;
  /** It has appeared in this very task. */
  fresh: boolean;
}

/** The open views, the one opened last at the end. */
let open: Level[] = [];
/** The views of the newest commit in the order of their effects; `settle` puts them in their order. */
let arriving: Level[] = [];
let mounts = 0;
let places = 0;
let commits = 0;

/** A commit begins: React runs its layout effects first, and by then all effects of the commit before have run. */
function nextCommit(): void {
  settle();
  commits++;
}

/**
 * Opens the views of one commit, above all that are open: from the bottom up always the first one under which none of
 * the others has to lie. Views hidden together before keep their order and are taken first. Of any other two the inner
 * one lies above: a component is rendered for the first time before those inside it, and its effects run after theirs.
 * That can also hold for a view beside it, so the rules can contradict each other: then simply the first one is taken.
 */
function settle(): void {
  const together = (a: Level, b: Level) => a.hidden > 0 && a.hidden === b.hidden;
  const kept = arriving
    .filter((a) => arriving.some((b) => a !== b && together(a, b)))
    .sort((a, b) => a.place - b.place);
  const inside = (a: Level, b: Level) =>
    b.mounted < a.mounted && arriving.indexOf(a) < arriving.indexOf(b);
  const above = (a: Level, b: Level) => (together(a, b) ? a.place > b.place : inside(a, b));
  const rest = new Set([...kept, ...arriving]);
  while (rest.size > 0) {
    const all = [...rest];
    const next = all.find((a) => !all.some((b) => above(a, b))) ?? all[0]!;
    rest.delete(next);
    next.place = ++places;
    open.push(next);
  }
  arriving = [];
}

/** A view appears; the returned function takes it off again and remembers when. */
function add(level: Level): () => void {
  if (level.fresh) {
    // StrictMode takes off and puts back what has just appeared: it goes back to its place
    open = [...open, level].sort((a, b) => a.place - b.place);
  } else {
    arriving.push(level);
    level.fresh = true;
    queueMicrotask(() => (level.fresh = false));
  }
  return () => {
    level.hidden = commits;
    open = open.filter((l) => l !== level);
    arriving = arriving.filter((l) => l !== level);
  };
}

/** Marks a view as open; the returned function takes it off again. */
export function registerLevel(back: () => void): () => void {
  return add({ back, mounted: ++mounts, place: 0, hidden: 0, fresh: false });
}

/** Closes the view opened last; false when no view inside the page is open. */
export function closeInnerLevel(): boolean {
  settle();
  const last = open.at(-1);
  if (!last) return false;
  last.back();
  return true;
}

/** While `isOpen`, the system's back gesture calls `back`. */
export function useInnerLevel(isOpen: boolean, back: () => void): void {
  const [mounted] = useState(() => ++mounts);
  // One object per opening: it stays while an `<Activity>` hides the view and shows it again.
  const level = useMemo<Level>(
    () => ({ back, mounted, place: 0, hidden: 0, fresh: false }),
    [isOpen],
  );
  useLayoutEffect(() => {
    level.back = back;
    nextCommit();
    return nextCommit;
  });
  useEffect(() => (isOpen ? add(level) : undefined), [isOpen, level]);
}
