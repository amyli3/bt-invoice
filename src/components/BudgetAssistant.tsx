import { createPortal } from 'react-dom';
import { useState, useRef, useEffect, useLayoutEffect, useCallback, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import { BdsBadge, BdsIcon, BdsButton, BdsPill, BdsText } from '../bds';
import type { Source, SourceCard } from '../budgetSources';
import { useReviewSettings, type ViewerRole, type ContractType } from '../reviewSettings';

/** A grid cell to highlight: `code` is a cost code or `cat:<Category>`; `col` is a column id (orig, rev, com, act, bv, proj, ctt, rvp). */
export type Highlight = { code: string; col: string };
/** One row in an answer that spans several jobs. Selecting it opens that job. */
export type JobRef = { id: string; name: string; value: string; bad?: boolean };
export type AiAction = { label: string; run: () => void };
/** A label and value line in an answer, e.g. "Projected cost  $501,300". */
export type FactRow = { label: string; value: string; bad?: boolean; strong?: boolean; source?: Source };
export type FactSection = { title?: string; rows: FactRow[] };
/** One line of a worked equation. `op` sits in the left column ('−', '+', '÷', '='). */
export type CalcRow = { op?: string; label: string; value: string; strong?: boolean };
/** One or more equations, each a stack of rows that ends in a result row. */
export type Calc = CalcRow[][];

/** Adds a list of items into one equation. Long lists show the first three and fold the rest into "N more". */
export function sumRows(items: { label: string; n: number }[], totalLabel: string, f: (n: number) => string): CalcRow[] {
  const shown = items.length > 4 ? items.slice(0, 3) : items;
  const rest = items.slice(shown.length);
  const rows: CalcRow[] = shown.map((x, i) => ({ op: i ? '+' : undefined, label: x.label, value: f(x.n) }));
  if (rest.length) rows.push({ op: '+', label: `${rest.length} more`, value: f(rest.reduce((a, x) => a + x.n, 0)) });
  rows.push({ op: '=', label: totalLabel, value: f(items.reduce((a, x) => a + x.n, 0)), strong: true });
  return rows;
}

export type AiReply = string | { text: string; highlights?: Highlight[]; scope?: string; jobs?: JobRef[]; actions?: AiAction[]; sections?: FactSection[]; hint?: string; why?: string; suggest?: string[]; calc?: Calc; sources?: Source[]; cites?: Source[]; refs?: { source: Source; sub: string; amount: string }[] };
export type AiMsg = { role: 'user' | 'ai' | 'divider'; text: string; hl?: Highlight[]; scope?: string; jobs?: JobRef[]; actions?: AiAction[]; sections?: FactSection[]; hint?: string; why?: string; suggest?: string[]; calc?: Calc; eq?: Calc; sources?: Source[]; cites?: Source[]; refs?: { source: Source; sub: string; amount: string }[]; rating?: 'up' | 'down'; fb?: { reason: string }; steps?: string[]; retry?: string };
export type AiVariant = 'floating' | 'bar' | 'cell' | 'compare' | 'view';

/** What the assistant is answering about. Defaults to the job open in the picker. */
export type Scope = { kind: 'job' } | { kind: 'all' } | { kind: 'pick'; ids: string[] };

/** A saved conversation. `jobId` is '*' when it spanned several jobs. */
export type Thread = { id: string; title: string; scope: string; jobId: string; when: string; messages: AiMsg[] };

export type ChatUi = {
  leading?: ReactNode;
  selectJob?: (id: string) => void;
  /** Message count at which the user cleared the grid highlights. 'Show me' only appears once they have. */
  hlDismissedAt?: number;
  sourceCard?: (s: Source) => SourceCard | null;
  openSource?: (s: Source, entity?: boolean) => void;
  /** Selecting a citation highlights its row in the grid before any card action. */
  previewSource?: (s: Source | null) => void;
  /** Highlights every row for these cost codes, for an answer that cites many records. */
  highlightCodes?: (codes: string[]) => void;
  history?: { threads: Thread[]; currentJobId: string; newChat: () => void; restore: (id: string) => void; remove: (id: string) => void };
};

export const AI_VARIANTS: { id: AiVariant; label: string; hint: string }[] = [
  { id: 'cell', label: 'Panel & insights', hint: 'The job picker is the only way to change jobs, and the chat follows it. Ask AI opens a docked side panel; sparkles on over-budget cells explain in place, and an "insights" pill in the summary bar lists what to look at' },
  { id: 'compare', label: 'Compare jobs in chat', hint: 'Same panel and insights, but the chat has a job dropdown so you can ask across several jobs without changing the page. The job picker still controls the budget view' },
  { id: 'view', label: 'AI view bar', hint: 'Describe the view you want and the grid filters and switches columns for you' },
  { id: 'floating', label: 'Floating chat', hint: 'Launcher bubble opens a hovering chat box' },
  { id: 'bar', label: 'Floating bar', hint: 'Always-visible prompt bar pinned to the bottom; a thread card expands above it' },
];

/** Three starter questions, chosen by who is looking and which contract type the job is. */
export function suggestionsFor(role: ViewerRole, contract: ContractType): string[] {
  if (role === 'bookkeeper') return contract === 'open-book'
    ? ['How much is left to invoice?', 'How much is spent so far?', 'What changed since the original budget?']
    : ['How much is left to invoice?', 'What is my revised price?', 'What changed since the original budget?'];
  // Prototype testing: each starter opens a different source card (change orders with a pending one, selections and
  // allowance, an invoice with a long list, a variance bill, cost codes with a PO and bills behind them).
  return ['What change orders do I have on this job?', 'Which selections did the client approve?', 'What have I invoiced so far?', 'Which bills did I mark as builder variance?', 'Why is 3100 Framing over budget?', 'Why is 6200 Interior trim and doors over budget?'];
}

export const SUGGESTIONS = [
  'Why is my profit lower than estimated?',
  'Which cost codes are over budget?',
  'Which jobs are over budget?',
  'How much is left to invoice?',
  'What changed since the original budget?',
];

/** Scripted chat state. `answer` maps a question to a reply from the budget data. */
/** What the agent says it is doing while it works. Shown live, then folded into a "Checked in N steps" summary. */
const RUN_STEPS = ['Reading your budget', 'Checking budget growth for cost codes', 'Inspecting cost code estimates', 'Checking budget totals', 'Finishing budget answer'];
const STEP_MS = 450;
/** How many questions can wait while an answer runs. */
export const MAX_QUEUED = 5;

export function useBudgetChat(answer: (q: string) => AiReply, onShow?: () => void, ui: ChatUi = {}) {
  const [messages, setMessages] = useState<AiMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const ansRef = useRef(answer);
  ansRef.current = answer;
  const epoch = useRef(0);
  const lastQ = useRef<string | null>(null);
  // Answers `text` after `delay` ms, unless the thread was stopped or reset in the meantime.
  const start = useCallback((text: string, delay: number) => {
    const e = epoch.current;
    setBusy(true);
    window.setTimeout(() => {
      if (e !== epoch.current) return;
      const r = ansRef.current(text);
      setMessages(m => [...m, typeof r === 'string' ? { role: 'ai', text: r, steps: RUN_STEPS } : { role: 'ai', steps: RUN_STEPS, text: r.text, hl: r.highlights, scope: r.scope, jobs: r.jobs, actions: r.actions, sections: r.sections, hint: r.hint, why: r.why, suggest: r.suggest, calc: r.calc, sources: r.sources, cites: r.cites, refs: r.refs }]);
      setBusy(false);
    }, delay);
  }, []);
  const ask = useCallback((text: string) => {
    lastQ.current = text;
    setMessages(m => [...m, { role: 'user', text }]);
    // Demo hook: "take your time" stalls the reply for 15s so Stop and the slow note can be shown.
    start(text, /take your time/i.test(text) ? 15000 : STEP_MS * RUN_STEPS.length);
  }, [start]);
  // Questions asked while an answer runs wait here, oldest first, and send one at a time (BTNet PR 124037).
  const [queue, setQueue] = useState<string[]>([]);
  const busyRef = useRef(false);
  busyRef.current = busy;
  const send = useCallback((q: string) => {
    const text = q.trim();
    if (!text) return;
    if (busyRef.current) { setQueue(qs => qs.length >= MAX_QUEUED ? qs : [...qs, text]); return; }
    ask(text);
  }, [ask]);
  // When an answer ends, or is stopped, the oldest queued question sends as its own turn.
  useEffect(() => {
    if (busy || queue.length === 0) return;
    const [next, ...rest] = queue;
    setQueue(rest);
    ask(next);
  }, [busy, queue, ask]);
  // Text handed back to the message box: a queued question opened to edit, or the queue when the chat is left.
  const [draftIn, setDraftIn] = useState<{ text: string; n: number } | null>(null);
  const handBack = useCallback((texts: string[]) => { if (texts.length) setDraftIn(d => ({ text: texts.join('\n'), n: (d?.n ?? 0) + 1 })); }, []);
  const unqueue = useCallback((i: number) => setQueue(qs => qs.filter((_, j) => j !== i)), []);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const editQueued = useCallback((i: number) => {
    const qs = queueRef.current;
    if (qs[i] === undefined) return;
    handBack([qs[i]]);
    setQueue(qs.filter((_, j) => j !== i));
  }, [handBack]);
  // Leaving the chat ends the queue; what was waiting goes back in the box so it isn't lost.
  const dropQueue = useCallback(() => { handBack(queueRef.current); setQueue([]); }, [handBack]);
  // After Stop: drops the "Stopped" line and answers the same question again, without a stall.
  const retry = useCallback((text: string) => {
    setMessages(m => m[m.length - 1]?.retry ? m.slice(0, -1) : m);
    start(text, STEP_MS * RUN_STEPS.length);
  }, [start]);
  // Seconds the current reply has been pending, so the thread can show a count-up.
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!busy) { setElapsed(0); return; }
    const t0 = Date.now();
    const t = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => window.clearInterval(t);
  }, [busy]);
  const rate = useCallback((i: number, v: 'up' | 'down') => setMessages(m => m.map((x, j) => j === i ? { ...x, rating: x.rating === v ? undefined : v, fb: undefined } : x)), []);
  const feedback = useCallback((i: number, fb: AiMsg['fb']) => setMessages(m => m.map((x, j) => j === i ? { ...x, fb } : x)), []);
  // Cancels a pending reply. The late answer is dropped, and the thread says so.
  const stop = useCallback(() => { epoch.current++; setBusy(false); setMessages(m => [...m, { role: 'divider', text: 'Stopped', retry: lastQ.current ?? undefined }]); }, []);
  const reset = useCallback(() => { dropQueue(); epoch.current++; setBusy(false); setMessages([]); }, [dropQueue]);
  const load = useCallback((msgs: AiMsg[]) => { dropQueue(); epoch.current++; setBusy(false); setMessages(msgs); }, [dropQueue]);
  const addDivider = useCallback((text: string) => setMessages(m => [...m, { role: 'divider', text }]), []);
  return { messages, busy, send, rate, feedback, stop, retry, elapsed, reset, load, addDivider, queue, unqueue, editQueued, draftIn, show: onShow, ...ui };
}

type Chat = ReturnType<typeof useBudgetChat>;

/** Short label/value tables under an answer, so numbers are scannable instead of buried in a sentence. */
export function Sections({ sections, card, open, preview }: { sections?: FactSection[]; card?: (s: Source) => SourceCard | null; open?: (s: Source) => void; preview?: (s: Source | null) => void }) {
  if (!sections?.length) return null;
  // A total with no title of its own belongs to the list above it: one card, not two.
  const merged = sections.reduce<FactSection[]>((acc, sec) => {
    const last = acc[acc.length - 1];
    if (!sec.title && last?.title) acc[acc.length - 1] = { ...last, rows: [...last.rows, ...sec.rows] };
    else acc.push(sec);
    return acc;
  }, []);
  return (
    <div className="ba-facts">
      {merged.map((sec, i) => (
        <div key={i} className="ba-fact-sec">
          {sec.title && <div className="ba-fact-title">{sec.title}</div>}
          <dl>
            {sec.rows.map(r => (
              <div key={r.label} className={`ba-fact-row ${r.strong ? 'is-strong' : ''}`}>
                <dt>{r.source && open ? <CitedLabel source={r.source} label={r.label} card={card} open={open} preview={preview} /> : r.label}</dt><dd className={r.bad ? 'is-bad' : ''}>{r.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

/** One formula per equation, in words: terms on the left, the result on the right. A second equation starts with "Then". */
function Equations({ eq }: { eq: Calc }) {
  return (
    <div className="ba-formulas">
      {eq.map((rows, i) => {
        const res = rows.find(r => r.strong) ?? rows[rows.length - 1];
        const terms = rows.filter(r => r !== res);
        // A plain list of cost codes or jobs adding up to a total reads as "Cost code + Cost code + … = Total".
        const isList = terms.length >= 2 && terms.slice(1).every(t => t.op === '+') && /over budget$|^Left to invoice$/.test(res.label) && res.label !== 'Over budget by';
        const left = isList
          ? `${res.label === 'Left to invoice' ? 'Job' : 'Cost code'} + ${res.label === 'Left to invoice' ? 'Job' : 'Cost code'} + …`
          : terms.map((t, j) => (j ? `${t.op || '+'} ` : '') + t.label).join(' ');
        return <div key={i} className="ba-formula">{i > 0 && 'Then '}{left} = <b>{res.label}</b></div>;
      })}
    </div>
  );
}

/** The math behind an answer, folded by default (shadcn Reasoning pattern: trigger with a chevron, content under a left rule). */
function Calculation({ calc }: { calc: Calc }) {
  const [open, setOpen] = useState(false);
  // Only ratios earn a formula. Sums and differences are already readable in the table above the answer.
  const ratios = calc.filter(rows => rows.some(r => r.op === '÷'));
  if (!ratios.length) return null;
  return (
    <div className="ba-cot ba-calc">
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        How it's calculated
        <span className="ba-cot-caret ba-calc-caret" data-open={open}><BdsIcon name="chevron-down" size={14} /></span>
      </button>
      {open && <div className="ba-calc-body"><Equations eq={ratios} /></div>}
    </div>
  );
}

/** Folded summary of the steps the agent took, above its answer. Click to see them. */
function ChainOfThought({ steps }: { steps: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ba-cot">
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span className="ba-cot-caret" data-open={open}><BdsIcon name="chevron-right" size={14} /></span>
        Checked in {steps.length} steps
      </button>
      {open && <ul>{steps.map(x => <li key={x}><CheckIcon />{x}</li>)}</ul>}
    </div>
  );
}

/** Live version while the agent works: steps appear one by one, finished ones get a check. */
function BusyChain({ slow }: { slow: number }) {
  const [n, setN] = useState(1);
  useEffect(() => {
    const t = window.setInterval(() => setN(v => Math.min(v + 1, RUN_STEPS.length)), STEP_MS);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="ba-cot is-live" role="status" aria-live="polite">
      <div className="ba-cot-head">Thinking{slow >= 5 && <span className="ba-slow">Taking longer than usual · {slow}s</span>}</div>
      <ul>
        {RUN_STEPS.slice(0, n).map((x, i) => <li key={x} className={i === n - 1 && n < RUN_STEPS.length ? 'is-now' : ''}>{i === n - 1 && n < RUN_STEPS.length ? <span className="ba-cot-dot" /> : <CheckIcon />}{x}</li>)}
      </ul>
    </div>
  );
}

/** AI message bubble. Shows what it was based on, job rows for multi-job answers, and any follow-up actions. */
/** Text with each cost code the answer names turned into a source link. */
/** A searchable list of records with a cost code filter and a button that highlights their rows. */
function RefPanel({ refs, x, y, title, noun, open, highlight, onClose }: { refs: { source: Source; sub: string; amount: string }[]; x: number; y: number; title: string; noun: string; open?: (s: Source) => void; highlight?: (codes: string[]) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [code, setCode] = useState('all');
  const codes = [...new Set(refs.map(r => r.source.code!))];
  const shown = refs.filter(r => (code === 'all' || r.source.code === code) && (q === '' || (r.source.label + ' ' + r.sub).toLowerCase().includes(q.toLowerCase())));
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const d = (e: MouseEvent) => { if (!(e.target as Element).closest?.('.ba-reflist')) onClose(); };
    window.addEventListener('keydown', k); document.addEventListener('mousedown', d);
    return () => { window.removeEventListener('keydown', k); document.removeEventListener('mousedown', d); };
  }, [onClose]);
  return createPortal(
    <div className="ba-reflist" role="dialog" aria-label={title} style={{ left: x, top: Math.max(8, y) }}>
      <div className="ba-reflist-head"><b>{title}</b><button type="button" className="ba-src-x" aria-label="Close" onClick={onClose}>×</button></div>
      <input autoFocus className="ba-reflist-search" placeholder={`Search ${noun}`} aria-label={`Search ${noun}`} value={q} onChange={e => setQ(e.target.value)} />
      {codes.length > 1 && (
        <select className="ba-reflist-code" aria-label="Filter by cost code" value={code} onChange={e => setCode(e.target.value)}>
          <option value="all">All cost codes ({codes.length})</option>
          {codes.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      )}
      <ul className="ba-reflist-rows">
        {shown.map(r => (
          <li key={r.source.id}><button type="button" onClick={() => { onClose(); open?.(r.source); }}><span className="ba-reflist-id">{r.source.label}</span><span className="ba-reflist-sub">{r.sub}</span><span>{r.amount}</span></button></li>
        ))}
        {shown.length === 0 && <li className="ba-reflist-empty">{`No ${noun} match.`}</li>}
      </ul>
      <div className="ba-reflist-foot"><span>{shown.length} of {refs.length}</span><BdsButton displayType="secondary" text={`Highlight ${new Set(shown.map(r => r.source.code)).size} row${new Set(shown.map(r => r.source.code)).size === 1 ? '' : 's'} in budget`} disabled={!shown.length} onClick={() => { highlight?.([...new Set(shown.map(r => r.source.code!))]); onClose(); }} /></div>
    </div>, document.body);
}

/** An answer that cites many records: a few chips inline, the rest behind one "+N more" chip that opens a searchable list. */
function RefList({ refs, open, highlight }: { refs: { source: Source; sub: string; amount: string }[]; open?: (s: Source) => void; highlight?: (codes: string[]) => void }) {
  const [list, setList] = useState<{ x: number; y: number } | null>(null);
  const first = refs.slice(0, 3);
  return (
    <div className="ba-refs">
      {first.map(r => <button key={r.source.id} type="button" className="ba-cite" onClick={() => open?.(r.source)}>{r.source.label}</button>)}
      <button type="button" className="ba-cite ba-cite-more" aria-expanded={!!list} onClick={e => { if (list) return setList(null); const b = e.currentTarget.getBoundingClientRect(); setList({ x: Math.min(Math.max(8, b.left), window.innerWidth - 388), y: Math.min(b.bottom + 6, window.innerHeight - 440) }); }}>+{refs.length - first.length} more</button>
      {list && <RefPanel refs={refs} x={list.x} y={list.y} title={`${refs.length} bills`} noun="bills" open={open} highlight={highlight} onClose={() => setList(null)} />}
    </div>
  );
}

function CitedText({ text, cites, card, open, preview }: { text: string; cites?: Source[]; card?: (s: Source) => SourceCard | null; open?: (s: Source) => void; preview?: (s: Source | null) => void }) {
  if (!cites?.length || !open) return <>{text}</>;
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp('(' + cites.map(c => esc(c.label)).join('|') + ')'));
  return <>{parts.map((p, i) => { const c = cites.find(x => x.label === p); return c ? <CitedLabel key={i} source={c} label={p} card={card} open={open} preview={preview} /> : p; })}</>;
}

function CitedLabel({ source, label, card, open, preview }: { source: Source; label: string; card?: (s: Source) => SourceCard | null; open: (s: Source) => void; preview?: (s: Source | null) => void }) {
  const [tip, setTip] = useState<{ x: number; y: number; below: boolean } | null>(null);
  // The card stays open while the pointer is on the chip or on the card, so a link inside it can be clicked.
  const inside = useRef(false); const closeTimer = useRef(0);
  // Clicking the chip or a line in its card pins the card open until its close button is used. Hovering alone still closes it.
  const [pinned, setPinned] = useState(false);
  const keepOpen = () => { inside.current = true; window.clearTimeout(closeTimer.current); };
  const closeSoon = () => { inside.current = false; window.clearTimeout(closeTimer.current); closeTimer.current = window.setTimeout(() => { if (!inside.current && !pinnedRef.current) setTip(null); }, 220); };
  const pinnedRef = useRef(false); pinnedRef.current = pinned;
  const closeCard = () => { setPinned(false); setTip(null); };
  // A cost code has nothing to preview: selecting it takes you to its row. A record (change order, PO, bill) shows its card on hover or focus, and selecting it opens the record.
  const isCode = source.kind === 'cost_code' || source.kind === 'job_total';
  const show = (el: HTMLElement) => {
    // A cost code in a table row already has its number beside it. Inside a sentence it gets a one line status instead of a card.
    if (source.kind === 'job_total') return;
    keepOpen();
    const r = el.getBoundingClientRect(); const below = r.top < 340;
    setTip({ x: Math.min(Math.max(8, r.left), window.innerWidth - 328), y: below ? r.bottom + 6 : r.top - 6, below });
  };
  useEffect(() => {
    if (!tip) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeCard(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [tip]);
  const full = tip && card ? card(source) : null;
  // Inside a sentence a cost code gets a one line status. In the sources line and table rows it gets the full card.
  const c = full;
  return (
    <>
      <button type="button" className="ba-cite" onMouseEnter={e => show(e.currentTarget)} onFocus={e => show(e.currentTarget)} onMouseLeave={closeSoon} onBlur={closeSoon} onClick={() => { if (!isCode) { closeCard(); open(source); return; } if (pinned) closeCard(); else if (tip && c) setPinned(true); else setTip(null); preview?.(source); }}>{label}</button>
      {tip && c && <SourceCardView card={{ ...c, hint: undefined }} x={tip.x} y={tip.y} below={tip.below} onEnter={full && c === full ? keepOpen : undefined} onLeave={closeSoon} onClose={pinned ? closeCard : undefined} onOpenSource={full && c === full ? (s => { if (s.kind === 'cost_code') { setPinned(true); open(s); } else { closeCard(); (open as (s: Source, entity?: boolean) => void)(s, true); } }) : undefined} titleSource={full && c === full && !isCode ? source : undefined} />}
    </>
  );
}

export function SourceCardView({ card: c, x, y, below, onClose, action, onOpenSource, onEnter, onLeave, titleSource }: { card: SourceCard; x: number; y: number; below: boolean; onClose?: () => void; action?: { label: string; run: () => void }; onOpenSource?: (s: Source) => void; onEnter?: () => void; onLeave?: () => void; titleSource?: Source }) {
  const ref = useRef<HTMLDivElement>(null);
  // Keep the card inside the window: slide it down or up when it would be cut off.
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const h = el.offsetHeight;
    const top = Math.max(8, Math.min(below ? y : y - h, window.innerHeight - 8 - h));
    const w = el.offsetWidth;
    el.style.left = Math.max(8, Math.min(x, window.innerWidth - 8 - w)) + 'px';
    el.style.transform = 'none'; el.style.top = top + 'px';
  });
  return createPortal(
    <div ref={ref} className={'ba-src-card' + (onClose ? ' is-pinned' : '') + (onEnter ? ' is-interactive' : '')} role={onClose ? 'dialog' : 'tooltip'} onMouseEnter={onEnter} onMouseLeave={onLeave} style={{ left: x, top: y, transform: below ? undefined : 'translateY(-100%)' }}>
      {onClose && <button type="button" className="ba-src-x" aria-label="Close" onClick={onClose}>×</button>}
      {c.kind && <div className="ba-src-kind">{c.kind}</div>}
      {titleSource && onOpenSource
        ? <button type="button" className="ba-src-title is-link ba-src-titlebtn" onClick={() => onOpenSource(titleSource)}>{c.title}</button>
        : <div className={'ba-src-title' + (c.kind && c.kind !== 'Cost code' ? ' is-link' : '')}>{c.title}</div>}
      {c.amount && <div className="ba-src-amt">{c.amount}</div>}
      {c.lines?.map(l => <div key={l.label} className="ba-src-line"><span>{l.label}{l.value ? ': ' : ''}</span>{l.value}</div>)}
      {c.sub && <div className="ba-src-sub">{c.sub}</div>}
      {c.note && <div className="ba-src-note">{c.note}</div>}
      {c.sections?.map((sec, i) => (
        <div key={i} className="ba-src-sec">
          {sec.title && <div className="ba-src-sectitle">{sec.title}</div>}
          {sec.rows.map(r => <div key={r.label} className={'ba-src-row' + (r.strong ? ' is-strong' : '')}><span>{r.source && onOpenSource ? <button type="button" className="ba-src-link" onClick={() => onOpenSource(r.source!)}>{r.label}</button> : <span className={r.source ? 'ba-src-linkish' : undefined}>{r.label}</span>}{r.sub && <span className="ba-src-rowsub">{r.sub}</span>}</span><span>{r.value}</span></div>)}
          {sec.more && (onOpenSource ? <button type="button" className="ba-src-link ba-src-more" onClick={() => onOpenSource(sec.more!.source)}>{sec.more.label}</button> : <div className="ba-src-more ba-src-linkish">{sec.more.label}</div>)}
          {sec.after?.map(r => <div key={r.label} className={'ba-src-row' + (r.strong ? ' is-strong' : '')}><span>{r.label}</span><span>{r.value}</span></div>)}
        </div>
      ))}
      {c.hint && <div className="ba-src-hint">{c.hint}</div>}
      {action && <BdsButton displayType="secondary" text={action.label} onClick={action.run} />}
    </div>, document.body);
}

function Msg({ m, i, chat, isLast }: { m: AiMsg; i: number; chat: Chat; isLast: boolean }) {
  if (m.role === 'divider') return (
    <div className="ba-divider">
      <span>
        {m.text}
        {m.retry && isLast && !chat.busy && <> · <button type="button" className="ba-retry" onClick={() => chat.retry(m.retry!)}>Retry</button></>}
      </span>
    </div>
  );
  if (m.role === 'user') return (
    <div className="ba-row-user">
      <div className="ba-msg ba-msg-user">{m.text}</div>
    </div>
  );
  return (
    <div className={`ba-msg ba-msg-${m.role}`}>
      {m.role === 'ai' && m.steps && <ChainOfThought steps={m.steps} />}
      {m.role === 'ai' ? <div className={m.sections?.length || m.jobs?.length ? 'ba-lead' : ''}><CitedText text={m.text} cites={m.cites} card={chat.sourceCard} open={chat.openSource} preview={chat.previewSource} /></div> : m.text}
      <Sections sections={m.sections} card={chat.sourceCard} open={chat.openSource} preview={chat.previewSource} />
      {m.calc && <Calculation calc={m.calc} />}
      {m.why && <div className="ba-why"><div className="ba-why-title">Why it went over</div><p><CitedText text={m.why} cites={m.cites} card={chat.sourceCard} open={chat.openSource} preview={chat.previewSource} /></p></div>}
      {m.suggest && m.suggest.length > 0 && (
        <div className="ba-suggest">
          <div className="ba-why-title">Suggested next steps</div>
          <ul>{m.suggest.map(x => <li key={x}><CitedText text={x} cites={m.cites} card={chat.sourceCard} open={chat.openSource} preview={chat.previewSource} /></li>)}</ul>
        </div>
      )}
      {m.jobs && m.jobs.length > 0 && (
        <div className="ba-jobrows">
          {m.jobs.map(j => (
            <button key={j.id} type="button" onClick={() => chat.selectJob?.(j.id)}>
              <span>{j.name}</span><b className={j.bad ? 'is-bad' : ''}>{j.value}</b>
            </button>
          ))}
        </div>
      )}
      {m.refs && m.refs.length > 0 && <RefList refs={m.refs} open={chat.openSource} highlight={chat.highlightCodes} />}
      {m.hint && <div className="ba-hint">{m.hint}</div>}
      {m.hl && m.hl.length > 0 && (
        <div className="ba-hl-note">
          {m.hl.length} cell{m.hl.length === 1 ? '' : 's'} highlighted in the grid
          {isLast && chat.show && chat.hlDismissedAt === chat.messages.length && <BdsButton displayType="tertiary" text="Show me" onClick={chat.show} />}
        </div>
      )}
      {isLast && ((m.actions && m.actions.length > 0) || false) && (
        <div className="ba-actions">
          {m.actions?.map(a => <BdsButton key={a.label} displayType="secondary" text={a.label} onClick={a.run} />)}
        </div>
      )}
      {m.role === 'ai' && !(isLast && chat.busy) && (
        <div className={'ba-rate' + (m.rating ? ' is-set' : '')} role="group" aria-label="Rate this answer">
          <button type="button" className={m.rating === 'up' ? 'is-on' : ''} aria-pressed={m.rating === 'up'} aria-label="Good response" title="Good response" onClick={() => chat.rate(i, 'up')}><ThumbIcon /></button>
          <button type="button" className={'is-down' + (m.rating === 'down' ? ' is-on' : '')} aria-pressed={m.rating === 'down'} aria-label="Bad response" title="Bad response" onClick={() => chat.rate(i, 'down')}><ThumbIcon /></button>
          {m.rating === 'up' && <span className="ba-rate-note" role="status">Thanks, your feedback was captured.</span>}
        </div>
      )}
      {m.role === 'ai' && m.rating === 'down' && !(isLast && chat.busy) && <DownReasons m={m} onChange={(fb) => chat.feedback(i, fb)} />}
    </div>
  );
}

const DOWN_REASONS = ['Wrong numbers', 'Wrong job or cost code', "Didn't answer my question", 'Hard to follow'];

/** Follow-up under a thumbs-down answer: pick one reason, then the reasons give way to a captured line. */
function DownReasons({ m, onChange }: { m: AiMsg; onChange: (fb: AiMsg['fb']) => void }) {
  const [other, setOther] = useState(false);
  const [text, setText] = useState('');
  if (m.fb?.reason) return <div className="ba-dn-done" role="status">Thanks, your feedback was captured.</div>;
  const submit = () => { const t = text.trim(); if (t) onChange({ reason: 'Other: ' + t }); };
  return (
    <div className="ba-dn" role="group" aria-label="What was wrong with this response">
      {DOWN_REASONS.map(r => <button key={r} type="button" className="ba-dn-chip" onClick={() => onChange({ reason: r })}>{r}</button>)}
      <button type="button" className={'ba-dn-chip' + (other ? ' is-on' : '')} aria-expanded={other} onClick={() => setOther(o => !o)}>Other</button>
      {other && (
        <div className="ba-dn-other">
          <textarea autoFocus rows={3} value={text} maxLength={500} placeholder="Tell us what went wrong" aria-label="Describe what was wrong" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
          <BdsButton displayType="secondary" text="Submit" disabled={!text.trim()} onClick={submit} />
        </div>
      )}
    </div>
  );
}

function CheckIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

function ThumbIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3zM7 11l4-8a2.5 2.5 0 0 1 2.5 2.5V9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7" /></svg>;
}

function SparkIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="currentColor" aria-hidden>
      <path d="M23.3505 16.4687L17.571 14.333L15.442 8.54904C15.316 8.20653 15.0879 7.91095 14.7885 7.70215C14.4892 7.49336 14.133 7.38141 13.768 7.38141C13.403 7.38141 13.0469 7.49336 12.7475 7.70215C12.4482 7.91095 12.2201 8.20653 12.094 8.54904L9.95161 14.333L4.16763 16.462C3.82513 16.588 3.52954 16.8161 3.32074 17.1155C3.11195 17.4148 3 17.771 3 18.136C3 18.5009 3.11195 18.8571 3.32074 19.1565C3.52954 19.4558 3.82513 19.6839 4.16763 19.81L9.95161 21.9524L12.0806 27.7364C12.2066 28.0789 12.4347 28.3745 12.7341 28.5833C13.0334 28.792 13.3896 28.904 13.7546 28.904C14.1195 28.904 14.4757 28.792 14.7751 28.5833C15.0744 28.3745 15.3025 28.0789 15.4286 27.7364L17.571 21.9524L23.355 19.8234C23.6975 19.6974 23.993 19.4693 24.2018 19.1699C24.4106 18.8706 24.5226 18.5144 24.5226 18.1494C24.5226 17.7845 24.4106 17.4283 24.2018 17.1289C23.993 16.8296 23.6975 16.6015 23.355 16.4754L23.3505 16.4687ZM16.5625 20.4083C16.4408 20.4532 16.3304 20.5239 16.2387 20.6156C16.147 20.7073 16.0763 20.8178 16.0314 20.9395L13.7613 27.0898L11.4957 20.9439C11.4509 20.821 11.3797 20.7093 11.2872 20.6168C11.1947 20.5243 11.083 20.4531 10.9601 20.4083L4.81415 18.1427L10.9601 15.8771C11.083 15.8323 11.1947 15.7611 11.2872 15.6686C11.3797 15.5761 11.4509 15.4644 11.4957 15.3415L13.7613 9.19556L16.0269 15.3415C16.0718 15.4631 16.1425 15.5736 16.2342 15.6653C16.3259 15.757 16.4364 15.8277 16.558 15.8726L22.7084 18.1427L16.5625 20.4083ZM17.3469 6.48957C17.3469 6.25183 17.4413 6.02383 17.6094 5.85572C17.7775 5.68762 18.0055 5.59318 18.2433 5.59318H20.0361V3.80039C20.0361 3.56265 20.1305 3.33465 20.2986 3.16654C20.4667 2.99843 20.6947 2.90399 20.9324 2.90399C21.1702 2.90399 21.3982 2.99843 21.5663 3.16654C21.7344 3.33465 21.8288 3.56265 21.8288 3.80039V5.59318H23.6216C23.8594 5.59318 24.0874 5.68762 24.2555 5.85572C24.4236 6.02383 24.518 6.25183 24.518 6.48957C24.518 6.72731 24.4236 6.95531 24.2555 7.12342C24.0874 7.29152 23.8594 7.38596 23.6216 7.38596H21.8288V9.17875C21.8288 9.41649 21.7344 9.64449 21.5663 9.8126C21.3982 9.98071 21.1702 10.0751 20.9324 10.0751C20.6947 10.0751 20.4667 9.98071 20.2986 9.8126C20.1305 9.64449 20.0361 9.41649 20.0361 9.17875V7.38596H18.2433C18.0055 7.38596 17.7775 7.29152 17.6094 7.12342C17.4413 6.95531 17.3469 6.72731 17.3469 6.48957ZM29 11.8679C29 12.1057 28.9056 12.3337 28.7375 12.5018C28.5693 12.6699 28.3413 12.7643 28.1036 12.7643H27.2072V13.6607C27.2072 13.8985 27.1128 14.1265 26.9447 14.2946C26.7766 14.4627 26.5486 14.5571 26.3108 14.5571C26.0731 14.5571 25.8451 14.4627 25.677 14.2946C25.5089 14.1265 25.4144 13.8985 25.4144 13.6607V12.7643H24.518C24.2803 12.7643 24.0523 12.6699 23.8842 12.5018C23.7161 12.3337 23.6216 12.1057 23.6216 11.8679C23.6216 11.6302 23.7161 11.4022 23.8842 11.2341C24.0523 11.066 24.2803 10.9715 24.518 10.9715H25.4144V10.0751C25.4144 9.83741 25.5089 9.60941 25.677 9.4413C25.8451 9.2732 26.0731 9.17875 26.3108 9.17875C26.5486 9.17875 26.7766 9.2732 26.9447 9.4413C27.1128 9.60941 27.2072 9.83741 27.2072 10.0751V10.9715H28.1036C28.3413 10.9715 28.5693 11.066 28.7375 11.2341C28.9056 11.4022 29 11.6302 29 11.8679Z" />
    </svg>
  );
}
export { SparkIcon };

const ClockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 32 32" fill="currentColor" aria-hidden><path fillRule="evenodd" clipRule="evenodd" d="M24.4852 24.4853C29.1714 19.799 29.1714 12.201 24.4852 7.51472C19.7989 2.82843 12.2009 2.82843 7.5146 7.51472L4.978 10.05L4.979 7.4645L4.97228 7.34788C4.91451 6.85054 4.49184 6.4645 3.979 6.4645C3.42672 6.4645 2.979 6.91222 2.979 7.4645V12.4645L2.98573 12.5811L2.99448 12.64L3.02163 12.7538L3.04832 12.8308L3.1058 12.9522L3.16553 13.0462C3.19702 13.0902 3.23249 13.1321 3.27196 13.1716L3.36204 13.2515L3.39081 13.2733L3.51076 13.3483L3.60085 13.3905L3.66996 13.4157L3.78643 13.4458L3.90068 13.4615L8.979 13.4645L9.09562 13.4578C9.59296 13.4 9.979 12.9773 9.979 12.4645L9.97228 12.3479C9.91451 11.8505 9.49184 11.4645 8.979 11.4645L6.393 11.464L8.92881 8.92893L9.1442 8.71979C13.0635 5.02498 19.2367 5.09469 23.0709 8.92893C26.9762 12.8342 26.9762 19.1658 23.0709 23.0711C19.1657 26.9763 12.8341 26.9763 8.92881 23.0711C8.53829 22.6805 7.90512 22.6805 7.5146 23.0711C7.12407 23.4616 7.12407 24.0948 7.5146 24.4853C12.2009 29.1716 19.7989 29.1716 24.4852 24.4853ZM16.9932 9.88338C16.9354 9.38604 16.5127 9 15.9999 9C15.4476 9 14.9999 9.44772 14.9999 10L14.9999 16.0203L15.0066 16.1166L15.0187 16.1939L15.0374 16.2716L15.0728 16.3751L15.1069 16.4504L15.1488 16.5254L15.2137 16.6181L15.3055 16.7199L15.3744 16.7803L15.4505 16.8357L20.696 19.866L20.8004 19.9185C21.26 20.1172 21.8056 19.9441 22.0621 19.5C22.3382 19.0217 22.1743 18.4101 21.696 18.134L16.999 15.422L16.9999 10L16.9932 9.88338Z" /></svg>
);

/** Read-only label for what the assistant is answering about. The job picker is the only control, so the chat and the page never disagree. */
export function ScopeChip({ scope, jobs, currentName, currentId, onChange }: { scope: Scope; jobs: { id: string; name: string }[]; currentName: string; currentId?: string; onChange?: (s: Scope) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const curId = currentId ?? jobs.find(j => j.name === currentName)?.id;
  // The job open in the picker starts ticked; every job is a plain checkbox.
  const ids = scope.kind === 'pick' ? scope.ids : curId ? [curId] : [];
  const label = scope.kind === 'all' ? `All ${jobs.length} open jobs`
    : scope.kind === 'pick' ? (ids.length === jobs.length ? `All ${jobs.length} open jobs` : ids.length === 1 ? jobs.find(j => j.id === ids[0])?.name ?? currentName : `${ids.length} jobs`)
    : currentName;
  if (!onChange || scope.kind === 'all') return <span className="ba-scope-btn ba-scope-static" title="Change this with the job picker">{label}</span>;
  const set = (next: string[]) => onChange(!next.length || (next.length === 1 && next[0] === curId) ? { kind: 'job' } : { kind: 'pick', ids: next });
  const toggle = (id: string) => set(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  return (
    <span className="ba-scopechip" ref={ref}>
      <button type="button" className="ba-scope-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span className="ba-scope-btn-label">{label}</span><BdsIcon name="chevron-down" size={12} />
      </button>
      {open && (
        <div className="ba-scope-menu" role="listbox" aria-label="Jobs to compare">
          <div className="ba-scope-menu-head">Compare jobs</div>
          <div className="ba-scope-list">
            <label className="ba-scope-opt">
              <input type="checkbox" checked={ids.length === jobs.length} onChange={() => set(ids.length === jobs.length ? (curId ? [curId] : []) : jobs.map(j => j.id))} />
              <span><b>All {jobs.length} open jobs</b></span>
            </label>
            {jobs.map(j => (
              <label key={j.id} className="ba-scope-opt">
                <input type="checkbox" checked={ids.includes(j.id)} onChange={() => toggle(j.id)} />
                <span>{j.name}</span>
              </label>
            ))}
          </div>
          <BdsButton className="ba-scope-done" displayType="secondary" text="Done" onClick={() => setOpen(false)} />
        </div>
      )}
    </span>
  );
}

function Composer({ onSend, onStop, busy, placeholder, compact, queueFull = false, draftIn }: { onSend: (q: string) => void; onStop: () => void; busy: boolean; placeholder: string; compact?: boolean; queueFull?: boolean; draftIn?: { text: string; n: number } | null }) {
  const [v, setV] = useState('');
  // While an answer runs, Send queues the question; only a full queue holds it back.
  const submit = () => { if (v.trim() && !(busy && queueFull)) { onSend(v); setV(''); } };
  // A queued question opened to edit, or the queue handed back on leaving, lands after what's typed.
  useEffect(() => {
    if (!draftIn) return;
    setV(cur => (cur.trim() ? cur.trimEnd() + '\n' : '') + draftIn.text);
    ta.current?.focus();
  }, [draftIn]);
  const [listening, setListening] = useState(false);
  const [micErr, setMicErr] = useState('');
  const rec = useRef<any>(null);
  const base = useRef('');
  const SR = typeof window !== 'undefined' ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition) : null;
  useEffect(() => () => rec.current?.abort?.(), []);
  const mic = () => {
    if (listening) { rec.current?.stop(); return; }
    if (!SR) { setMicErr('Voice input is not supported in this browser.'); return; }
    setMicErr('');
    const r = new SR();
    r.lang = 'en-US'; r.interimResults = true; r.continuous = false;
    base.current = v ? v.trimEnd() + ' ' : '';
    r.onresult = (e: any) => { let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; setV(base.current + t); };
    r.onerror = (e: any) => { setListening(false); setMicErr(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Allow microphone access to use voice input.' : e.error === 'no-speech' ? '' : 'Voice input did not work. Try again.'); };
    r.onend = () => setListening(false);
    rec.current = r; setListening(true);
    try { r.start(); } catch { setListening(false); }
  };
  const ta = useRef<HTMLTextAreaElement>(null);
  /* Grow with the text up to six lines, then scroll. */
  useEffect(() => {
    const el = ta.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 144) + 'px';
  }, [v]);
  const micBtn = (
    <button type="button" className={'ba-pi-btn ba-mic' + (listening ? ' is-on' : '')} aria-label={listening ? 'Stop voice input' : 'Voice input'} aria-pressed={listening} title={listening ? 'Stop listening' : 'Speak your question'} onClick={mic}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg></button>
  );
  // Send shows while there is text to queue; Stop shows when the box is empty or the queue is full.
  const submitBtn = busy && (!v.trim() || queueFull)
    ? <button type="button" className="ba-pi-submit ba-stop" aria-label="Stop" title="Stop" onClick={onStop}><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><rect x="1" y="1" width="10" height="10" rx="2" fill="currentColor" /></svg></button>
    : <button type="button" className="ba-pi-submit" aria-label="Send" onClick={submit} disabled={!v.trim()}><BdsIcon name="arrow-up" size={14} /></button>;
  return (
    <form className={'ba-pi' + (compact ? ' ba-pi-compact' : '')} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <textarea
        ref={ta}
        id="ba-composer-input"
        className="ba-pi-text"
        rows={compact ? 1 : 2}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
        placeholder={listening ? 'Listening…' : micErr || placeholder}
        aria-label="Ask the budget agent"
      />
      <div className="ba-pi-bar">
        <div className="ba-pi-tools">{micBtn}</div>
        {submitBtn}
      </div>
    </form>
  );
}

/**
 * Questions waiting while an answer runs, above the message box, oldest first. One "Up next" label
 * for the group instead of a "Queued" tag on every row; the limit shows in that same row.
 */
function QueueList({ chat }: { chat: Chat }) {
  const n = chat.queue.length;
  const [said, setSaid] = useState('');
  const prev = useRef(0);
  useEffect(() => { setSaid(n > prev.current ? `Question queued. ${n} in the queue.` : ''); prev.current = n; }, [n]);
  return (
    <>
      <div className="ba-sr" role="status">{said}</div>
      {n > 0 && (
        <div className="ba-queue">
          <div className="ba-queue-head">
            <span>Up next</span>
            {n >= MAX_QUEUED && <span>{n} of {MAX_QUEUED}<span className="ba-sr">. You can queue up to {MAX_QUEUED} questions.</span></span>}
          </div>
          <ul className="ba-queue-list" aria-label="Up next">
            {chat.queue.map((q, i) => (
              <li key={i + q} className="ba-queue-row">
                <button type="button" className="ba-queue-text" title={q} aria-label={`Edit queued question: ${q}`} onClick={() => chat.editQueued(i)}>{q}</button>
                <button type="button" className="ba-x ba-queue-x" aria-label={`Remove queued question: ${q}`} title="Remove" onClick={() => chat.unqueue(i)}><BdsIcon name="x" size={14} /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** Scope chip row that sits just above the prompt box, outside it. */
function ScopeRow({ chat, className = '' }: { chat: Chat; className?: string }) {
  if (!chat.leading) return null;
  return <div className={`ba-scope-row ${className}`}><span className="ba-scope-row-label">Asking about</span>{chat.leading}</div>;
}

/** Header with New chat and History. History swaps the body for a searchable list of past chats. */
function ChatHead({ chat, onClose, closeIcon, closeLabel, view, setView }: { chat: Chat; onClose: () => void; closeIcon: ReactNode; closeLabel: string; view: 'chat' | 'history'; setView: (v: 'chat' | 'history') => void }) {
  return (
    <header className="ba-head">
      {view === 'history' && (
        <BdsButton displayType="tertiary" ariaLabel="Back to chat" icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></svg>} onClick={() => setView('chat')} />
      )}
      <div className="ba-head-main">
        <BdsText as="div" size="heavy-lg" className="ba-title">{view === 'history' ? 'Chat history' : <>Budget agent <BdsBadge text="Beta" displayType="info" /></>}</BdsText>
        {view === 'chat' && chat.leading && <div className="ba-head-scope">{chat.leading}</div>}
      </div>
      <div className="ba-head-actions">
        <BdsButton displayType="tertiary" ariaLabel="New chat" icon={<BdsIcon name="edit" size={16} />} onClick={() => { chat.history?.newChat(); setView('chat'); }} />
        <BdsButton displayType="tertiary" ariaLabel="Chat history" selected={view === 'history'} icon={<ClockIcon />} onClick={() => setView(view === 'history' ? 'chat' : 'history')} />
        <BdsButton displayType="tertiary" ariaLabel={closeLabel} icon={closeIcon} onClick={onClose} />
      </div>
    </header>
  );
}

function HistoryView({ chat, onOpen }: { chat: Chat; onOpen: () => void }) {
  const h = chat.history;
  const [all, setAll] = useState(false);
  if (!h) return null;
  const mine = h.threads.filter(t => t.jobId === h.currentJobId || t.jobId === '*');
  const list = all ? h.threads : mine;
  return (
    <div className="ba-history">
      <div className="ba-scope" role="tablist">
        <button type="button" role="tab" aria-selected={!all} className={!all ? 'is-on' : ''} onClick={() => setAll(false)}>This job ({mine.length})</button>
        <button type="button" role="tab" aria-selected={all} className={all ? 'is-on' : ''} onClick={() => setAll(true)}>All chats ({h.threads.length})</button>
      </div>
      {list.length === 0 ? (
        <div className="ba-hist-empty">
          No chats for this job yet.
          {!all && h.threads.length > 0 && <button type="button" className="ba-link" onClick={() => setAll(true)}>Show all chats</button>}
        </div>
      ) : (
        <ul className="ba-hist-list">
          {list.map((t, i) => (
            <li key={t.id}>
              {(i === 0 || list[i - 1].when !== t.when) && <div className="ba-hist-group">{t.when}</div>}
              <div className="ba-hist-item">
                <button type="button" className="ba-hist-main" onClick={() => { h.restore(t.id); onOpen(); }}>
                  <span className="ba-hist-title">{t.title}</span>
                  <span className="ba-hist-meta">{t.scope}</span>
                </button>
                <button type="button" className="ba-x ba-hist-del" aria-label={`Delete ${t.title}`} title="Delete chat" onClick={() => h.remove(t.id)}><BdsIcon name="x" size={14} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ChatBody({ chat, view, setView, send, endRef }: { chat: Chat; view: 'chat' | 'history'; setView: (v: 'chat' | 'history') => void; send: (q: string) => void; endRef: React.RefObject<HTMLDivElement> }) {
  const { viewerRole: role, contractType } = useReviewSettings();
  if (view === 'history') return <HistoryView chat={chat} onOpen={() => setView('chat')} />;
  if (chat.messages.length === 0) {
    return (
      <div className="ba-empty">
        <BdsText as="div" size="heavy-sm" className="ba-empty-label">Ask me about:</BdsText>
        <div className="ba-chips">
          {suggestionsFor(role, contractType).map(s => <BdsPill key={s} text={s} onClick={() => send(s)} />)}
        </div>
      </div>
    );
  }
  return (
    <div className="ba-thread">
      {chat.messages.map((m, i) => <Msg key={i} m={m} i={i} chat={chat} isLast={i === chat.messages.length - 1} />)}
      {chat.busy && <div className="ba-msg ba-msg-ai"><BusyChain slow={chat.elapsed} /></div>}
      <div ref={endRef} />
    </div>
  );
}

/** Docked panel or floating chat box — same conversation body. */
const MIN_W = 320, MAX_W = 760;
const clampW = (w: number) => Math.max(MIN_W, Math.min(MAX_W, Math.min(w, window.innerWidth - 360)));
/** Drag handle on the left edge of the docked panel. Width lives in --ba-w so the page padding follows. */
function PanelResizer() {
  const [drag, setDrag] = useState(false);
  const setW = (w: number) => { const c = clampW(w); document.documentElement.style.setProperty('--ba-w', c + 'px'); return c; };
  const start = (e: RPointerEvent) => {
    e.preventDefault(); (e.target as HTMLElement).setPointerCapture(e.pointerId); setDrag(true);
    document.body.style.userSelect = 'none';
  };
  const move = (e: RPointerEvent) => { if (drag) setW(window.innerWidth - e.clientX); };
  const end = () => { setDrag(false); document.body.style.userSelect = ''; };
  const cur = () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--ba-w')) || 380;
  return <div className={'ba-resize' + (drag ? ' is-drag' : '')} role="separator" aria-orientation="vertical" aria-label="Resize chat. Drag, or use the left and right arrow keys." tabIndex={0}
    onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
    onDoubleClick={() => setW(380)}
    onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); setW(cur() + 24); } if (e.key === 'ArrowRight') { e.preventDefault(); setW(cur() - 24); } }} />;
}

export function ChatSurface({ chat, onClose, mode }: { chat: Chat; onClose: () => void; mode: 'panel' | 'floating' }) {
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [chat.messages, chat.busy, view]);
  const send = (q: string) => { setView('chat'); chat.send(q); };
  return (
    <aside className={`ba-surface ba-${mode}`} aria-label="Budget agent">
      {mode === 'panel' && <PanelResizer />}
      <ChatHead chat={chat} onClose={onClose} closeIcon={<BdsIcon name="x" size={16} />} closeLabel="Close" view={view} setView={setView} />
      <div className="ba-body">
        <ChatBody chat={chat} view={view} setView={setView} send={send} endRef={endRef} />
      </div>
      <div className="ba-foot">
        <QueueList chat={chat} />
        <Composer onSend={send} onStop={chat.stop} busy={chat.busy} placeholder="Ask about this budget" queueFull={chat.queue.length >= MAX_QUEUED} draftIn={chat.draftIn} />
        <BdsText as="div" size="normal-sm" className="ba-disclaimer">Powered by AI. Check figures before you act.</BdsText>
      </div>
    </aside>
  );
}

export function FloatingLauncher({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="ba-launcher" onClick={onClick} aria-label="Open budget agent">
      <SparkIcon size={20} /> Budget agent
    </button>
  );
}

/** Persistent prompt bar pinned bottom-center. Focusing or sending expands a thread card above it. */
export function FloatingBar({ chat, setOpen }: { chat: Chat; open?: boolean; setOpen: (o: boolean) => void }) {
  // Asking hands off to the docked side panel, so the bar itself never expands into a card.
  const send = (q: string) => { setOpen(true); chat.send(q); };
  return (
    <div className="ba-fbar-wrap">
      <ScopeRow chat={chat} className="ba-scope-row-bar" />
      <div className="ba-fbar">
        <span className="ba-inline-icon"><SparkIcon size={18} /></span>
        <Composer onSend={send} onStop={chat.stop} busy={chat.busy} placeholder="Ask the budget agent…" compact queueFull={chat.queue.length >= MAX_QUEUED} />
      </div>
    </div>
  );
}
