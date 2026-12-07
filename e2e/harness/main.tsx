// Test harness: mounts WheelNav with the fixed tree. Options come from the query string:
//   remember=1   rememberKey set      shortcuts=1   shortcutsStorageKey set
//   start=<node id>   startNode (a page open from the start), e.g. start=b/b2
// Everything the app sees (open page changes, steps, pages) is logged on window.__log.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WheelNav, useInnerLevel } from '../../src/index.ts';
import { PAGES, buildTree } from './tree.ts';

declare global {
  interface Window {
    __log: string[];
  }
}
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

function pageFor(page: string) {
  if (page === 'b3') return <Detail />;
  if (page === 'b2') return <Anchors />;
  return (
    <div>
      <h2>Page {PAGES[page]?.name}</h2>
    </div>
  );
}

const q = new URLSearchParams(location.search);
createRoot(document.getElementById('root')!).render(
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
  />,
);
