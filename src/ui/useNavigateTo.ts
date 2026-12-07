// The request from outside (`WheelNavProps.navigateTo`) as a hook: taken once per nonce, kept while
// the wheels are busy (the last one wins), carried out when they are free. Only useRef/useEffect,
// so it is tested with a tiny hook runner.
import { useEffect, useRef } from 'react';
import { isNewRequest } from '../logic/route.ts';
import type { NavigateTo } from './props.ts';

/**
 * `busy`: an open/close animation runs, nothing may start now. `run(node)` shows the node; it is
 * called in an effect after a render in which `busy` is false, with that render's state; `initial` is
 * true when the request was there on the first render (no animation then: React's StrictMode runs
 * the mount effects twice and the second pass would cancel a started animation); `force` is the
 * request's own flag (skips the `canLeave` check).
 */
export function useNavigateTo(
  request: NavigateTo | undefined,
  busy: boolean,
  run: (node: string, initial: boolean, force: boolean) => void,
): void {
  const lastNonce = useRef<number | undefined>(undefined);
  const queued = useRef<{ node: string; force: boolean } | undefined>(undefined);
  const first = useRef(true);
  const nonce = request?.nonce;
  useEffect(() => {
    if (request === undefined || !isNewRequest(lastNonce.current, request.nonce)) return;
    lastNonce.current = request.nonce;
    queued.current = { node: request.node, force: request.force === true };
    // only a new nonce takes a request: the same nonce with another node is not one
  }, [nonce]);
  useEffect(() => {
    const next = queued.current;
    const initial = first.current;
    first.current = false;
    if (next === undefined || busy) return;
    queued.current = undefined;
    run(next.node, initial, next.force);
  });
}
