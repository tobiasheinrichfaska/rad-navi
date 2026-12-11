import { copyPoint, gesture, isPrimaryPress, TAP_MS, type Hub, type Zone } from '../logic/zones.ts';

/** A hub gear in the hand: which one, and where its copy is drawn (SVG pixels). */
export interface HubDrag {
  readonly hub: Hub;
  readonly x: number;
  readonly y: number;
}

/** What the machine needs of a pointer event: position already in SVG pixels. */
export interface GripEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  /** Mouse button of the press (0 = primary); absent counts as primary. */
  readonly button?: number | undefined;
  /** Ctrl held at the press: a mouse press with Ctrl is no tap or grab (macOS Ctrl+click = secondary). */
  readonly ctrlKey?: boolean | undefined;
  readonly timeStamp: number;
  readonly x: number;
  readonly y: number;
}

interface HubHold {
  readonly id: number;
  readonly hub: Hub;
  readonly x: number;
  readonly y: number;
  readonly since: number;
  grabbed: boolean;
}

export interface HubGrabDeps {
  zoneOf: (x: number, y: number) => Zone;
  locked: () => boolean;
  onTap: (hub: Hub) => void;
  onDrop: (hub: Hub, x: number, y: number) => void;
  setDrag: (drag: HubDrag | null) => void;
  /** Does the element still hold the capture of this pointer? */
  hasCapture: (id: number) => boolean;
  /** Take the capture of this pointer; may throw if it is already gone. */
  capture: (id: number) => void;
}

/**
 * The state machine of the two hub gears, free of React and the DOM: a short touch is a tap, a drag
 * grabs the gear and carries a copy. Each handler says whether it took the event. A hub never turns
 * a wheel.
 */
export function createHubGrab(deps: HubGrabDeps) {
  let hold: HubHold | null = null;
  const end = () => {
    hold = null;
    deps.setDrag(null);
  };
  return {
    held: () => hold !== null,
    down(e: GripEvent): boolean {
      if (!isPrimaryPress(e)) return false;
      if (hold) {
        // a hold whose pointer is gone (lost up/cancel) is stale: drop it and start afresh
        const alive = hold.id !== e.pointerId && deps.hasCapture(hold.id);
        // a second finger while one holds a hub: swallowed, it must not turn a wheel
        if (alive) return true;
        end();
      }
      if (deps.locked()) return false;
      const zone = deps.zoneOf(e.x, e.y);
      if (zone.zone !== 'hub') return false;
      hold = { id: e.pointerId, hub: zone.hub, x: e.x, y: e.y, since: e.timeStamp, grabbed: false };
      try {
        deps.capture(e.pointerId);
      } catch {
        // the pointer is already gone: no capture, but the grab still ends on up/cancel/blur
      }
      return true;
    },
    move(e: GripEvent): boolean {
      const h = hold;
      if (!h) return false;
      if (h.id !== e.pointerId) return true;
      if (!h.grabbed && gesture('hub', Math.hypot(e.x - h.x, e.y - h.y)) === 'active')
        h.grabbed = true;
      if (h.grabbed) deps.setDrag({ hub: h.hub, ...copyPoint(e.x, e.y, e.pointerType) });
      return true;
    },
    up(e: GripEvent): boolean {
      const h = hold;
      if (!h) return false;
      if (h.id !== e.pointerId) return true;
      end();
      if (h.grabbed) {
        const at = copyPoint(e.x, e.y, e.pointerType);
        deps.onDrop(h.hub, at.x, at.y);
      } else if (e.timeStamp - h.since < TAP_MS) {
        deps.onTap(h.hub);
      }
      return true;
    },
    /** Only the grabbing pointer's cancel ends the grab; another finger's is swallowed. */
    cancel(e: { pointerId: number }): boolean {
      const h = hold;
      if (!h) return false;
      if (h.id !== e.pointerId) return true;
      end();
      return true;
    },
    /** The grabbing pointer lost its capture without up/cancel: end the grab, change nothing. */
    lostCapture(e: { pointerId: number }): void {
      if (hold?.id === e.pointerId) end();
    },
    /** Window blur: the grab ends whatever pointer held it. */
    blur(): void {
      if (hold) end();
    },
  };
}
