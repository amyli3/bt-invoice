import { useEffect, useRef, useState } from 'react';
import { BdsIcon, BdsButton, BdsBadge, BdsText } from '../bds';
import { SparkIcon, Sections, type FactSection, type Highlight } from './BudgetAssistant';
import type { BudgetRow } from '../jcbMockData';

/* Extra AI explorations for the Job Costing Budget:
   - Cell explain (popover on an over-budget cell + expandable row breakdown)
   - Insight strip (AI speaks first)
   - AI view bar (describe a view, the grid reshapes) */

export const fmt = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 });

export const fmt2 = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type ExplainLine = { label: string; value: string; note: string; bad?: boolean };
export type Explain = { title: string; summary: string; lines: ExplainLine[]; hl: Highlight[]; ask: string };

export function explainRow(r: BudgetRow): Explain {
  const over = r.projectedCosts - r.revisedBudgetCosts;
  const left = r.revisedBudgetCosts - r.actualCosts;
  const remaining = r.projectedCosts - r.actualCosts;
  const pct = r.revisedBudgetCosts ? Math.round((r.actualCosts / r.revisedBudgetCosts) * 100) : 0;
  const lines: ExplainLine[] = [
    { label: 'Spent so far', value: fmt(r.actualCosts), note: `${pct}% of the ${fmt(r.revisedBudgetCosts)} revised budget`, bad: r.actualCosts > r.revisedBudgetCosts },
    { label: 'Still to spend', value: fmt(remaining), note: left >= 0 ? `Forecast vs ${fmt(left)} of budget left` : 'Budget is already used up', bad: remaining > Math.max(left, 0) },
  ];
  if (r.builderVariance) lines.push({ label: 'Builder variance', value: fmt(r.builderVariance), note: 'Absorbed by you, not passed to the client', bad: true });
  const pastBudget = r.actualCosts - r.revisedBudgetCosts;
  const summary = over <= 0
    ? 'On track. Projected cost matches the revised budget.'
    : pastBudget > 0
      ? `Already past budget by ${fmt(pastBudget)}, and the forecast adds ${fmt(remaining)} more.`
      : `Spending is on budget so far, but the forecast to finish is ${fmt(over)} above it.`;
  const hl: Highlight[] = [{ code: r.code, col: 'rev' }, { code: r.code, col: 'proj' }, { code: r.code, col: 'rvp' }];
  if (pastBudget > 0) hl.push({ code: r.code, col: 'act' });
  if (r.builderVariance) hl.push({ code: r.code, col: 'bv' });
  return { title: `${r.code} ${r.name}`, summary, lines, hl, ask: `Why is ${r.code} ${r.name} over budget?` };
}

export function explainCategory(category: string, rows: BudgetRow[]): Explain {
  const over = rows.filter(r => r.category === category && r.projectedCosts > r.revisedBudgetCosts);
  const total = over.reduce((a, r) => a + r.projectedCosts - r.revisedBudgetCosts, 0);
  return {
    title: `${category} category`,
    summary: `${fmt(total)} over budget, driven by ${over.length} cost code${over.length === 1 ? '' : 's'}.`,
    lines: over.map(r => ({
      label: `${r.code} ${r.name}`,
      value: `+${fmt(r.projectedCosts - r.revisedBudgetCosts)}`,
      note: r.actualCosts > r.revisedBudgetCosts ? 'Actuals already above budget' : 'Forecast to finish above budget',
      bad: true,
    })),
    hl: [{ code: `cat:${category}`, col: 'rvp' }, ...over.map(r => ({ code: r.code, col: 'rvp' }))],
    ask: `Why is ${category} over budget?`,
  };
}

/* ── Insights ── */

export type Insight = { id: string; tone: 'red' | 'amber' | 'blue'; kicker: string; title: string; body: string; hl: Highlight[]; ask: string; chip?: string; figure?: string; short?: string; line?: string; fix?: { label: string; ask: string; id?: string } };

const noPoPhrase = (m: number, n: number) => (m === n ? (n === 1 ? 'It has no purchase order.' : 'None have a purchase order.') : `${m} have no purchase order.`);

export function buildInsights(rows: BudgetRow[]): Insight[] {
  const over = rows.map(r => ({ r, d: r.projectedCosts - r.revisedBudgetCosts })).filter(x => x.d > 0.005).sort((a, b) => b.d - a.d);
  const totalOver = over.reduce((a, x) => a + x.d, 0);
  const out: Insight[] = [];
  if (over.length) {
    const top3 = over.slice(0, 3);
    const share = Math.round((top3.reduce((a, x) => a + x.d, 0) / totalOver) * 100);
    // Costs that landed with no purchase order behind them were never committed before they hit the job.
    const noPo = over.filter(x => x.r.committedCosts === 0);
    const noPoAmt = noPo.reduce((a, x) => a + x.d, 0);
    out.push({
      id: 'over', tone: 'red', kicker: 'Cost overrun', figure: fmt2(totalOver), chip: `${fmt2(totalOver)} over on ${over.length} code${over.length === 1 ? '' : 's'}`,
      short: `across ${over.length} cost code${over.length === 1 ? '' : 's'}${noPo.length ? '. ' + noPoPhrase(noPo.length, over.length) : ''}`,
      line: `You're ${fmt2(totalOver)} over budget${noPo.length ? `, and ${noPo.length === over.length ? (over.length === 1 ? 'that code has' : 'none of the codes have') : noPo.length + ' of the ' + over.length + ' codes have no'}${noPo.length === over.length ? (over.length === 1 ? ' no' : '') : ''} purchase order${noPo.length === over.length && over.length > 1 ? 's' : ''}.` : ` across ${over.length} cost code${over.length === 1 ? '' : 's'}.`}`,
      title: `${over.length} cost codes are projected over budget`,
      body: `${fmt2(totalOver)} above plan. ${top3.map(x => x.r.name).join(', ')} make up ${share}% of it.${noPo.length ? ` ${noPo.length} of the ${over.length} had no purchase order, so ${fmt2(noPoAmt)} of the overrun was never committed before it landed.` : ''}`,
      hl: over.map(x => ({ code: x.r.code, col: 'rvp' })),
      ask: 'Which cost codes are over budget?',
      fix: { label: 'Review the bills', ask: 'Which cost codes are over budget?' },
    });
  }
  // The dollar overrun understates the hit: the owner price is fixed, so every overrun dollar comes out of margin.
  const price = rows.reduce((a, r) => a + r.revisedOwnerPrice, 0);
  const rev = rows.reduce((a, r) => a + r.revisedBudgetCosts, 0);
  const proj = rows.reduce((a, r) => a + r.projectedCosts, 0);
  if (price > 0 && over.length) {
    const planned = (price - rev) / price, now = (price - proj) / price;
    if (planned - now > 0.003) out.push({
      id: 'margin', tone: 'amber', kicker: 'Projected margin', figure: `${(now * 100).toFixed(1)}%`, chip: `Margin ${(now * 100).toFixed(1)}%`,
      short: `down from ${(planned * 100).toFixed(1)}%`,
      line: `Your margin is projected at ${(now * 100).toFixed(1)}%, down from ${(planned * 100).toFixed(1)}%.`,
      title: 'Your margin is shrinking',
      body: `The client price is fixed, so the ${fmt2(totalOver)} overrun comes straight out of profit: ${(planned * 100).toFixed(1)}% planned, ${(now * 100).toFixed(1)}% projected.`,
      hl: over.map(x => ({ code: x.r.code, col: 'rvp' })),
      ask: 'What is my projected margin?',
      fix: { label: 'Review change orders', ask: 'What change orders do I have on this job?' },
    });
  }
  // Spent but not yet invoiced: the builder is funding the job.
  const ahead = rows.filter(r => r.actualCosts - r.amountInvoiced > 0.005);
  const aheadAmt = ahead.reduce((a, r) => a + r.actualCosts - r.amountInvoiced, 0);
  if (ahead.length >= 3) out.push({
    id: 'cash', tone: 'blue', kicker: 'Spent, not invoiced', figure: fmt2(aheadAmt), chip: `${fmt2(aheadAmt)} spent, not invoiced`,
    short: `across ${ahead.length} cost codes, not yet invoiced`,
    title: `You've spent ${fmt2(aheadAmt)} more than you've invoiced`,
    body: `Costs are ahead of invoices on ${ahead.length} of ${rows.length} cost codes, so you're covering that out of pocket until the next invoice goes out.`,
    hl: ahead.flatMap(r => [{ code: r.code, col: 'ai' }, { code: r.code, col: 'act' }]),
    ask: 'How much is left to invoice?',
      fix: { label: 'Invoice the costs', ask: 'How much is left to invoice?' },
  });
  // Budget raised without raising the client price: cost the builder absorbed, not passed on.
  const absorbed = rows.filter(r => r.revisedBudgetCosts > r.originalBudgetCosts && r.revisedOwnerPrice <= r.originalOwnerPrice);
  const absorbedAmt = absorbed.reduce((a, r) => a + r.revisedBudgetCosts - r.originalBudgetCosts, 0);
  if (absorbed.length) out.push({
    id: 'price', tone: 'amber', kicker: 'Not passed to the client', figure: fmt2(absorbedAmt), chip: `${fmt2(absorbedAmt)} of cost, price unchanged`,
    short: `added to ${absorbed.length} budget${absorbed.length === 1 ? '' : 's'} without raising the price`,
    title: `${fmt2(absorbedAmt)} of added cost never reached the client price`,
    body: `${absorbed.map(r => r.name).join(' and ')} ${absorbed.length === 1 ? 'was' : 'were'} budgeted higher than the original, but the client price stayed the same.`,
    hl: absorbed.flatMap(r => [{ code: r.code, col: 'rev' }, { code: r.code, col: 'rvp' }]),
    ask: 'What changed since the original budget?',
      fix: { label: 'Review the changes', ask: 'What changed since the original budget?' },
  });
  return out;
}

/* ── Cell popover ── */

export type PopPos = { left: number; top?: number; bottom?: number };

export function CellPopover({ spec, pos, onClose, onShow, onAsk }: { spec: Explain; pos: PopPos; onClose: () => void; onShow: () => void; onAsk: () => void }) {
  const [loading, setLoading] = useState(true);
  useEffect(() => { const t = window.setTimeout(() => setLoading(false), 650); return () => window.clearTimeout(t); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const down = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.ba-pop, .jcb-ai-cell')) onClose(); };
    document.addEventListener('keydown', key);
    document.addEventListener('mousedown', down);
    window.addEventListener('scroll', onClose, true);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', down); window.removeEventListener('scroll', onClose, true); };
  }, [onClose]);
  return (
    <div className="ba-pop" role="dialog" aria-label="AI explanation" style={{ left: pos.left, top: pos.top, bottom: pos.bottom }}>
      <div className="ba-pop-head">
        <span className="ba-pop-kicker"><SparkIcon size={13} /> Why is this over budget?</span>
        <button type="button" className="ba-x" onClick={onClose} aria-label="Close"><BdsIcon name="x" size={14} /></button>
      </div>
      <div className="ba-pop-title">{spec.title}</div>
      {loading ? (
        <div className="ba-pop-skel"><i /><i /><i /></div>
      ) : (
        <>
          <p className="ba-pop-summary">{spec.summary}</p>
          <ul className="ba-pop-lines">
            {spec.lines.map(l => (
              <li key={l.label}>
                <div><span className="ba-pop-label">{l.label}</span><span className="ba-pop-note">{l.note}</span></div>
                <span className={`ba-pop-val ${l.bad ? 'is-bad' : ''}`}>{l.value}</span>
              </li>
            ))}
          </ul>
          <div className="ba-pop-actions">
            <button type="button" className="ba-pop-btn" onClick={onShow}>Show in table</button>
            <button type="button" className="ba-link" onClick={onAsk}>Ask a follow-up</button>
          </div>
        </>
      )}
    </div>
  );
}

export function InsightStrip({ insights, onShow, onAsk, onHide }: { insights: Insight[]; onShow: (i: Insight) => void; onAsk: (q: string) => void; onHide: () => void }) {
  return (
    <section className="ba-insights" aria-label="Insights">
      <div className="ba-insights-head">
        <span className="ba-insights-title"><SparkIcon size={14} /> {insights.length} insight{insights.length === 1 ? '' : 's'} on this budget</span>
        <BdsButton displayType="tertiary" text="Hide" onClick={onHide} />
      </div>
      <div className="ba-insights-grid">
        {insights.map(i => (
          <article key={i.id} className={`ba-insight ba-insight-${i.tone}`}>
            <BdsBadge text={i.kicker} displayType="info" />
            <BdsText as="div" size="heavy-md" className="ba-insight-title">{i.title}</BdsText>
            <BdsText as="p" size="normal-md" className="ba-insight-body">{i.body}</BdsText>
            <div className="ba-insight-actions">
              <BdsButton displayType="secondary" text="Show in table" onClick={() => onShow(i)} />
              <BdsButton displayType="tertiary" icon={<SparkIcon size={14} />} text="Ask AI" onClick={() => onAsk(i.ask)} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/* Right-aligned in the summary bar: a compact trigger that opens the insights as an overlay, so the page layout never grows. */
export function InsightsFlyout({ insights, onShow, onAsk }: { insights: Insight[]; onShow: (i: Insight) => void; onAsk: (q: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div className="ba-flyout" ref={ref}>
      <button type="button" className={`ba-flyout-btn ${open ? 'is-open' : ''}`} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <SparkIcon size={14} />
        <span><b>{insights.length}</b> insight{insights.length === 1 ? '' : 's'}</span>
        <BdsIcon name={open ? 'chevron-up' : 'chevron-down'} size={14} />
      </button>
      {open && (
        <div className="ba-flyout-pop" role="dialog" aria-label="Insights">
          {insights.map(i => (
            <article key={i.id} className={`ba-insight ba-insight-${i.tone}`}>
              <BdsBadge text={i.kicker} displayType="info" />
              <BdsText as="div" size="heavy-md" className="ba-insight-title">{i.title}</BdsText>
              <BdsText as="p" size="normal-md" className="ba-insight-body">{i.body}</BdsText>
              <div className="ba-insight-actions">
                <BdsButton displayType="secondary" text="Show in table" onClick={() => { setOpen(false); onShow(i); }} />
                <BdsButton displayType="tertiary" icon={<SparkIcon size={14} />} text="Ask AI" onClick={() => { setOpen(false); onAsk(i.ask); }} />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── AI view bar ── */

export type ViewChip = { label: string; onRemove: () => void };

export function AiViewBar({ onSubmit, busy, chips, result, onClearResult, suggestions }: {
  onSubmit: (q: string) => void; busy: boolean; chips: ViewChip[];
  result: { q: string; text: string; hl: number; sections?: FactSection[]; hint?: string } | null; onClearResult: () => void; suggestions: string[];
}) {
  const [v, setV] = useState('');
  const [focus, setFocus] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const submit = (q = v) => { if (q.trim() && !busy) { onSubmit(q); setV(''); setFocus(true); } };
  useEffect(() => {
    if (!focus) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setFocus(false); };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [focus]);
  const showSuggest = focus && !v && !busy && !result;
  const showResult = busy || (!!result && focus);
  return (
    <div className="ba-viewai-inline" ref={ref} aria-label="AI view bar">
      <div className="ba-composer">
        <span className="ba-viewai-spark"><SparkIcon size={12} /></span>
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          onFocus={() => setFocus(true)}
          onClick={() => setFocus(true)}
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') setFocus(false); }}
          placeholder="Ask AI or describe a view"
          aria-label="Describe the view you want"
        />
        <button type="button" className="ba-send" onClick={() => submit()} disabled={!v.trim() || busy} aria-label="Apply"><BdsIcon name="arrow-up" size={14} /></button>
      </div>
      {chips.length > 0 && (
        <div className="ba-viewai-chips">
          {chips.map(c => (
            <span key={c.label} className="ba-filter-chip">{c.label}<button type="button" onClick={c.onRemove} aria-label={`Remove ${c.label}`}>×</button></span>
          ))}
        </div>
      )}
      {(showSuggest || showResult) && (
        <div className="ba-viewai-drop">
          {showSuggest && (
            <div className="ba-chips ba-chips-inline">
              {suggestions.map(s => <button key={s} type="button" className="ba-chip" onClick={() => submit(s)}>{s}</button>)}
            </div>
          )}
          {showResult && (
            <div className="ba-inline-card">
              {result && !busy && <div className="ba-inline-q">{result.q}</div>}
              {busy ? <div className="ba-typing"><i /><i /><i /></div> : (
                <div className="ba-inline-a">
                  <div className={result?.sections?.length ? 'ba-lead' : ''}>{result?.text}</div>
                  <Sections sections={result?.sections} />
                  {result?.hint && <div className="ba-hint">{result.hint}</div>}
                </div>
              )}
              {!busy && <button type="button" className="ba-link" onClick={onClearResult}>Dismiss</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Job picker rail (prototype stand-in for the real left-hand job picker) ── */

export function JobRail({ jobs, currentId, overIds, open, onToggle, onSelect, allLabel, allSelected, onSelectAll }: {
  jobs: { id: string; name: string }[]; currentId: string; overIds: Set<string>; open: boolean; onToggle: () => void; onSelect: (id: string) => void;
  /** Row at the top of the list that scopes the assistant to every job. */
  allLabel?: string; allSelected?: boolean; onSelectAll?: () => void;
}) {
  if (!open) {
    return (
      <aside className="jcb-rail is-collapsed" aria-label="Job picker">
        <button type="button" className="jcb-rail-toggle" onClick={onToggle} aria-label="Show job picker" title="Show job picker"><BdsIcon name="chevron-right" size={14} /></button>
      </aside>
    );
  }
  return (
    <aside className="jcb-rail" aria-label="Job picker">
      <div className="jcb-rail-head">
        <span>Jobs</span>
        <button type="button" className="jcb-rail-toggle" onClick={onToggle} aria-label="Hide job picker" title="Hide job picker"><BdsIcon name="chevron-left" size={14} /></button>
      </div>
      <ul className="jcb-rail-list">
        {onSelectAll && (
          <li>
            <button type="button" className={`jcb-rail-job jcb-rail-all ${allSelected ? 'is-on' : ''}`} aria-current={allSelected} onClick={onSelectAll}>
              <span>{allLabel ?? 'All open jobs'}</span>
            </button>
          </li>
        )}
        {jobs.map(j => (
          <li key={j.id}>
            <button type="button" className={`jcb-rail-job ${j.id === currentId && !allSelected ? 'is-on' : ''}`} aria-current={j.id === currentId && !allSelected} onClick={() => onSelect(j.id)}>
              <span>{j.name}</span>
              {overIds.has(j.id) && <i className="jcb-rail-dot" title="Projected over budget" />}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}


/* ── Insight entry options: a strip above the grid and an edge tab ── */

/** A short chip for one insight, shown under the summary figure it explains. The detail stays in the tooltip and the agent's answer. */
export function InsightChip({ insight, onAsk }: { insight: Insight; onAsk: (q: string) => void }) {
  if (!insight.chip) return null;
  const go = (e: { stopPropagation: () => void }) => { e.stopPropagation(); onAsk(insight.ask); };
  return (
    <span role="link" tabIndex={0} className={`ob-ichip ob-ichip-${insight.tone}`} title={`${insight.title}. ${insight.body} Ask why.`} onClick={go} onKeyDown={e => { if (e.key === 'Enter') go(e); }}>
      <SparkIcon size={12} />{insight.chip}
    </span>
  );
}

/* Pager for the summary insight card: ‹ 1 of 3 › */
export function InsightNav({ n, i, setI }: { n: number; i: number; setI: (i: number) => void }) {
  if (n < 2) return null;
  return (
    <span className="ba-strip-nav ba-card-nav">
      <button type="button" aria-label="Previous insight" onClick={() => setI((i - 1 + n) % n)}>&lsaquo;</button>
      {i + 1} of {n}
      <button type="button" aria-label="Next insight" onClick={() => setI((i + 1) % n)}>&rsaquo;</button>
    </span>
  );
}

/* One quiet sentence about the most important thing, with a single link. */
export function InsightSentence({ insight, onAct }: { insight?: Insight; onAct: (i: Insight) => void }) {
  if (!insight) return null;
  return (
    <div className="ba-sentence" role="region" aria-label="Insight">
      <SparkIcon size={15} />
      <span className="ba-sentence-text">{(insight.line ?? insight.title).replace(/\.$/, '')}.</span>
      <button type="button" className="ba-sentence-link" onClick={() => onAct(insight)}>{insight.fix?.label ?? 'Ask why'}</button>
    </div>
  );
}

/* Header button with a count. The summary stays untouched and the list opens from here. */
export function InsightsButton({ insights, onAct }: { insights: Insight[]; onAct: (i: Insight) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  if (!insights.length) return null;
  return (
    <div className="ba-ins-btn-wrap" ref={ref}>
      <button type="button" className="ba-ask-btn ba-ins-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <SparkIcon size={16} /> Insights <span className="ba-ins-count">{insights.length}</span><BdsIcon name={open ? 'chevron-up' : 'chevron-down'} size={14} />
      </button>
      {open && (
        <div className="ba-ins-pop" role="dialog" aria-label="Insights">
          {insights.map(i => (
            <div key={i.id} className="ba-ins-row">
              <span className="ba-ins-line">{(i.line ?? i.title).replace(/\.$/, '')}</span>
              <button type="button" className="ba-sentence-link" onClick={() => { setOpen(false); onAct(i); }}>{i.fix?.label ?? 'Ask why'}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function InsightLine({ insights, onAsk }: { insights: Insight[]; onAsk: (q: string) => void }) {
  const [i, setI] = useState(0);
  if (!insights.length) return null;
  const cur = insights[Math.min(i, insights.length - 1)];
  return (
    <div className={`ba-strip ba-strip-${cur.tone}`} role="region" aria-label="Insights">
      <SparkIcon size={16} />
      <div className="ba-strip-text"><b>{cur.title}.</b> <span>{cur.body}</span></div>
      <button type="button" className="ba-strip-act" onClick={() => onAsk(cur.ask)}>Ask why</button>
      {insights.length > 1 && (
        <span className="ba-strip-nav">
          <button type="button" aria-label="Previous insight" onClick={() => setI((i - 1 + insights.length) % insights.length)}>&lsaquo;</button>
          {Math.min(i, insights.length - 1) + 1} of {insights.length}
          <button type="button" aria-label="Next insight" onClick={() => setI((i + 1) % insights.length)}>&rsaquo;</button>
        </span>
      )}
    </div>
  );
}

