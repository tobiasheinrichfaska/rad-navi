// The request from outside (`WheelNavProps.navigateTo`) as a hook: taken when its nonce differs from the last one taken, kept while
// the wheels are busy (the last one wins), carried out when they are free. Only useRef/useEffect,
// so it is tested with a tiny hook runner.
import { useEffect, useRef } from 'react';
import { isNewRequest } from '../logic/route.ts';
import type { NavigateTo } from './props.ts';

/**
 * `busy`: nothing may start now, the request waits: an open/close animation runs, or a pointer gesture
 * holds a wheel, a gear or a hub (WheelNav passes `transition || grip.busy() || hubs.held()`).
 * `run(node, initial, force)` shows the node; it is called in an effect after a render in which
 * `busy` is false, with that render's state. `initial` is true when the request is the one of the
 * first render, told by its nonce and by nothing having been taken before (no animation then: React's StrictMode runs the mount effects
 * twice and the second pass would cancel a started animation); `force` is the request's own flag
 * (skips the `canLeave` check). The nonce, not "the first effect run", decides: a component mounted
 * inside a hidden `<Activity>` runs its first effects only at the first show, and a request that came
 * meanwhile (another nonce) is a new one, not the first render's request again; the same goes for
 * that nonce coming back after others (A, B, A: the third is a new request like any other).
 * `isKnown` (optional): an id it rejects (unknown or empty) is ignored: it takes the nonce but does not
 * replace a valid request that is still waiting. A request that comes while a gesture runs waits for its end, also when the gesture itself
 * opens a page (a tap on a piece): the request is carried out afterwards, the last one wins.
 */
export function useNavigateTo(
  request: NavigateTo | undefined,
  busy: boolean,
  run: (node: string, initial: boolean, force: boolean) => void,
  isKnown?: (node: string) => boolean,
): void {
  const lastNonce = useRef<number | undefined>(undefined);
  const queued = useRef<{ node: string; force: boolean; initial: boolean } | undefined>(undefined);
  const firstNonce = useRef(request?.nonce); // the nonce of the first render's request, if any
  const nonce = request?.nonce;
  useEffect(() => {
    if (request === undefined || !isNewRequest(lastNonce.current, request.nonce)) return;
    // initial only while nothing was taken yet: the same nonce coming back after others is a new request
    const first = lastNonce.current === undefined && request.nonce === firstNonce.current;
    lastNonce.current = request.nonce;
    // an unknown or empty id is no request: the nonce is used up, a waiting valid request stays
    if (isKnown && !isKnown(request.node)) return;
    queued.current = { node: request.node, force: request.force === true, initial: first };
    // the nonce is taken before the isKnown check: A, B (unknown), A is three requests, the last one a new one
  }, [nonce]);
  useEffect(() => {
    const next = queued.current;
    if (next === undefined || busy) return;
    queued.current = undefined;
    run(next.node, next.initial, next.force);
  });
}
