import { useState, useRef, useEffect, useCallback, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import { BdsIcon, BdsButton, BdsPill, BdsInput, BdsText } from '../bds';
import { useReviewSettings, type ViewerRole, type ContractType } from '../reviewSettings';

/** A grid cell to highlight: `code` is a cost code or `cat:<Category>`; `col` is a column id (orig, rev, com, act, bv, proj, ctt, rvp). */
export type Highlight = { code: string; col: string };
/** One row in an answer that spans several jobs. Selecting it opens that job. */
export type JobRef = { id: string; name: string; value: string; bad?: boolean };
export type AiAction = { label: string; run: () => void };
/** A label and value line in an answer, e.g. "Projected cost  $501,300". */
export type FactRow = { label: string; value: string; bad?: boolean; strong?: boolean };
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

export type AiReply = string | { text: string; highlights?: Highlight[]; scope?: string; jobs?: JobRef[]; actions?: AiAction[]; sections?: FactSection[]; hint?: string; why?: string; suggest?: string[]; calc?: Calc };
export type AiMsg = { role: 'user' | 'ai' | 'divider'; text: string; hl?: Highlight[]; scope?: string; jobs?: JobRef[]; actions?: AiAction[]; sections?: FactSection[]; hint?: string; why?: string; suggest?: string[]; calc?: Calc; eq?: Calc; rating?: 'up' | 'down'; retry?: string };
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
  history?: { threads: Thread[]; currentJobId: string; newChat: () => void; restore: (id: string) => void; remove: (id: string) => void };
};

export const AI_VARIANTS: { id: AiVariant; label: string; hint: string }[] = [
  { id: 'cell', label: 'Panel & insights', hint: 'The job picker is the only way to change jobs, and the chat follows it. Ask AI opens a docked side panel; sparkles on over-budget cells explain in place, row chevrons expand an AI breakdown, and an "insights" pill in the summary bar lists what to look at' },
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
  return contract === 'open-book'
    ? ['Why is my profit lower than estimated?', 'Which cost codes are over budget?', 'Why is my projected cost lower than my budget?']
    : ['Why is my profit lower than estimated?', 'Which cost codes are over budget?', 'Which jobs are over budget?'];
}

export const SUGGESTIONS = [
  'Why is my profit lower than estimated?',
  'Which cost codes are over budget?',
  'Which jobs are over budget?',
  'How much is left to invoice?',
  'What changed since the original budget?',
];

/** Scripted chat state. `answer` maps a question to a reply from the budget data. */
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
      setMessages(m => [...m, typeof r === 'string' ? { role: 'ai', text: r } : { role: 'ai', text: r.text, hl: r.highlights, scope: r.scope, jobs: r.jobs, actions: r.actions, sections: r.sections, hint: r.hint, why: r.why, suggest: r.suggest, calc: r.calc }]);
      setBusy(false);
    }, delay);
  }, []);
  const send = useCallback((q: string) => {
    const text = q.trim();
    if (!text) return;
    lastQ.current = text;
    setMessages(m => [...m, { role: 'user', text }]);
    // Demo hook: "take your time" stalls the reply for 15s so Stop and the slow note can be shown.
    start(text, /take your time/i.test(text) ? 15000 : 700);
  }, [start]);
  // After Stop: drops the "Stopped" line and answers the same question again, without a stall.
  const retry = useCallback((text: string) => {
    setMessages(m => m[m.length - 1]?.retry ? m.slice(0, -1) : m);
    start(text, 700);
  }, [start]);
  // Seconds the current reply has been pending, so the thread can show a count-up.
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!busy) { setElapsed(0); return; }
    const t0 = Date.now();
    const t = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => window.clearInterval(t);
  }, [busy]);
  // The "How it's calculated" chip: posts the question as the builder, then answers with the explanation.
  const explain = useCallback((calc: Calc) => {
    const e = epoch.current;
    lastQ.current = null;
    setMessages(m => [...m, { role: 'user', text: 'How is this calculated?' }]);
    setBusy(true);
    window.setTimeout(() => {
      if (e !== epoch.current) return;
      setMessages(m => [...m, { role: 'ai', text: 'Here is the math.', eq: calc }]);
      setBusy(false);
    }, 600);
  }, []);
  const rate = useCallback((i: number, v: 'up' | 'down') => setMessages(m => m.map((x, j) => j === i ? { ...x, rating: x.rating === v ? undefined : v } : x)), []);
  // Cancels a pending reply. The late answer is dropped, and the thread says so.
  const stop = useCallback(() => { epoch.current++; setBusy(false); setMessages(m => [...m, { role: 'divider', text: 'Stopped', retry: lastQ.current ?? undefined }]); }, []);
  const reset = useCallback(() => { epoch.current++; setBusy(false); setMessages([]); }, []);
  const load = useCallback((msgs: AiMsg[]) => { epoch.current++; setBusy(false); setMessages(msgs); }, []);
  const addDivider = useCallback((text: string) => setMessages(m => [...m, { role: 'divider', text }]), []);
  return { messages, busy, send, explain, rate, stop, retry, elapsed, reset, load, addDivider, show: onShow, ...ui };
}

type Chat = ReturnType<typeof useBudgetChat>;

/** Short label/value tables under an answer, so numbers are scannable instead of buried in a sentence. */
export function Sections({ sections }: { sections?: FactSection[] }) {
  if (!sections?.length) return null;
  return (
    <div className="ba-facts">
      {sections.map((sec, i) => (
        <div key={i} className="ba-fact-sec">
          {sec.title && <div className="ba-fact-title">{sec.title}</div>}
          <dl>
            {sec.rows.map(r => (
              <div key={r.label} className={`ba-fact-row ${r.strong ? 'is-strong' : ''}`}>
                <dt>{r.label}</dt><dd className={r.bad ? 'is-bad' : ''}>{r.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

/** Worked equations: operator column, label, right-aligned number, result underlined. */
function Equations({ eq }: { eq: Calc }) {
  return (
    <div className="ba-eq">
      {eq.map((rows, i) => (
        <div key={i} className="ba-eq-sec">
          {rows.map((r, j) => (
            <div key={j} className={`ba-eq-row ${r.strong ? 'is-result' : ''}`}>
              <span className="ba-eq-op">{r.op ?? ''}</span><span>{r.label}</span><b>{r.value}</b>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** AI message bubble. Shows what it was based on, job rows for multi-job answers, and any follow-up actions. */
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
      <div className="ba-rate"><CopyButton m={m} /></div>
    </div>
  );
  return (
    <div className={`ba-msg ba-msg-${m.role}`}>
      {m.role === 'ai' ? <div className={m.sections?.length || m.jobs?.length ? 'ba-lead' : ''}>{m.text}</div> : m.text}
      <Sections sections={m.sections} />
      {m.eq && <Equations eq={m.eq} />}
      {m.why && <div className="ba-why"><div className="ba-why-title">Why it went over</div><p>{m.why}</p></div>}
      {m.suggest && m.suggest.length > 0 && (
        <div className="ba-suggest">
          <div className="ba-why-title">Suggested next steps</div>
          <ul>{m.suggest.map(x => <li key={x}>{x}</li>)}</ul>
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
      {m.hint && <div className="ba-hint">{m.hint}</div>}
      {m.hl && m.hl.length > 0 && (
        <div className="ba-hl-note">
          {m.hl.length} cell{m.hl.length === 1 ? '' : 's'} highlighted in the grid
          {isLast && chat.show && chat.hlDismissedAt === chat.messages.length && <BdsButton displayType="tertiary" text="Show me" onClick={chat.show} />}
        </div>
      )}
      {isLast && ((m.actions && m.actions.length > 0) || (m.calc && !chat.busy)) && (
        <div className="ba-actions">
          {m.calc && !chat.busy && <BdsButton displayType="secondary" text="How it's calculated" onClick={() => chat.explain(m.calc!)} />}
          {m.actions?.map(a => <BdsButton key={a.label} displayType="secondary" text={a.label} onClick={a.run} />)}
        </div>
      )}
      {m.role === 'ai' && !(isLast && chat.busy) && (
        <div className={'ba-rate' + (m.rating ? ' is-set' : '')} role="group" aria-label="Rate this answer">
          <CopyButton m={m} />
          <button type="button" className={m.rating === 'up' ? 'is-on' : ''} aria-pressed={m.rating === 'up'} aria-label="Helpful" title="Helpful" onClick={() => chat.rate(i, 'up')}><ThumbIcon /></button>
          <button type="button" className={'is-down' + (m.rating === 'down' ? ' is-on' : '')} aria-pressed={m.rating === 'down'} aria-label="Not helpful" title="Not helpful" onClick={() => chat.rate(i, 'down')}><ThumbIcon /></button>
          {m.rating && <span className="ba-rate-note">Thanks for the feedback</span>}
        </div>
      )}
    </div>
  );
}

/** Plain-text version of a reply, so it pastes cleanly into an email or note. */
function replyText(m: AiMsg): string {
  const out: string[] = [m.text];
  m.sections?.forEach(sec => { out.push([sec.title, ...sec.rows.map(r => `${r.label}: ${r.value}`)].filter(Boolean).join('\n')); });
  m.eq?.forEach(rows => out.push(rows.map(r => `${r.op ? r.op + ' ' : ''}${r.label}: ${r.value}`).join('\n')));
  if (m.why) out.push(`Why it went over: ${m.why}`);
  if (m.suggest?.length) out.push(['Suggested next steps', ...m.suggest.map(x => `- ${x}`)].join('\n'));
  if (m.jobs?.length) out.push(m.jobs.map(j => `${j.name}: ${j.value}`).join('\n'));
  return out.join('\n\n');
}

function CopyIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>;
}
function CheckIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

function CopyButton({ m }: { m: AiMsg }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    const text = replyText(m);
    const finish = () => { setDone(true); window.setTimeout(() => setDone(false), 1500); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(finish, finish);
    else finish();
  };
  return <button type="button" aria-label={done ? 'Copied' : 'Copy answer'} title={done ? 'Copied' : 'Copy answer'} onClick={copy}>{done ? <CheckIcon /> : <CopyIcon />}</button>;
}

function ThumbIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3zM7 11l4-8a2.5 2.5 0 0 1 2.5 2.5V9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7" /></svg>;
}

function SparkIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9L12 2zM19 15l.9 2.6 2.6.9-2.6.9L19 22l-.9-2.6-2.6-.9 2.6-.9L19 15z" />
    </svg>
  );
}
export { SparkIcon };

const ClockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15.5 14" /></svg>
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

function Composer({ onSend, onStop, busy, placeholder }: { onSend: (q: string) => void; onStop: () => void; busy: boolean; placeholder: string }) {
  const [v, setV] = useState('');
  const submit = () => { if (v.trim() && !busy) { onSend(v); setV(''); } };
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
  return (
    <div className="ba-composer">
      <BdsInput
        id="ba-composer-input"
        value={v}
        onChange={(_id, val) => setV(val)}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        placeholder={listening ? 'Listening…' : micErr || placeholder}
        aria-label="Ask the budget assistant"
      />
      {!busy && <button type="button" className={'ba-mic' + (listening ? ' is-on' : '')} aria-label={listening ? 'Stop voice input' : 'Voice input'} aria-pressed={listening} title={listening ? 'Stop listening' : 'Speak your question'} onClick={mic}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg></button>}
      {busy
        ? <button type="button" className="ba-stop" aria-label="Stop" title="Stop" onClick={onStop}><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><rect x="1" y="1" width="10" height="10" rx="2" fill="currentColor" /></svg></button>
        : <BdsButton className="ba-send" displayType="primary" ariaLabel="Send" icon={<BdsIcon name="arrow-up" size={14} />} onClick={submit} disabled={!v.trim()} />}
    </div>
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
      <div className="ba-head-main">
        <BdsText as="div" size="heavy-lg" className="ba-title">{view === 'history' ? 'Chat history' : 'Budget assistant'}</BdsText>
        {view === 'chat' && chat.leading && <div className="ba-head-scope">{chat.leading}</div>}
      </div>
      <div className="ba-head-actions">
        <BdsButton displayType="tertiary" ariaLabel="New chat" icon={<BdsIcon name="plus" size={16} />} onClick={() => { chat.history?.newChat(); setView('chat'); }} />
        <BdsButton displayType="tertiary" ariaLabel="Chat history" selected={view === 'history'} icon={<ClockIcon />} onClick={() => setView(view === 'history' ? 'chat' : 'history')} />
        <BdsButton displayType="tertiary" ariaLabel={closeLabel} icon={closeIcon} onClick={onClose} />
      </div>
    </header>
  );
}

function HistoryView({ chat, onOpen }: { chat: Chat; onOpen: () => void }) {
  const h = chat.history;
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  if (!h) return null;
  const mine = h.threads.filter(t => t.jobId === h.currentJobId || t.jobId === '*');
  const list = (all ? h.threads : mine).filter(t => t.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="ba-history">
      <label className="ba-hist-search">
        <BdsIcon name="search" size={14} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats" aria-label="Search chats" />
      </label>
      <div className="ba-scope" role="tablist">
        <button type="button" role="tab" aria-selected={!all} className={!all ? 'is-on' : ''} onClick={() => setAll(false)}>This job ({mine.length})</button>
        <button type="button" role="tab" aria-selected={all} className={all ? 'is-on' : ''} onClick={() => setAll(true)}>All chats ({h.threads.length})</button>
      </div>
      {list.length === 0 ? (
        <div className="ba-hist-empty">
          {q ? 'No chats match that search.' : 'No chats for this job yet.'}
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
        <BdsText as="div" size="heavy-lg" className="ba-empty-title">Ask about this budget</BdsText>
        <div className="ba-chips">
          {suggestionsFor(role, contractType).map(s => <BdsPill key={s} text={s} onClick={() => send(s)} />)}
        </div>
      </div>
    );
  }
  return (
    <div className="ba-thread">
      {chat.messages.map((m, i) => <Msg key={i} m={m} i={i} chat={chat} isLast={i === chat.messages.length - 1} />)}
      {chat.busy && <div className="ba-msg ba-msg-ai ba-typing"><i /><i /><i />{chat.elapsed >= 2 && <span className="ba-slow">{chat.elapsed >= 5 ? 'Taking longer than usual' : 'Thinking'} · {chat.elapsed}s</span>}</div>}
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
    <aside className={`ba-surface ba-${mode}`} aria-label="Budget assistant">
      {mode === 'panel' && <PanelResizer />}
      <ChatHead chat={chat} onClose={onClose} closeIcon={<BdsIcon name="x" size={16} />} closeLabel="Close" view={view} setView={setView} />
      <div className="ba-body">
        <ChatBody chat={chat} view={view} setView={setView} send={send} endRef={endRef} />
      </div>
      <div className="ba-foot">
        <Composer onSend={send} onStop={chat.stop} busy={chat.busy} placeholder="Ask about costs, profit, invoicing…" />
        <BdsText as="div" size="normal-sm" className="ba-disclaimer">Agent is powered by AI. Verify any generated numbers and data.</BdsText>
      </div>
    </aside>
  );
}

export function FloatingLauncher({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="ba-launcher" onClick={onClick} aria-label="Open budget assistant">
      <SparkIcon size={20} /> Ask AI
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
        <Composer onSend={send} onStop={chat.stop} busy={chat.busy} placeholder="Ask AI about this budget…" />
      </div>
    </div>
  );
}
