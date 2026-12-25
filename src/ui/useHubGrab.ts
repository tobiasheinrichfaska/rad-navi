import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Hub, Zone } from '../logic/zones.ts';
import { createHubGrab, type GripEvent, type HubDrag } from './hubGrabMachine.ts';

export type { HubDrag } from './hubGrabMachine.ts';

/**
 * Pointer handling for the two hub gears (the hub zone of `zoneAt`): a short touch is a tap, a drag
 * grabs the gear and carries a copy of it. Each handler says whether it took the event; if not, the
 * wheels' own grip gets it. A hub never turns a wheel. The logic lives in `hubGrabMachine.ts`.
 */
export function useHubGrab(options: {
  zoneOf: (x: number, y: number) => Zone;
  locked: () => boolean;
  onTap: (hub: Hub) => void;
  onDrop: (hub: Hub, x: number, y: number) => void;
  /** The window ended a grab (blur, pagehide, a pointer cancel that did not reach the wheel): nothing else changed. */
  onIdle?: (() => void) | undefined;
}) {
  const [drag, setDrag] = useState<HubDrag | null>(null);
  const target = useRef<SVGSVGElement | null>(null);
  const opts = useRef(options);
  opts.current = options;
  const machine = useMemo(
    () =>
      createHubGrab({
        zoneOf: (x, y) => opts.current.zoneOf(x, y),
        locked: () => opts.current.locked(),
        onTap: (hub) => opts.current.onTap(hub),
        onDrop: (hub, x, y) => opts.current.onDrop(hub, x, y),
        setDrag,
        hasCapture: (id) => target.current?.hasPointerCapture?.(id) ?? false,
        capture: (id) => target.current?.setPointerCapture(id),
      }),
    [],
  );
  const grip = (e: PointerEvent<SVGSVGElement>): GripEvent => {
    target.current = e.currentTarget;
    const r = e.currentTarget.getBoundingClientRect();
    return {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      button: e.button,
      ctrlKey: e.ctrlKey,
      timeStamp: e.timeStamp,
      x: e.clientX - r.left,
      y: e.clientY - r.top,
    };
  };
  // Safety nets: if the grabbing pointer's up/cancel never arrives, the hold must not live on and
  // swallow every later pointer-down and the mouse wheel. Losing the window ends the grab too, and so does
  // leaving the document (`pagehide`: the browser may keep it and show it again on Back).
  useEffect(() => {
    const cancel = (e: Event) => {
      const wasHeld = machine.held();
      machine.cancel(e as globalThis.PointerEvent);
      if (wasHeld && !machine.held()) opts.current.onIdle?.();
    };
    const blur = () => {
      const wasHeld = machine.held();
      machine.blur();
      if (wasHeld) opts.current.onIdle?.();
    };
    window.addEventListener('blur', blur);
    window.addEventListener('pagehide', blur);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('blur', blur);
      window.removeEventListener('pagehide', blur);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [machine]);
  return {
    drag,
    /** True while a hub is held (a finger on it or its copy on the way). */
    held: () => machine.held(),
    /** Drops a hold whose pointer can no longer report (the wheel view was left). */
    release: (): boolean => {
      const held = machine.held();
      machine.blur();
      return held;
    },
    onPointerDown: (e: PointerEvent<SVGSVGElement>): boolean => machine.down(grip(e)),
    onPointerMove: (e: PointerEvent<SVGSVGElement>): boolean => machine.move(grip(e)),
    onPointerUp: (e: PointerEvent<SVGSVGElement>): boolean => machine.up(grip(e)),
    onPointerCancel: (e: PointerEvent<SVGSVGElement>): boolean => machine.cancel(e),
    onLostPointerCapture: (e: PointerEvent<SVGSVGElement>): void => machine.lostCapture(e),
  };
}
