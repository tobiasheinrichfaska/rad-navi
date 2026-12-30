// Views opened inside a page of the wheel (a child from a list, a chat from a chat list): the
// system's back gesture closes the innermost of them first — the same as its own "Back" — and the
// page only when none is open. Each has a history entry of its own (useBackGesture counts them).
import { useEffect, useInsertionEffect, useLayoutEffect, useMemo, useState } from 'react';

interface Level {
  back: () => void;
  /** The number of the first render of its component: always lower than those of the components inside it. */
  mounted: number;
  /** The number of its last render that was committed. */
  rendered: number;
  /** That commit: how many renders there had been by then, the same for all that were rendered for it. */
  pass: number;
  /** Its place among the open views; kept while an `<Activity>` hides it. */
  place: number;
  /** The commit in which it was hidden (0: never); views with the same one were hidden together. */
  hidden: number;
  /** How many renders there had been by then. */
  hiddenAt: number;
  /** It has appeared in this very task. */
  fresh: boolean;
}

const NEW = { rendered: 0, pass: 0, place: 0, hidden: 0, hiddenAt: 0, fresh: false };

/** The open views, the one opened last at the end. */
let open: Level[] = [];
/** The views of the newest commit in the order of their effects; `settle` puts them in their order. */
let arriving: Level[] = [];
let renders = 0;
let places = 0;
let commits = 0;
/** Who is told that a view has appeared or gone. */
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** Calls `change` whenever a view has appeared or gone; the returned function ends that. */
export function onLevels(change: () => void): () => void {
  listeners.add(change);
  return () => void listeners.delete(change);
}

/** The open views, each by the number of the first render of its component: one that goes and comes again keeps it. */
export const openLevels = (): number[] => [...open, ...arriving].map((l) => l.mounted);

/** The highest such number there can be. */
export const newestLevel = (): number => renders;

/** A commit begins: its layout effects run before the others, and by then all effects of the commit before have run. */
function nextCommit(): void {
  settle();
  commits++;
}

/**
 * Opens the views of one commit, above all that are open: from the bottom up always the first one under which none of
 * the others has to lie. Views hidden together before keep their order and are taken first. Of any other two the inner
 * one lies above, and of two side by side the later one in the page. The effects run in the order of the page, but those
 * of a component after those inside it, while it is rendered before them: so of two views rendered together the one with
 * the earlier render and the later effect is around the other. A view that is shown without being rendered again (kept in
 * an `<Activity>`) can only be told by the first render, and a view beside it that is older looks as if it were around it:
 * then the rules can contradict each other, and simply the first one is taken.
 */
function settle(): void {
  const together = (a: Level, b: Level) => a.hidden > 0 && a.hidden === b.hidden;
  const kept = arriving
    .filter((a) => arriving.some((b) => a !== b && together(a, b)))
    .sort((a, b) => a.place - b.place);
  const inside = (a: Level, b: Level) =>
    arriving.indexOf(a) < arriving.indexOf(b) &&
    (a.pass === b.pass ? b.rendered < a.rendered : b.mounted < a.mounted);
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
  if (level.fresh && level.hiddenAt === renders) {
    // StrictMode takes off and puts back what has just appeared, without a render in between: it goes back to its place
    open = [...open, level].sort((a, b) => a.place - b.place);
  } else {
    arriving.push(level);
    level.fresh = true;
    queueMicrotask(() => {
      level.fresh = false;
      settle(); // the effects of its commit have run
    });
  }
  tell();
  return () => {
    level.hidden = commits;
    level.hiddenAt = renders;
    open = open.filter((l) => l !== level);
    arriving = arriving.filter((l) => l !== level);
    tell();
  };
}

/** Marks a view as open; the returned function takes it off again. */
export function registerLevel(back: () => void): () => void {
  return add({ ...NEW, back, mounted: ++renders });
}

/** Closes those of these views that are open, the one opened last first; false when there is none. */
export function closeInnerLevels(views: number[]): boolean {
  settle();
  const closing = open.filter((l) => views.includes(l.mounted)).reverse();
  // one that a view before it has closed as well is not asked again
  for (const level of closing) if (open.includes(level)) level.back();
  return closing.length > 0;
}

/** Closes the view opened last; false when no view inside the page is open. */
export function closeInnerLevel(): boolean {
  settle();
  return closeInnerLevels(openLevels().slice(-1));
}

/** While `isOpen`, the system's back gesture calls `back`. */
export function useInnerLevel(isOpen: boolean, back: () => void): void {
  const rendered = ++renders; // a render that React throws away only leaves a gap
  const [mounted] = useState(rendered);
  // One object per opening: it stays while an `<Activity>` hides the view and shows it again.
  const level = useMemo<Level>(() => ({ ...NEW, back, mounted }), [isOpen]);
  // The first effects of a commit, and the only ones that also run in a hidden `<Activity>`.
  useInsertionEffect(() => {
    settle(); // the views of the commit before, with the numbers they appeared with
    level.rendered = rendered;
    level.pass = renders;
  });
  useLayoutEffect(() => {
    level.back = back;
    nextCommit();
    return nextCommit;
  });
  useEffect(() => (isOpen ? add(level) : undefined), [isOpen, level]);
}
