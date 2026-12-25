// Views opened inside a page of the wheel (a child from a list, a chat from a chat list): the
// system's back gesture closes the innermost of them first — the same as its own "Back" — and the
// page only when none is open. The page's one history entry stays meanwhile.
import { useEffect, useMemo } from 'react';

interface Level {
  back: () => void;
  /** Counts the renders: which of several views that appear at once was rendered later. */
  rendered: number;
  /** Counts the openings: its place among the views that were open with it. */
  place: number;
  /** The task in which it was hidden (0: never); views with the same one were hidden together. */
  hidden: number;
}

/** The open views in the order of their opening, the last one last. */
const open: Level[] = [];
/** Views whose effects have run in this task: put in their order by `settle`, then open. */
let arriving: Level[] = [];
let renders = 0;
let places = 0;
let task = 0;
let running = false;

/** The number of the current task; everything React does for one commit falls into one. */
function currentTask(): number {
  if (!running) {
    running = true;
    task++;
    queueMicrotask(() => {
      settle();
      running = false;
    });
  }
  return task;
}

/**
 * Opens the views that appeared together, above all that are open. Those hidden together before (a page kept in an
 * `<Activity>` is shown again) come first, in the order they had; any other is new, in the order of the rendering (a
 * parent renders before its children). The order of the effects says nothing: React runs a child's before its parent's.
 */
function settle(): void {
  const group = arriving;
  arriving = [];
  const kept = new Set(
    group.filter((a) => a.hidden && group.some((b) => b !== a && b.hidden === a.hidden)),
  );
  group.sort((a, b) => {
    if (kept.has(a) !== kept.has(b)) return kept.has(a) ? -1 : 1;
    return kept.has(a) ? a.place - b.place : a.rendered - b.rendered;
  });
  for (const level of group) {
    level.place = ++places;
    open.push(level);
  }
}

/** A view appears; the returned function takes it off again and remembers when. */
function add(level: Level): () => void {
  currentTask();
  arriving.push(level);
  return () => {
    const now = currentTask();
    arriving = arriving.filter((l) => l !== level); // StrictMode: not open yet, its effects run again at once
    const i = open.indexOf(level);
    if (i < 0) return;
    open.splice(i, 1);
    level.hidden = now;
  };
}

/** Marks a view as open; the returned function takes it off again. */
export function registerLevel(back: () => void): () => void {
  return add({ back, rendered: ++renders, place: 0, hidden: 0 });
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
  // One object per opening: it stays while an `<Activity>` hides the view and shows it again.
  const level = useMemo<Level>(() => ({ back, rendered: 0, place: 0, hidden: 0 }), [isOpen]);
  const rendered = ++renders; // a render that React throws away only leaves a gap
  useEffect(() => {
    level.back = back;
    level.rendered = rendered;
  });
  useEffect(() => (isOpen ? add(level) : undefined), [isOpen, level]);
}
