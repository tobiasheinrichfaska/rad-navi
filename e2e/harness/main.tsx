// Test harness: mounts WheelNav with the fixed tree. Options come from the query string:
//   remember=1   rememberKey set (remember=inline: with a rememberStorage made anew on every render,
//                its writes counted in window.__storeWrites; remember=swap, wave 80: two stores in window.__stores,
//                window.__app.setStore(i) hands the second over at run time; wave 82: window.__app.setRememberKey(key)
//                changes the `rememberKey` prop at run time, the key starts as 'e2e-last')      shortcuts=1   shortcutsStorageKey set
//                wave 91: window.__app.setShortcutsKey(key | undefined) changes `shortcutsStorageKey` at run time
//   openlabel=1   onOpenChange records the label it closed over (window.__openLabels; window.__app.setOpenLabel(label)
//                gives the app a new onOpenChange function, window.__openRendered is the label of the last commit; wave 91;
//                wave 182: onStep and onPage close over it as well, window.__stepLabels)
//   badge=1 badge texts (window.__app.setBadges)   leave=1 canLeave (window.__app.setLeave, window.__leaveCalls;
//                wave 109: window.__app.setLeaveEnabled(false) takes the `canLeave` prop away at run time, true gives it back;
//                window.__leaveRendered reads 'off' while it is away; wave 162: window.__leaveStates holds `history.state` as JSON at
//                every question, so a test sees the history entry the question is asked in)
//                leave=view: canLeave opens a question that is a view of its own on the page (`useInnerLevel`; data-testid
//                question, `data-registered` once Back closes it, buttons "Stay" and "Leave"); leave=address: the same, whether it is open stands in the address
//                (`&question=1`, set with `replaceState`), as with the search params of a router (wave 200)
//   router=<where>-<hears>-<ms>  a stand-in for a router that keeps the open state of the views (wave 202): in the address
//                (`replaceState`; where `address`) or in the state of the entry (`entry`; `kept`: the other fields of that
//                state stay, wave 204), told of a step before the wheel
//                (hears `before`) or after it (`after`), rendering at once (ms `0`) or so many ms later. Every page has the
//                views "Open list" (closed by "Close list") and "Open editor", whose `back` asks with the view "discard";
//                canLeave (with leave=router) asks with the view "question" (buttons "Stay" and "Leave"; one that has gone
//                counts as a "no", an effect on its state); data-testid list / editor / discard / question.
//                Wave 204: anew=1: the component of a view is mounted whenever it opens; asks=react: discard and question
//                stand in React. Wave 206: where `pushed`: a view that opens adds an entry of its own with its address
//                (`pushState`, a link), and one that closes goes back (`history.back()`); "discard" has the button "Go on".
//                Wave 208: "Open form": a view whose `back` asks with "discard", and the button "Discard" of that closes both,
//                as the README recommends for a view with a route of its own
//                Wave 214: hint=1: the form has a view "hint" in it, which is open whenever the form appears
//                Wave 216: tip=1: a view "tip" after the form, in React and open whenever the page appears (button
//                "Close tip"); where `replaced`: as `address`, but the form adds an entry of its own and closes with `replace`
//   keys=1 keyboardEscape + keyboardArrows   (window.__app.navigate(node) = navigateTo)
//   start=<node id>   startNode (a page open from the start), e.g. start=b/b2
//   noreal=1          pageFor returns nothing: an open page shows the package's placeholder
//   own=1             ownGestureSelector=".own-gesture"; the pages get a sideways scrolling box, a canvas,
//                     an `.own-gesture` box (each focusable, data-testid scroller / canvas / own) and a
//                     popover (button "Show popover"); own=more (wave 75): only a box with
//                     `overflow-x: scroll` (scroller-always) and a `<video>` (video), plus ownGestureSelector as above
//   portal=1          the pages get an input (aria-label "Portal field") rendered with createPortal into document.body: a touch on it
//                     reaches the page swipe through React's tree, but its composed path never passes the swipe area (wave 79)
//                     (wave 80: also a box with `overflow-x: scroll` and a wide child span, data-testid portal-box / portal-span, at top 300:
//                     a touch on the span walks up to the box only through `parents`, the box being outside the swipe area as well)
//   portal=shadow     (wave 114) a portal into document.body, outside the swipe area, that holds a `ShadowField` host (data-testid
//                     shadow-host; a swipe on its input must stay its own: the first entry of the composed path is the node inside the shadow root)
//   ownempty=1        (wave 114) ownGestureSelector='' (an empty string is allowed and means none: `matches` would throw on a selector ending in a comma)
//   wide=1            the pages get a block 1200 px wide with no scroll box of its own around it, so the page's scroll box
//                     (`data-page-scroll`) overflows sideways (data-testid wide; wave 75)
//   roles=1           the pages get a focusable role=searchbox and role=spinbutton element (data-testid searchbox, spinbutton; wave 94: `KEY_OWNERS`)
//   shadow=1          the pages get a custom host with an open shadow root holding an input (aria-label
//                     "Shadow field"; also a button "Shadow popover button" opening a popover="auto" in the same shadow root), a toast popover="manual" with a button inside (own=1, "Toast button")
//                     (wave 85: with own set the host itself is an `.own-gesture` box and the shadow root also holds a plain
//                     paragraph `#plain`: a touch on it has an ancestor outside the shadow root that is its own gesture)
//   status=<text>    the app's `status` line; silent=1 texts with shortcutAssigned and shortcutRemoved ''
//                     (an empty text switches the announcement off); quietremove=1: only shortcutRemoved ''
//   dyntexts=1        texts = { navigation: <label> }, the label changes at run time with window.__app.setNavLabel (wave 80)
//   removetexts=1     texts with an own shortcutDelete ("Take it off") and shortcutRemovedFrom ("Off: <hub>") (wave 178)
//   (dyntexts, silent, quietremove and removetexts all set the one prop `texts`: combined, one object replaces the other,
//    they are not merged; the spread that stands last in the JSX below wins: removetexts, silent, then quietremove, then dyntexts)
//   longname=1        page a1 gets a long unbreakable name (LONG_NAME in tree.ts)
//   widenames=1       the pages of area a get wide names (WIDE_NAMES in tree.ts: MMMMMMMM, CJK, WWWWWWWWWWWW, flags);
//                     widenames=emoji: names of emoji only (keycaps, faces, families, flags)
//   names=A|B|C|D     the four pages of area a get exactly these names (split at |; wave 57)
//   font=inter|liberation|dejavu  every font-family on the page is forced to Inter, Liberation Sans (Arial metrics) or DejaVu Sans
//                     (wave 57: the width table does not depend on what system-ui resolves to)
//   tall=1           the document behind the wheels is 3000 px tall (page scroll chaining tests)
//   strict=1         the app inside <StrictMode> (effects run twice in the development bundle)
//   tiny=pages|areas|one|flat|boxfirst|ringareas|nested  the smallest trees: one area with two pages, two areas with one page each, one page,
//                     flat: three pages directly in the root ring, no area (wave 70); boxfirst: the container c/box is the
//                     first page of the first group, the wheel stands on it at t = 0 (wave 73); ringareas: the inner ring
//                     of the container c/box has areas of its own, p and q (wave 180); nested: that inner ring also holds
//                     a container of its own, c/box/deep (wave 184)
//   big=1             a tree of 6 areas with 40 pages each (BIG_PAGES in tree.ts: node ids g1/p000 to g6/p239, names P000 to P239; wave 74)
//   levels=1          page b3 (Details) holds two inner levels, one inside the other (buttons "Open list" and "Open chat",
//                     data-testid list / chat); levels=open: both are open when the page mounts (wave 184);
//                     levels=kept: the chat is kept in an <Activity>, rendered hidden before it is opened (wave 186; also a
//                     button "Open both": the list and the chat in one update); with memo=1 the chat is not rendered again
//                     when it is shown (wave 188);
//                     levels=panel: a panel that keeps its content (list and chat) in an <Activity>, buttons "Open panel"
//                     and "Close panel" (wave 188);
//                     levels=panes: list and chat, each in an <Activity> of its own; window.__setPanes(true/false) shows
//                     and hides both in one update (wave 188);
//                     levels=quick&by=flush|layout|mount|host: the list opens the chat at once, in a commit of its own, and
//                     the chat's hook stands before the list's (wave 188, see `QuickChat`)
//                     levels=beside&by=mount|later|hidden: a list and after it a dialog, side by side, button "Open both"
//                     (wave 190, see `Beside`); levels=apart: a chat kept in an <Activity> with a state of its own (buttons
//                     "Show chat", "Hide chat") and beside it a list that is mounted open ("Open list"; wave 190)
//                     levels=ask: an editor whose `back` does not close it but opens a question, a view of its own
//                     (buttons "Open editor", "Discard", "Keep"; data-testid editor / question; wave 192)
//                     levels=folders: one view for a tree of folders, whose `back` goes one folder up (button "Deeper";
//                     data-testid folder, `data-depth`; wave 208)
//   longnext=1        page a3 (the next neighbour of a2) gets the long name too
//   inshadow=1        the whole app inside an open shadow root (wave 186)
//   activity=1        WheelNav inside <Activity> (window.__app.setHidden(true/false) hides and shows it)
//   hidden0=1         with activity=1: the Activity is hidden from the first render (wave 63: WheelNav is mounted hidden,
//                     its effects run at the first show)
//   nav=<node id>     a navigateTo request (nonce 1) that is there on the first render
//   jump=<node id>    jumpTarget returns this id (read at every render; window.__app.setJump(id) changes what
//                     it returns without a render, undefined = no target); extra=1 an extraAction
//                     (label "Extra", logs `extra`; extra=empty: the label is '', wave 80; extra=long: a long label, wave 81)
//                     (wave 62: a probe inside the Activity counts its effect cleanups in window.__activityCleanups: when it
//                     went up after a hide, the passive cleanups of that flush, WheelNav's too, have run)
//   jumplate=1        with jump=<id>: `jumpTarget` is not given at mount (the first renders have no jump target);
//                     window.__app.setJumpEnabled(true) hands the function over later (wave 92: the minute tick starts only then)
//   form=1            the whole app inside a <form> whose submit is logged as `submit` and cancelled (wave 88: a <button> of the
//                     package without type="button" would submit it)
//   window.__throw = { onStep: true, ... } makes that app callback throw from then on (wave 68, `callback-throws.spec.ts`);
//   throw=1 (query option) must be set as well for pageComponent (the page body that can throw) and onShortcutsChange
//   (wave 130: without it neither is wired in and `window.__throw` has no effect on them); the callbacks:
//   onOpenChange, onStep, onPage, pageFor (the function), pageComponent (the page component while rendering), jumpTarget,
//   onShortcutsChange, canLeave (a throw), canLeaveReject (a rejected promise); unhandled rejections are logged `rejection: ...`
//   openret=1         onOpenChange hands back a Promise (like an async function does; wave 83, `callback-throws.spec.ts`):
//                     WheelNav must not return it from its effect, or React takes it for the cleanup
//   (wave 85: no new option, see shadow=1 for `#plain`)
//   (wave 84: no new option; `leaks.spec.ts` counts timers and observers with its own init script)
//   window.__unmount() unmounts the whole app (wave 60: answers that come after an unmount)
// Everything the app sees (open page changes, steps, pages) is logged on window.__log.
import {
  Activity,
  StrictMode,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { WheelNav, useInnerLevel, type NavNode, type NavigateTo } from '../../src/index.ts';
import { PAGES, buildTree } from './tree.ts';

declare global {
  interface Window {
    __log: string[];
    /** Callbacks that throw from now on (see the header; set by the test, read at every call). */
    __throw?: Record<string, boolean>;
  }
}
const q = new URLSearchParams(location.search);
const FONTS: Record<string, string> = {
  inter: 'Inter',
  liberation: '"Liberation Sans", Arimo, Arial',
  dejavu: '"DejaVu Sans"',
};
const forced = FONTS[q.get('font') ?? ''];
if (forced) {
  const style = document.createElement('style');
  style.textContent = `* { font-family: ${forced} !important; }`;
  document.head.appendChild(style);
}
// `tall=1`: the document behind the wheels can scroll (page scroll chaining test)
if (q.get('tall')) document.body.style.minHeight = '3000px';
window.__log = [];
const log = (s: string) => window.__log.push(s);
window.addEventListener('error', (e) => log(`error: ${e.message}`));
window.addEventListener('unhandledrejection', (e) => log(`rejection: ${String(e.reason)}`));
/** Throws when the test switched this callback to throwing (`window.__throw`). */
const boom = (what: string) => {
  if (window.__throw?.[what]) throw new Error(`boom ${what}`);
};

/** A page component that can throw while it renders. */
function PageBody({ children }: { children: ReactNode }) {
  boom('pageComponent');
  return <>{children}</>;
}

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

/** `levels=...`: a view that opens a view inside it; the parent (list) registers its level itself, the child (chat) too. */
function Levels({ names }: { names: readonly string[] }) {
  const [name, ...inner] = names;
  const [open, setOpen] = useState(q.get('levels') === 'open');
  useInnerLevel(open, () => {
    log(`close ${name}`);
    setOpen(false);
  });
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open {name}
      </button>
      {open && (
        <section data-testid={name}>
          {inner.length > 0 ? <Levels names={inner} /> : 'the end'}
        </section>
      )}
    </div>
  );
}

/** `levels=kept`: the chat's view, always open for `useInnerLevel`: whether it is shown is up to the `<Activity>` around it. */
function ChatBody({ back }: { back: () => void }) {
  useInnerLevel(true, back);
  return <section data-testid="chat">the end</section>;
}
const ChatBodyMemo = memo(ChatBody);

/** `levels=kept`: a list and a chat that keeps its state in an `<Activity>`: React renders it before it is opened. */
function KeptChat() {
  const [list, setList] = useState(false);
  const [chat, setChat] = useState(false);
  useInnerLevel(list, () => {
    log('close list');
    setList(false);
  });
  const closeChat = useCallback(() => {
    log('close chat');
    setChat(false);
  }, []);
  window.__closeChat = () => setChat(false); // the app's own way, not Back or Esc (wave 188)
  const Chat = q.get('memo') ? ChatBodyMemo : ChatBody;
  return (
    <div>
      <button type="button" onClick={() => setList(true)}>
        Open list
      </button>
      <button type="button" onClick={() => setChat(true)}>
        Open chat
      </button>
      <button
        type="button"
        onClick={() => {
          setList(true);
          setChat(true);
        }}
      >
        Open both
      </button>
      {list && <section data-testid="list">the list</section>}
      <Activity mode={chat ? 'visible' : 'hidden'}>
        <Chat back={closeChat} />
      </Activity>
    </div>
  );
}

/** `levels=panel`: what is open inside the panel stays open while the panel is closed. */
function Panel() {
  const [open, setOpen] = useState(false);
  useInnerLevel(open, () => {
    log('close panel');
    setOpen(false);
  });
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open panel
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        Close panel
      </button>
      <Activity mode={open ? 'visible' : 'hidden'}>
        <Levels names={['list', 'chat']} />
      </Activity>
    </div>
  );
}

/** `levels=panes`: two views side by side that are hidden and shown together. */
function Panes() {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    window.__setPanes = (to) => flushSync(() => setShown(to)); // with all effects
  }, []);
  return ['list', 'chat'].map((name) => (
    <Activity key={name} mode={shown ? 'visible' : 'hidden'}>
      <Levels names={[name]} />
    </Activity>
  ));
}

/** A view that is only told whether it is open. */
function Told({ name, open, close }: { name: string; open: boolean; close: () => void }) {
  useInnerLevel(open, () => {
    log(`close ${name}`);
    close();
  });
  return open && <section data-testid={name}>{name}</section>;
}

/**
 * `levels=quick`: the button "Open list" opens the list and at once the chat, each in a commit of its own, both in one
 * task: by `flushSync` or by a layout effect of the list (mount: the list is open from the start). The chat's hook runs
 * before the list's, in the same component or (host) in one that is rendered before the list, like a dialog host.
 */
function QuickChat() {
  const by = q.get('by');
  const [list, setList] = useState(by === 'mount');
  const [chat, setChat] = useState(false);
  const own = by !== 'host';
  useInnerLevel(own && chat, () => {
    log('close chat');
    setChat(false);
  });
  useInnerLevel(own && list, () => {
    log('close list');
    setList(false);
  });
  useLayoutEffect(() => {
    if (list && by !== 'flush') setChat(true);
  }, [list, by]);
  const openList = () => {
    if (by !== 'flush') return setList(true);
    flushSync(() => setList(true));
    flushSync(() => setChat(true));
  };
  return (
    <div>
      <button type="button" onClick={openList}>
        Open list
      </button>
      {own ? (
        <>
          {list && <section data-testid="list">the list</section>}
          {chat && <section data-testid="chat">the end</section>}
        </>
      ) : (
        <>
          <Told name="chat" open={chat} close={() => setChat(false)} />
          <Told name="list" open={list} close={() => setList(false)} />
        </>
      )}
    </div>
  );
}

/**
 * `levels=beside`: the list stands before the dialog in the page, but its component is the younger one: it is mounted open
 * (mount), came later, closed (later), or stands in an `<Activity>` that is hidden at first (hidden).
 */
function Beside() {
  const by = q.get('by');
  const [list, setList] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => setLoaded(true), []);
  const theList = <Told name="list" open={by === 'hidden' || list} close={() => setList(false)} />;
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          setList(true);
          setDialog(true);
        }}
      >
        Open both
      </button>
      {by === 'hidden' && <Activity mode={list ? 'visible' : 'hidden'}>{theList}</Activity>}
      {by === 'mount' && list && theList}
      {by === 'later' && loaded && theList}
      <Told name="dialog" open={dialog} close={() => setDialog(false)} />
    </div>
  );
}

/** `levels=apart`: showing the chat renders neither its view nor the list, so only the effects say when it appears. */
function Apart() {
  return (
    <div>
      <ApartChat />
      <ApartList />
    </div>
  );
}
function ApartChat() {
  const [shown, setShown] = useState(false);
  const close = useCallback(() => {
    log('close chat');
    setShown(false);
  }, []);
  return (
    <div>
      <button type="button" onClick={() => setShown(true)}>
        Show chat
      </button>
      <button type="button" onClick={() => setShown(false)}>
        Hide chat
      </button>
      <Activity mode={shown ? 'visible' : 'hidden'}>
        <ChatBodyMemo back={close} />
      </Activity>
    </div>
  );
}
function ApartList() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open list
      </button>
      {open && <Told name="list" open close={() => setOpen(false)} />}
    </div>
  );
}

/** `levels=ask`: a view that asks before it closes. */
function Asking() {
  const [editor, setEditor] = useState(false);
  const [question, setQuestion] = useState(false);
  useInnerLevel(editor, () => {
    log('ask');
    setQuestion(true);
  });
  return (
    <div>
      <button type="button" onClick={() => setEditor(true)}>
        Open editor
      </button>
      {editor && <section data-testid="editor">the editor</section>}
      {question && <Told name="question" open close={() => setQuestion(false)} />}
      <button type="button" onClick={() => setQuestion(false)}>
        Keep
      </button>
      <button
        type="button"
        onClick={() => {
          setQuestion(false);
          setEditor(false);
        }}
      >
        Discard
      </button>
    </div>
  );
}

/** `levels=folders`: a view of many stages, which stays open until Back has gone through all of them. */
function Folders() {
  const [depth, setDepth] = useState(0);
  useInnerLevel(depth > 0, () => setDepth((d) => d - 1));
  return (
    <div>
      <button type="button" onClick={() => setDepth((d) => d + 1)}>
        Deeper
      </button>
      <p data-testid="folder" data-depth={depth}>
        folder {depth}
      </p>
    </div>
  );
}

/** `leave=view`, `leave=address`: the question that `canLeave` asks; what Back closes counts as a "no". */
let answer: ((yes: boolean) => void) | undefined;
let showQuestion: (shown: boolean) => void = () => {};
function LeaveQuestion() {
  const inAddress = () => new URLSearchParams(location.search).has('question');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    showQuestion = (shown) => {
      if (q.get('leave') === 'address') {
        const url = new URL(location.href);
        if (shown) url.searchParams.set('question', '1');
        else url.searchParams.delete('question');
        history.replaceState(history.state, '', url);
      }
      setOpen(shown);
    };
    const onPop = () => setOpen(inAddress());
    if (q.get('leave') === 'address') window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const choose = (yes: boolean) => {
    showQuestion(false);
    answer?.(yes);
  };
  useInnerLevel(open, () => {
    log('close question');
    choose(false);
  });
  const section = useRef<HTMLElement | null>(null);
  // the effect after that of the hook: a Back closes the question from now on (it is painted before)
  useEffect(() => section.current?.setAttribute('data-registered', ''), [open]);
  if (!open) return null;
  return (
    <section ref={section} data-testid="question">
      <button type="button" onClick={() => choose(false)}>
        Stay
      </button>
      <button type="button" onClick={() => choose(true)}>
        Leave
      </button>
    </section>
  );
}

/** `router=…`: what the router knows of the current entry, and who shows it. */
const [routerWhere, routerHears, routerMs] = (q.get('router') ?? '').split('-');
const entryState = () => ({ search: location.search, state: history.state as unknown });
const routed = new Set<(entry: ReturnType<typeof entryState>) => void>();
const renderRouted = () => routed.forEach((show) => show(entryState()));
const onRouterStep = () => {
  if (routerMs === '0') renderRouted();
  else setTimeout(renderRouted, Number(routerMs));
};
if (routerHears === 'before') window.addEventListener('popstate', onRouterStep);
/** Is this view open, and a function that opens or closes it with a `replace` of the router. */
function useRouted(name: string): [boolean, (on: boolean) => void] {
  const [entry, setEntry] = useState(entryState);
  useEffect(() => {
    routed.add(setEntry);
    return () => void routed.delete(setEntry);
  }, []);
  const pushed = routerWhere === 'pushed' || (routerWhere === 'replaced' && name === 'form');
  const inAddress = ['address', 'pushed', 'replaced'].includes(routerWhere!);
  const set = (on: boolean) => {
    if (routerWhere === 'pushed' && !on) return history.back();
    const url = new URL(location.href);
    if (inAddress) {
      if (on) url.searchParams.set(name, '1');
      else url.searchParams.delete(name);
    }
    if (routerWhere === 'kept') {
      const { [name]: _, ...others } = history.state as Record<string, unknown>;
      history.replaceState(on ? { ...others, [name]: 1 } : others, '', url);
    }
    // else the state is the router's own: the mark of the wheel is gone from it
    else if (pushed && on) history.pushState(null, '', url);
    else history.replaceState(routerWhere === 'entry' && on ? { [name]: 1 } : null, '', url);
    renderRouted();
  };
  return [
    inAddress
      ? new URLSearchParams(entry.search).has(name)
      : !!(entry.state as Record<string, unknown> | null)?.[name],
    set,
  ];
}

const useAsks = q.get('asks') === 'react' ? () => useState(false) : useRouted;

/** `router=…`: a view, its component always there or (`anew=1`) mounted whenever it opens. */
interface RoutedViewProps {
  name: string;
  open: boolean;
  /** What Back calls. */
  back: () => void;
  children?: ReactNode;
}
function AlwaysThere({ name, open, back, children }: RoutedViewProps) {
  useInnerLevel(open, () => {
    log(`close ${name}`);
    back();
  });
  return (
    open && (
      <section data-testid={name} data-view={name}>
        {children}
      </section>
    )
  );
}
function RoutedView(view: RoutedViewProps) {
  return (!q.get('anew') || view.open) && <AlwaysThere {...view} />;
}

/** `hint=1`, `tip=1`: a view that is open from the start of the one it stands in, or of the page. */
function Hint({ name }: { name: string }) {
  const [open, setOpen] = useState(true);
  return (
    <RoutedView name={name} open={open} back={() => setOpen(false)}>
      <button type="button" onClick={() => setOpen(false)}>
        {`Close ${name}`}
      </button>
    </RoutedView>
  );
}

/** `router=…`: the views of every page. */
function RoutedViews() {
  const [list, setList] = useRouted('list');
  const [discard, setDiscard] = useAsks('discard');
  const [question, setQuestion] = useAsks('question');
  const [editor, setEditor] = useState(false);
  const [form, setForm] = useRouted('form');
  const sure = useRef(false);
  useEffect(() => {
    showQuestion = setQuestion;
  });
  useEffect(() => {
    if (question) return;
    answer?.(false);
    answer = undefined;
  }, [question]);
  return (
    <div>
      <button type="button" onClick={() => setList(true)}>
        Open list
      </button>
      <button type="button" onClick={() => setEditor(true)}>
        Open editor
      </button>
      <button
        type="button"
        onClick={() => {
          sure.current = false;
          setForm(true);
        }}
      >
        Open form
      </button>
      <RoutedView name="list" open={list} back={() => setList(false)}>
        <button type="button" onClick={() => setList(false)}>
          Close list
        </button>
      </RoutedView>
      <RoutedView name="editor" open={editor} back={() => setDiscard(true)} />
      <RoutedView
        name="form"
        open={form}
        back={() => (sure.current ? setForm(false) : setDiscard(true))}
      />
      {form && q.get('hint') && <Hint name="hint" />}
      {q.get('tip') && <Hint name="tip" />}
      <RoutedView name="discard" open={discard} back={() => setDiscard(false)}>
        <button type="button" onClick={() => setDiscard(false)}>
          Go on
        </button>
        <button
          type="button"
          onClick={() => {
            sure.current = true;
            setDiscard(false);
            setForm(false);
          }}
        >
          Discard
        </button>
      </RoutedView>
      <RoutedView name="question" open={question} back={() => setQuestion(false)}>
        <button type="button" onClick={() => setQuestion(false)}>
          Stay
        </button>
        <button
          type="button"
          onClick={() => {
            answer?.(true);
            setQuestion(false);
          }}
        >
          Leave
        </button>
      </RoutedView>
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
      <div
        data-testid="editable"
        contentEditable
        suppressContentEditableWarning
        style={{ height: 36 }}
      >
        editable text
      </div>
      <div
        data-testid="slider"
        role="slider"
        tabIndex={0}
        aria-valuenow={5}
        aria-valuemin={0}
        aria-valuemax={10}
        style={{ height: 36 }}
      >
        slider
      </div>
      <div data-testid="tabs" role="tablist" style={{ height: 36 }}>
        tabs
      </div>
      <button type="button" popoverTarget="pop">
        Show popover
      </button>
      <div id="pop" popover="auto">
        Popover text
      </div>
      <button type="button" popoverTarget="toast" popoverTargetAction="show">
        Show toast
      </button>
      <div id="toast" popover="manual">
        Toast text <button type="button">Toast button</button>
      </div>
      <p data-testid="plain" tabIndex={0} style={{ height: 60 }}>
        plain text
      </p>
    </div>
  );
}

/** More things with their own touch (`own=more`, wave 75): kept apart so that `own=1` keeps its layout on a phone screen. */
function OwnMore() {
  return (
    <div>
      <div
        data-testid="scroller-always"
        tabIndex={0}
        style={{ overflowX: 'scroll', width: 300, height: 60, border: '1px solid gray' }}
      >
        <div style={{ width: 900, height: 30 }}>wide content, scrollbar always</div>
      </div>
      <video data-testid="video" tabIndex={0} width={300} height={60} />
    </div>
  );
}

/** A host element whose shadow root holds an input: the window sees the host as the key's target. */
function ShadowField() {
  const done = useRef<ShadowRoot | null>(null);
  return (
    <div
      data-testid="shadow-host"
      className={q.get('own') ? 'own-gesture' : undefined}
      ref={(el) => {
        if (el && !done.current) {
          done.current = el.attachShadow({ mode: 'open' });
          const input = document.createElement('input');
          input.setAttribute('aria-label', 'Shadow field');
          done.current.appendChild(input);
          // a popover and the button that opens it, both inside the shadow root
          const tpl = document.createElement('template');
          tpl.innerHTML =
            '<button type="button" popovertarget="sp">Shadow popover button</button>' +
            '<div id="sp" popover="auto">Shadow popover text</div>' +
            '<div id="sce" contenteditable="true" style="height:36px">shadow editable</div>' +
            '<canvas id="sc" tabindex="0" width="300" height="40" style="display:block;background:#ddd"></canvas>' +
            (q.get('own')
              ? '<p id="plain" style="height:36px;margin:0">shadow plain text</p>'
              : '');
          done.current.appendChild(tpl.content);
        }
      }}
    />
  );
}

function pageFor(page: string) {
  boom('pageFor');
  if (q.get('throw')) return <PageBody>Page {PAGES[page]?.name}</PageBody>;
  if (q.get('noreal')) return undefined; // the app has no content for any page: the placeholder
  if (page === 'b3' && q.get('levels') === 'kept') return <KeptChat />;
  if (page === 'b3' && q.get('levels') === 'panel') return <Panel />;
  if (page === 'b3' && q.get('levels') === 'panes') return <Panes />;
  if (page === 'b3' && q.get('levels') === 'quick') return <QuickChat />;
  if (page === 'b3' && q.get('levels') === 'beside') return <Beside />;
  if (page === 'b3' && q.get('levels') === 'apart') return <Apart />;
  if (page === 'b3' && q.get('levels') === 'ask') return <Asking />;
  if (page === 'b3' && q.get('levels') === 'folders') return <Folders />;
  if (page === 'b3') return q.get('levels') ? <Levels names={['list', 'chat']} /> : <Detail />;
  if (page === 'b2') return <Anchors />;
  return (
    <div>
      <h2>Page {PAGES[page]?.name}</h2>
      <input aria-label="Notes" />
      {['view', 'address'].includes(q.get('leave') ?? '') && <LeaveQuestion />}
      {q.get('router') && <RoutedViews />}
      {q.get('tall') && <div style={{ height: 2000 }} data-tall-content="" />}
      {q.get('own') === 'more' ? <OwnMore /> : q.get('own') && <OwnThings />}
      {q.get('roles') && (
        <div>
          <div data-testid="searchbox" role="searchbox" tabIndex={0} style={{ height: 36 }}>
            searchbox
          </div>
          <div
            data-testid="spinbutton"
            role="spinbutton"
            tabIndex={0}
            aria-valuenow={3}
            style={{ height: 36 }}
          >
            spinbutton
          </div>
        </div>
      )}
      {q.get('wide') && (
        <div data-testid="wide" style={{ width: 1200, height: 60 }}>
          content wider than the page (no box of its own around it)
        </div>
      )}
      {q.get('shadow') && <ShadowField />}
      {q.get('portal') === 'shadow' &&
        createPortal(
          <div style={{ position: 'fixed', left: 20, top: 450, width: 300, zIndex: 5000 }}>
            <ShadowField />
          </div>,
          document.body,
        )}
      {q.get('portal') === '1' &&
        createPortal(
          <input
            aria-label="Portal field"
            data-testid="portal-field"
            style={{ position: 'fixed', left: 20, top: 200, width: 300, height: 40, zIndex: 5000 }}
          />,
          document.body,
        )}
      {q.get('portal') === '1' &&
        createPortal(
          <div
            data-testid="portal-box"
            style={{
              position: 'fixed',
              left: 20,
              top: 300,
              width: 300,
              height: 50,
              overflowX: 'scroll',
              zIndex: 5000,
              background: '#eee',
            }}
          >
            <span data-testid="portal-span" style={{ display: 'inline-block', width: 900 }}>
              wide content in a box outside the swipe area
            </span>
          </div>,
          document.body,
        )}
    </div>
  );
}

type LeaveMode = 'yes' | 'no' | 'async-yes' | 'async-no' | 'held-yes';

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
      /** Answers the oldest question that 'held-yes' keeps waiting: "yes". */
      resolve: () => void;
      /** `leave=1`: from now on the app gives `canLeave` (true) or no longer (false); renders (wave 109). */
      setLeaveEnabled: (enabled: boolean) => void;
      /** A new label for `canLeave`: the app re-renders with a new `canLeave` function that closes over it (wave 62). */
      setLeaveLabel: (label: string) => void;
      /** `activity=1`: hides (true) or shows the wheel in an <Activity>. */
      setHidden: (hidden: boolean) => void;
      /** `jump=<id>`: what `jumpTarget` answers from now on (no render of its own). */
      setJump: (id: string | undefined) => void;
      /** `jumplate=1`: from now on the app gives `jumpTarget` (true) or no longer (false); renders (wave 92). */
      setJumpEnabled: (enabled: boolean) => void;
      /** `remember=swap`: from now on `rememberStorage` is store `i` of `window.__stores` (wave 80). */
      setStore: (i: number) => void;
      /** `dyntexts=1`: a new `texts` object with this label of the region (wave 80). */
      setNavLabel: (label: string) => void;
      /** `remember=...`: from now on `rememberKey` is this key (wave 82). */
      setRememberKey: (key: string) => void;
      /** `shortcuts=1`: from now on `shortcutsStorageKey` is this key (undefined: no key; wave 91). */
      setShortcutsKey: (key: string | undefined) => void;
      /** `openlabel=1`: a new label for `onOpenChange`: the app re-renders with a new function that closes over it (wave 91). */
      setOpenLabel: (label: string) => void;
    };
    /** Every canLeave question: `from>to`. */
    __leaveCalls: string[];
    /** `JSON.stringify(history.state)` at every canLeave question, parallel to `__leaveCalls` (wave 162: the history stands on the page's entry before the question). */
    __leaveStates: string[];
    /** The label the asked `canLeave` function closed over, per question (wave 62: which render's function was called). */
    __leaveLabels: string[];
    /** The `leaveLabel` of the last commit of App (wave 63: a test waits until WheelNav has the new canLeave). */
    __leaveRendered: string;
    /** `openlabel=1`: the label the asked `onOpenChange` function closed over, per call (wave 91: which render's function was called). */
    __openLabels: string[];
    /** `openlabel=1`: the same for `onStep` (`step:<label>`) and `onPage` (`page:<label>`; wave 182). */
    __stepLabels: string[];
    /** The `openLabel` of the last commit of App (wave 91: a test waits until WheelNav has the new onOpenChange). */
    __openRendered: string;
    /** Unmounts the app (the root is gone, the page stays). */
    __unmount: () => void;
    /** `activity=1`: how often the effects of a probe inside the Activity were cleaned up (hides, StrictMode). */
    __activityCleanups: number;
    /** ... and how often they were set up (the mount counts, StrictMode twice; wave 188). */
    __activitySetups: number;
    /** `levels=kept`: the app closes the chat itself (wave 188). */
    __closeChat: () => void;
    /** `levels=panes`: shows (true) or hides (false) the two panes in one update (wave 188). */
    __setPanes: (shown: boolean) => void;
    /** How many slow (async) canLeave answers have been given. */
    __leaveAnswers: number;
    /** `remember=swap`: the two stores (plain objects, key to value). */
    __stores: Array<Record<string, string>>;
    /** Writes seen by the inline `rememberStorage` of `remember=inline`. */
    __storeWrites: number;
  }
}
window.__leaveCalls = [];
window.__leaveStates = [];
window.__leaveLabels = [];
window.__leaveRendered = '';
window.__openLabels = [];
window.__stepLabels = [];
window.__openRendered = '';
window.__storeWrites = 0;
window.__stores = [{}, {}];
window.__leaveAnswers = 0;
window.__activityCleanups = 0;
window.__activitySetups = 0;

/** Renders nothing; its cleanup says that a hide has run the passive cleanups of its Activity, its effect that a show has run the effects. */
function ActivityProbe() {
  useEffect(() => {
    window.__activitySetups++;
    return () => {
      window.__activityCleanups++;
    };
  }, []);
  return null;
}

function App() {
  const [nav, setNav] = useState<NavigateTo | undefined>(
    q.get('nav') ? { node: q.get('nav') as string, nonce: 1 } : undefined,
  );
  const [badges, setBadges] = useState<Record<string, string>>(
    q.get('badge') ? { 'a/a2': '7', 'a/a4': '12345', b: '3' } : {},
  );
  const [hidden, setHidden] = useState(!!q.get('hidden0'));
  const [leaveLabel, setLeaveLabel] = useState('first');
  const [leaveEnabled, setLeaveEnabled] = useState(true);
  // an effect of App runs after the effects of WheelNav (a child) in the same commit: by then it has the new canLeave
  useEffect(() => {
    window.__leaveRendered = leaveEnabled ? leaveLabel : 'off';
  }, [leaveLabel, leaveEnabled]);
  const [openLabel, setOpenLabel] = useState('first');
  useEffect(() => {
    window.__openRendered = openLabel;
  }, [openLabel]);
  const [shortcutsKey, setShortcutsKey] = useState<string | undefined>('e2e-shortcuts');
  useEffect(() => {
    // the effects of WheelNav (a child) have run: it hears a step first
    if (routerHears === 'after') window.addEventListener('popstate', onRouterStep);
  }, []);
  const leave = useRef<LeaveMode>('yes');
  const jump = useRef<string | undefined>(q.get('jump') ?? undefined);
  const [jumpEnabled, setJumpEnabled] = useState(!q.get('jumplate'));
  const [storeIndex, setStoreIndex] = useState(0);
  const [navLabel, setNavLabel] = useState('Navigation');
  const [rememberKey, setRememberKey] = useState('e2e-last');
  // the answers 'held-yes' has not given yet (the test gives them, no timer decides when)
  const held = useRef<Array<() => void>>([]);
  const nonce = useRef(q.get('nav') ? 1 : 0);
  window.__app = {
    navigate: (node, force) =>
      setNav({ node, nonce: ++nonce.current, ...(force ? { force } : {}) }),
    request: (node, n, force) => setNav({ node, nonce: n, ...(force ? { force } : {}) }),
    setBadges,
    setLeave: (m) => (leave.current = m),
    resolve: () => held.current.shift()?.(),
    setLeaveLabel,
    setLeaveEnabled,
    setHidden,
    setJump: (id) => (jump.current = id),
    setJumpEnabled,
    setStore: setStoreIndex,
    setNavLabel,
    setRememberKey,
    setShortcutsKey,
    setOpenLabel,
  };
  const canLeave = (change: { from: string; to: string | null }) => {
    window.__leaveCalls.push(`${change.from}>${change.to}`);
    window.__leaveStates.push(JSON.stringify(history.state));
    boom('canLeave');
    if (window.__throw?.canLeaveReject) return Promise.reject(new Error('boom canLeaveReject'));
    window.__leaveLabels.push(leaveLabel);
    if (q.get('leave') !== '1') {
      showQuestion(true);
      return new Promise<boolean>((resolve) => (answer = resolve));
    }
    const m = leave.current;
    if (m === 'yes') return true;
    if (m === 'no') return false;
    // 'held-yes' waits for `window.__app.resolve()`: the test does something else meanwhile
    if (m === 'held-yes')
      return new Promise<boolean>((resolve) =>
        held.current.push(() => {
          window.__leaveAnswers++;
          resolve(true);
        }),
      );
    return new Promise<boolean>((resolve) =>
      setTimeout(() => {
        window.__leaveAnswers++;
        resolve(m === 'async-yes');
      }, 60),
    );
  };
  const wheel = (
    <WheelNav
      tree={buildTree()}
      pages={PAGES}
      pageFor={pageFor}
      onOpenChange={(n) => {
        log(`open:${n}`);
        if (q.get('openlabel')) window.__openLabels.push(openLabel);
        boom('onOpenChange');
        // openret=1: the app callback hands back a Promise (an async function does); WheelNav must not
        // return it from its effect, or React takes it for the cleanup and warns
        if (q.get('openret')) return Promise.resolve() as unknown as void;
      }}
      onStep={() => {
        log('step');
        if (q.get('openlabel')) window.__stepLabels.push(`step:${openLabel}`);
        boom('onStep');
      }}
      onPage={(p) => {
        log(`page:${p}`);
        if (q.get('openlabel')) window.__stepLabels.push(`page:${openLabel}`);
        boom('onPage');
      }}
      {...(q.get('throw')
        ? {
            onShortcutsChange: () => {
              log('shortcuts');
              boom('onShortcutsChange');
            },
          }
        : {})}
      {...(q.get('start') ? { startNode: q.get('start') as string } : {})}
      {...(q.get('remember') ? { rememberKey } : {})}
      {...(q.get('remember') === 'inline'
        ? {
            rememberStorage: {
              getItem: (k: string) => localStorage.getItem(k),
              setItem: (k: string, v: string) => {
                window.__storeWrites++;
                localStorage.setItem(k, v);
              },
            },
          }
        : {})}
      {...(q.get('remember') === 'swap'
        ? {
            rememberStorage: {
              getItem: (k: string) => window.__stores[storeIndex]![k] ?? null,
              setItem: (k: string, v: string) => {
                window.__stores[storeIndex]![k] = v;
              },
            },
          }
        : {})}
      {...(q.get('dyntexts') ? { texts: { navigation: navLabel } } : {})}
      {...(q.get('shortcuts') && shortcutsKey ? { shortcutsStorageKey: shortcutsKey } : {})}
      {...(q.get('badge') ? { badge: (node: NavNode) => badges[node.id] } : {})}
      {...(q.get('leave') && leaveEnabled ? { canLeave } : {})}
      {...(q.get('own') ? { ownGestureSelector: '.own-gesture' } : {})}
      {...(q.get('ownempty') ? { ownGestureSelector: '' } : {})}
      {...(q.get('keys') ? { keyboardEscape: true, keyboardArrows: true } : {})}
      {...(nav ? { navigateTo: nav } : {})}
      {...(q.get('jump') && jumpEnabled
        ? {
            jumpTarget: () => {
              boom('jumpTarget');
              return jump.current;
            },
          }
        : {})}
      {...(q.get('extra')
        ? {
            extraAction: {
              label:
                q.get('extra') === 'empty'
                  ? ''
                  : q.get('extra') === 'long'
                    ? 'Extra action with a very long label'
                    : 'Extra',
              onActivate: () => log('extra'),
            },
          }
        : {})}
      {...(q.get('status') ? { status: q.get('status') as string } : {})}
      {...(q.get('quietremove') ? { texts: { shortcutRemoved: '' } } : {})}
      {...(q.get('silent') ? { texts: { shortcutAssigned: () => '', shortcutRemoved: '' } } : {})}
      {...(q.get('removetexts')
        ? {
            texts: {
              shortcutDelete: 'Take it off',
              shortcutRemovedFrom: (hub: 'lower' | 'upper') => `Off: ${hub}`,
            },
          }
        : {})}
    />
  );
  const shown = q.get('activity') ? (
    <Activity mode={hidden ? 'hidden' : 'visible'}>
      {wheel}
      <ActivityProbe />
    </Activity>
  ) : (
    wheel
  );
  return q.get('form') ? (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        log('submit');
      }}
    >
      {shown}
    </form>
  ) : (
    shown
  );
}

const app = <App />;
const host = document.getElementById('root')!;
const root = createRoot(q.get('inshadow') ? host.attachShadow({ mode: 'open' }) : host);
window.__unmount = () => root.unmount();
root.render(q.get('strict') ? <StrictMode>{app}</StrictMode> : app);
