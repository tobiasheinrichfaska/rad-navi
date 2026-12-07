// Test harness: mounts WheelNav with the fixed tree. Options come from the query string:
//   remember=1   rememberKey set      shortcuts=1   shortcutsStorageKey set
//   badge=1 badge texts (window.__app.setBadges)   leave=1 canLeave (window.__app.setLeave, window.__leaveCalls)
//   keys=1 keyboardEscape + keyboardArrows   (window.__app.navigate(node) = navigateTo)
//   start=<node id>   startNode (a page open from the start), e.g. start=b/b2
//   own=1             ownGestureSelector=".own-gesture"; the pages get a sideways scrolling box, a canvas,
//                     an `.own-gesture` box (each focusable, data-testid scroller / canvas / own) and a
//                     popover (button "Show popover")
//   nav=<node id>     a navigateTo request (nonce 1) that is there on the first render
// Everything the app sees (open page changes, steps, pages) is logged on window.__log.
import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WheelNav, useInnerLevel, type NavNode, type NavigateTo } from '../../src/index.ts';
import { PAGES, buildTree } from './tree.ts';

declare global {
  interface Window {
    __log: string[];
  }
}
const q = new URLSearchParams(location.search);
window.__log = [];
const log = (s: string) => window.__log.push(s);
window.addEventListener('error', (e) => log(`error: ${e.message}`));

function Detail() {
  const [open, setOpen] = useState(false);
  useInnerLevel(open, () => setOpen(false));
  return (
    <div>
      <h2>Details page</h2>
      <button type="button" onClick={() => setOpen(true)}>
        Open detail
      </button>
      {open && (
        <section data-testid="detail">
          <p>Inner view</p>
          <button type="button" onClick={() => setOpen(false)}>
            Close detail
          </button>
        </section>
      )}
    </div>
  );
}

function Anchors() {
  return (
    <div>
      <h2>Anchors page</h2>
      <a href="#one">Go one</a> <a href="#two">Go two</a>
      <div style={{ height: 1200 }} />
      <p id="one">Section one</p>
      <p id="two">Section two</p>
    </div>
  );
}

/** Things that use touch and keys themselves, for the `own=1` tests (see ownGesture in WheelNav). */
function OwnThings() {
  return (
    <div>
      <div
        data-testid="scroller"
        tabIndex={0}
        style={{ overflowX: 'auto', width: 300, height: 60, border: '1px solid gray' }}
      >
        <div style={{ width: 900, height: 30 }}>wide content</div>
      </div>
      <canvas data-testid="canvas" tabIndex={0} width={300} height={60} />
      <div data-testid="own" className="own-gesture" tabIndex={0} style={{ height: 60 }}>
        own gesture
      </div>
      <button type="button" popoverTarget="pop">
        Show popover
      </button>
      <div id="pop" popover="auto">
        Popover text
      </div>
      <p data-testid="plain" tabIndex={0} style={{ height: 60 }}>
        plain text
      </p>
    </div>
  );
}

function pageFor(page: string) {
  if (page === 'b3') return <Detail />;
  if (page === 'b2') return <Anchors />;
  return (
    <div>
      <h2>Page {PAGES[page]?.name}</h2>
      <input aria-label="Notes" />
      {q.get('own') && <OwnThings />}
    </div>
  );
}

type LeaveMode = 'yes' | 'no' | 'async-yes' | 'async-no' | 'slow-yes';

declare global {
  interface Window {
    __app: {
      /** A navigateTo request (a new nonce each call; `force` skips canLeave). */
      navigate: (node: string, force?: boolean) => void;
      /** The same with an explicit nonce (to repeat one). */
      request: (node: string, nonce: number, force?: boolean) => void;
      /** Replaces the badge texts by node id. */
      setBadges: (badges: Record<string, string>) => void;
      /** How canLeave answers from now on. */
      setLeave: (mode: LeaveMode) => void;
    };
    /** Every canLeave question: `from>to`. */
    __leaveCalls: string[];
    /** How many slow (async) canLeave answers have been given. */
    __leaveAnswers: number;
  }
}
window.__leaveCalls = [];
window.__leaveAnswers = 0;

function App() {
  const [nav, setNav] = useState<NavigateTo | undefined>(
    q.get('nav') ? { node: q.get('nav') as string, nonce: 1 } : undefined,
  );
  const [badges, setBadges] = useState<Record<string, string>>(
    q.get('badge') ? { 'a/a2': '7', 'a/a4': '12345', b: '3' } : {},
  );
  const leave = useRef<LeaveMode>('yes');
  const nonce = useRef(q.get('nav') ? 1 : 0);
  window.__app = {
    navigate: (node, force) =>
      setNav({ node, nonce: ++nonce.current, ...(force ? { force } : {}) }),
    request: (node, n, force) => setNav({ node, nonce: n, ...(force ? { force } : {}) }),
    setBadges,
    setLeave: (m) => (leave.current = m),
  };
  const canLeave = (change: { from: string; to: string | null }) => {
    window.__leaveCalls.push(`${change.from}>${change.to}`);
    const m = leave.current;
    if (m === 'yes') return true;
    if (m === 'no') return false;
    // 'slow-yes' answers late enough for a test to do something else meanwhile
    const ms = m === 'slow-yes' ? 400 : 60;
    return new Promise<boolean>((resolve) =>
      setTimeout(() => {
        window.__leaveAnswers++;
        resolve(m === 'async-yes' || m === 'slow-yes');
      }, ms),
    );
  };
  return (
    <WheelNav
      tree={buildTree()}
      pages={PAGES}
      pageFor={pageFor}
      onOpenChange={(n) => log(`open:${n}`)}
      onStep={() => log('step')}
      onPage={(p) => log(`page:${p}`)}
      {...(q.get('start') ? { startNode: q.get('start') as string } : {})}
      {...(q.get('remember') ? { rememberKey: 'e2e-last' } : {})}
      {...(q.get('shortcuts') ? { shortcutsStorageKey: 'e2e-shortcuts' } : {})}
      {...(q.get('badge') ? { badge: (node: NavNode) => badges[node.id] } : {})}
      {...(q.get('leave') ? { canLeave } : {})}
      {...(q.get('own') ? { ownGestureSelector: '.own-gesture' } : {})}
      {...(q.get('keys') ? { keyboardEscape: true, keyboardArrows: true } : {})}
      {...(nav ? { navigateTo: nav } : {})}
    />
  );
}

createRoot(document.getElementById('root')!).render(<App />);
