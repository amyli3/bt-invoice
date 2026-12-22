import { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback, Fragment, type MouseEvent as ReactMouseEvent } from 'react';
import '../bds-tokens.css';
import { BdsButton, BdsIcon, BdsText } from '../bds';
import { ChatSurface, FloatingBar, FloatingLauncher, ScopeChip, SparkIcon, useBudgetChat, sumRows, type AiVariant, type AiReply, type Highlight, type Scope, type Thread, type ChatUi, type FactRow, type FactSection } from './BudgetAssistant';
import CostDetailPanel from './CostDetailPanel';
import BillsPage from './BillsPage';
import ChangeOrderPage from './ChangeOrderPage';
import InvoiceRecordModal from './InvoiceRecordModal';
import { AiViewBar, CellPopover, JobRail, InsightsFlyout, InsightLine, InsightNav, InsightSentence, InsightsButton, buildInsights, explainCategory, explainRow, type Explain, type Insight, type PopPos } from './BudgetAiVariants';
import { recordsMentioned, allRecords, recordData, bulkBills, bulkBillSource, breakdownFor, cellsFor, cardFor, billSeed, coSeed, invoiceSeed, poPage, allowancePanel, selectionPage, ENTITY_NAME, type Source, type SourceCard, type BreakdownCol, type BreakdownTag } from '../budgetSources';
import { MARKUP_PCT, type BudgetRow } from '../jcbMockData';
import { JOBS, rowsForJob, statsForJob } from '../jcbJobs';
import { useReviewSettings } from '../reviewSettings';

const JOB_STATS = Object.fromEntries(JOBS.map(j => [j.id, statsForJob(j)]));

const fmt = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const fmtSigned = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
const fmtPct = (n: number) => `${n.toFixed(1)}%`;

const VIEWS = [
  { id: 'all', label: 'All columns' },
  { id: 'job', label: 'Job costing' },
  { id: 'client', label: 'Client pricing' },
  { id: 'invoicing', label: 'Invoicing' },
  { id: 'profit', label: 'Profit' },
] as const;
type ViewId = typeof VIEWS[number]['id'];

// Prototype-only: credit memos applied to this job, subtracted from projected profit.
const APPLIED_CREDIT_MEMOS = 4200;

const svgProps = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const InfoIcon = ({ className = '' }: { className?: string }) => (
  <svg {...svgProps} className={className}><circle cx="12" cy="12" r="9" /><line x1="12" y1="11" x2="12" y2="16.5" /><circle cx="12" cy="7.8" r="0.6" fill="currentColor" /></svg>
);
const ShareIcon = () => (
  <svg {...svgProps}><path d="M12 15V3" /><polyline points="8 7 12 3 16 7" /><path d="M5 12v8h14v-8" /></svg>
);
const HomeIcon = () => (
  <svg {...svgProps}><path d="M4 11l8-7 8 7" /><path d="M6 10v10h12V10" /></svg>
);
const FilterIcon = () => (
  <svg {...svgProps}><polygon points="3 4 21 4 14 12.5 14 20 10 18 10 12.5 3 4" /></svg>
);

/** Scroll a highlighted cell into view, keeping it clear of the sticky cost-code column. */
function revealCell(cell: Element) {
  const wrap = document.querySelector('.jcb-table-wrap') as HTMLElement | null;
  if (wrap) {
    const sticky = (wrap.querySelector('th.jcb-col-code') as HTMLElement | null)?.getBoundingClientRect().width ?? 0;
    const w = wrap.getBoundingClientRect();
    const c = cell.getBoundingClientRect();
    const left = w.left + sticky + 8;
    if (c.left < left || c.right > w.right - 8) wrap.scrollTo({ left: wrap.scrollLeft + (c.left - left), behavior: 'smooth' });
  }
  cell.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
}

/* ── Component ── */

/** History groups read Today, Yesterday, then a plain date. */
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// Record types that have a real page in the prototype; the modal's button opens it in a new tab.
const ENTITY_PAGE: Record<string, string | undefined> = { change_order: 'change-order-list', bill: 'bills', invoice: 'owner-invoices', selection: 'selections' };
const TAG_PATHS: Record<string, string> = {
  estimate: 'M6 3h9l3 3v15H6zM9 11h6M9 15h6',
  allowance: 'M12 3v18M16 7.5C16 6 14.2 5 12 5s-4 1-4 2.5S9.8 10 12 10s4 1.5 4 3-1.8 2.5-4 2.5-4-1-4-2.5',
  selection: 'M5 12l4 4 10-10',
  change_order: 'M4 7h13l-3-3M20 17H7l3 3',
  purchase_order: 'M6 6h13l-1.5 8H8zM6 6L5 3H3M9 19h.01M17 19h.01',
  bill: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  invoice: 'M6 3h9l3 3v15H6zM9 12h6M9 16h4',
};
const KIND_LABEL: Record<string, string> = { estimate: 'Estimate', allowance: 'Allowance', selection: 'Selection', change_order: 'Change order', purchase_order: 'Purchase order', bill: 'Bill', invoice: 'Invoice' };
const money2 = (n: number) => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
function TagChip({ tag, onSelect }: { tag: BreakdownTag; card?: SourceCard; onSelect: () => void }) {
  return (
    <button type="button" className="jcb-tag" data-kind={tag.kind} onClick={onSelect}>
      <span className="jcb-tag-main">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TAG_PATHS[tag.kind]} /></svg>
        <span className="jcb-tag-title">{tag.title}</span>
      </span>
      <span className="jcb-tag-amt">{money2(tag.amount)}</span>
    </button>
  );
}

export default function JobCostingBudget({ onBack }: { onBack?: () => void; onOpenJPS?: () => void }) {
  const [jobId, setJobId] = useState('sample');
  const currentJob = JOBS.find(j => j.id === jobId)!;
  const ROWS = useMemo(() => rowsForJob(currentJob), [currentJob]);
  const [railOpen, setRailOpen] = useState(true);
  // The docked panel and job rail sit below the top nav, whatever height it renders at.
  const [navH, setNavH] = useState(48);
  useLayoutEffect(() => {
    const measure = () => { const n = document.querySelector('.topnav'); if (n) setNavH(Math.round(n.getBoundingClientRect().bottom)); };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const [scope, setScope] = useState<Scope>({ kind: 'job' });
  // The page only goes blank when the builder picks "all jobs" in the job picker. Asking the chat across jobs leaves the page alone.
  const [pageAll, setPageAll] = useState(false);
  const [search, setSearch] = useState('');
  const [rowHl, setRowHl] = useState<string[]>([]);
  const [entity, setEntity] = useState<Source | null>(null);
  const [tagHl, setTagHl] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (code: string) => setExpanded(prev => { const n = new Set(prev); n.has(code) ? n.delete(code) : n.add(code); return n; });
  const [collapsedCats, setCollapsedCats] = useState<Set<string>>(new Set());
  // Chosen from the Review panel, not from a control on the page.
  const aiVariant: AiVariant = useReviewSettings().aiEntry;
  const insightEntry = useReviewSettings().insightEntry;
  const entityLayout = useReviewSettings().entityLayout;
  const autoHl = useReviewSettings().autoHighlight;
  // Set when the builder asks the agent to highlight something. The grid stays untouched otherwise.
  const hlAskedCodes = useRef<string[] | null>(null);
  const isCell = aiVariant === 'cell' || aiVariant === 'compare';
  const [aiOpen, setAiOpen] = useState(() => typeof window !== 'undefined' && window.innerWidth > 1100);
  const [detailRow, setDetailRow] = useState<BudgetRow | null>(null);
  const [view, setView] = useState<ViewId>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [openPopover, setOpenPopover] = useState<string | null>(null);
  const [aiFilter, setAiFilter] = useState<{ over: boolean; category: string | null }>({ over: false, category: null });
  const [viewBusy, setViewBusy] = useState(false);
  const [viewResult, setViewResult] = useState<{ q: string; text: string; hl: number; sections?: FactSection[]; hint?: string } | null>(null);
  const [manualHl, setManualHl] = useState<Highlight[]>([]);
  const [hlDismissedAt, setHlDismissedAt] = useState(-1);
  const [cellPop, setCellPop] = useState<{ spec: Explain; pos: PopPos } | null>(null);
  const closeCellPop = useCallback(() => setCellPop(null), []);
  // The AI view bar only becomes a docked panel once a question has been asked.
  const usesPanel = isCell || ((aiVariant === 'view' || aiVariant === 'bar') && aiOpen);
  const toggleCat = (cat: string) => setCollapsedCats(prev => {
    const next = new Set(prev);
    if (next.has(cat)) next.delete(cat); else next.add(cat);
    return next;
  });
  const togglePopover = (id: string) => setOpenPopover(prev => prev === id ? null : id);
  // A column popover closes on any click outside its title button and card, or on Escape.
  useEffect(() => {
    if (!openPopover) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as Element | null)?.closest('.jcb-col-title-btn, .jcb-col-popover')) setOpenPopover(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenPopover(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [openPopover]);

  const COL_INFO: Record<string, { label: string; desc: string; formula?: string }> = {
    code: { label: 'Cost codes', desc: 'Buildertrend cost code, name, and cost type. Cost codes group related budget lines.' },
    orig: { label: 'Original budget costs', desc: 'Planned job cost baseline from the signed estimate.', formula: 'Taken from the signed proposal.' },
    rev: { label: 'Revised budget costs', desc: 'Approved working budget after scope and change adjustments.', formula: 'Original budget costs + approved change orders + approved selections.' },
    com: { label: 'Committed costs', desc: 'Total approved cost commitments to date.', formula: 'Approved purchase orders + approved variance POs.' },
    act: { label: 'Actual costs', desc: 'Total costs incurred and officially recorded.', formula: 'Open and paid bills. Accounting method set to accrual.' },
    bv: { label: 'Builder variance', desc: 'Costs absorbed by the builder, not passed to the client.', formula: 'Bills marked as variance.' },
    proj: { label: 'Projected costs', desc: 'Forecasted total expected cost at completion.', formula: 'Based on projection reference. Adjustments are added after the initial calculation.' },
    ctt: { label: 'Cost to complete', desc: 'Remaining forecasted spend required to complete this code.', formula: 'Projected costs − Actual costs.' },
    rvp: { label: 'Revised vs projected', desc: 'Indicates whether you are trending over or under budget.', formula: 'Revised budget costs − Projected costs.' },
    ocp: { label: 'Original client price', desc: 'Original client contract price, pre-tax.', formula: 'Original budget costs + markup/margin.' },
    rcp: { label: 'Revised client price', desc: 'Current approved client contract price (excl. tax).', formula: 'Projected costs − Builder variance + markup/margin.' },
    ai: { label: 'Amount invoiced', desc: 'Total amount invoiced to client to date.', formula: 'Sent invoices.' },
    rti: { label: 'Remaining to invoice', desc: 'Contract value remaining to invoice to client.', formula: 'Revised client price − Amount invoiced.' },
    pp: { label: 'Projected profit', desc: 'Forecasted profit based on projected total costs.', formula: 'Revised client price − Projected costs − applied credit memos.' },
    pm: { label: 'Projected margin %', desc: 'Forecasted profit percentage on contract value.', formula: 'Projected profit ÷ Revised client price.' },
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ROWS.filter(r =>
      (!aiFilter.over || r.projectedCosts > r.revisedBudgetCosts) &&
      (!aiFilter.category || r.category === aiFilter.category) &&
      (!q ||
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.costType.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q))
    );
  }, [search, aiFilter]);

  const totals = useMemo(() => {
    const t = rows.reduce(
      (acc, r) => {
        acc.originalBudgetCosts += r.originalBudgetCosts;
        acc.revisedBudgetCosts += r.revisedBudgetCosts;
        acc.committedCosts += r.committedCosts;
        acc.actualCosts += r.actualCosts;
        acc.builderVariance += r.builderVariance;
        acc.projectedCosts += r.projectedCosts;
        acc.originalOwnerPrice += r.originalOwnerPrice;
        acc.revisedOwnerPrice += r.revisedOwnerPrice;
        acc.amountInvoiced += r.amountInvoiced;
        return acc;
      },
      { originalBudgetCosts: 0, revisedBudgetCosts: 0, committedCosts: 0, actualCosts: 0, builderVariance: 0, projectedCosts: 0, originalOwnerPrice: 0, revisedOwnerPrice: 0, amountInvoiced: 0 }
    );
    const costToComplete = t.projectedCosts - t.actualCosts;
    const revisedVsProjected = t.revisedBudgetCosts - t.projectedCosts;
    const remainingToInvoice = t.revisedOwnerPrice - t.amountInvoiced;
    const customerPayable = -revisedVsProjected - t.builderVariance;
    const customerPayableWithMarkup = customerPayable * (1 + MARKUP_PCT);
    return { ...t, costToComplete, revisedVsProjected, remainingToInvoice, customerPayable, customerPayableWithMarkup };
  }, [rows]);

  const grouped = useMemo(() => {
    const byCategory = new Map<string, BudgetRow[]>();
    for (const r of rows) {
      if (!byCategory.has(r.category)) byCategory.set(r.category, []);
      byCategory.get(r.category)!.push(r);
    }
    return Array.from(byCategory.entries()).map(([category, items]) => {
      const sub = items.reduce(
        (acc, r) => {
          acc.originalBudgetCosts += r.originalBudgetCosts;
          acc.revisedBudgetCosts += r.revisedBudgetCosts;
          acc.committedCosts += r.committedCosts;
          acc.actualCosts += r.actualCosts;
          acc.builderVariance += r.builderVariance;
          acc.projectedCosts += r.projectedCosts;
          acc.originalOwnerPrice += r.originalOwnerPrice;
          acc.revisedOwnerPrice += r.revisedOwnerPrice;
          acc.amountInvoiced += r.amountInvoiced;
          return acc;
        },
        { originalBudgetCosts: 0, revisedBudgetCosts: 0, committedCosts: 0, actualCosts: 0, builderVariance: 0, projectedCosts: 0, originalOwnerPrice: 0, revisedOwnerPrice: 0, amountInvoiced: 0 }
      );
      const costToComplete = sub.projectedCosts - sub.actualCosts;
      const revisedVsProjected = sub.revisedBudgetCosts - sub.projectedCosts;
      const remainingToInvoice = sub.revisedOwnerPrice - sub.amountInvoiced;
      const projectedProfit = sub.revisedOwnerPrice - sub.projectedCosts;
      const projectedMargin = sub.revisedOwnerPrice ? (projectedProfit / sub.revisedOwnerPrice) * 100 : 0;
      return { category, items, sub: { ...sub, costToComplete, revisedVsProjected, remainingToInvoice, projectedProfit, projectedMargin } };
    });
  }, [rows]);

  // Headline summary always reflects the whole job, not the filtered grid.
  const job = useMemo(() => {
    const revised = ROWS.reduce((a, r) => a + r.revisedOwnerPrice, 0);
    const original = ROWS.reduce((a, r) => a + r.originalOwnerPrice, 0);
    const projected = ROWS.reduce((a, r) => a + r.projectedCosts, 0);
    const p = revised - projected - APPLIED_CREDIT_MEMOS;
    return { revised, projected, profit: p, margin: revised ? (p / revised) * 100 : 0, vsEstimatedPct: original ? ((revised / original) - 1) * 100 : 0 };
  }, [ROWS]);
  const profit = totals.revisedOwnerPrice - totals.projectedCosts - APPLIED_CREDIT_MEMOS;
  const margin = totals.revisedOwnerPrice ? (profit / totals.revisedOwnerPrice) * 100 : 0;

  // Insights — match real DifferenceFooter logic

  // Written explanation and next steps for an over-budget cost code, built only from the row's own numbers.
  const overrunNarrative = (r: BudgetRow): { why: string; suggest: string[] } => {
    const over = r.projectedCosts - r.revisedBudgetCosts;
    const parts: string[] = [];
    const suggest: string[] = [];
    const raised = r.revisedBudgetCosts - r.originalBudgetCosts;
    if (r.actualCosts > r.revisedBudgetCosts) {
      parts.push(`Bills already paid or entered total ${fmt(r.actualCosts)}, which is ${fmt(r.actualCosts - r.revisedBudgetCosts)} past the ${fmt(r.revisedBudgetCosts)} budget before anything else is counted.`);
      suggest.push('Review the bills on this code for duplicates or work that belongs on another code.');
    } else if (r.committedCosts > r.revisedBudgetCosts) {
      parts.push(`Purchase orders and subcontracts commit you to ${fmt(r.committedCosts)}, already above the ${fmt(r.revisedBudgetCosts)} budget, so the overage is locked in even though less has been billed so far.`);
      suggest.push('Check whether the PO amount was agreed at a higher price than the estimate. If it was, the budget needs to move with it.');
    } else {
      parts.push(`Projected cost of ${fmt(r.projectedCosts)} is above the ${fmt(r.revisedBudgetCosts)} budget, but spent and committed amounts are still under it. The rest comes from remaining work expected to cost more than what was left in the budget.`);
      suggest.push('Re-check the remaining work on this code. If the estimate for it is stale, update the projected cost.');
    }
    if (r.builderVariance) parts.push(`${fmt(r.builderVariance)} of it is marked as builder variance.`);
    if (raised > 0) parts.push(`The budget was already raised by ${fmt(raised)} from the original ${fmt(r.originalBudgetCosts)}, so this is on top of an earlier increase.`);
    else if (raised === 0) parts.push('The budget has not been changed since the original estimate, so nothing was added to cover it.');
    if (r.revisedOwnerPrice <= r.originalOwnerPrice) suggest.push(`The client price has not gone up with this cost. If the extra work was the client's request, a change order of about ${fmt(over)} plus markup would recover it.`);
    if (r.builderVariance) suggest.push('If the variance is a one-time mistake, leave it marked so it stays out of future estimates. If it will repeat, raise the unit cost in your catalog.');
    else suggest.push('If this code runs over on every job, raise its price in your estimate template.');
    return { why: parts.join(' '), suggest };
  };

  const answer = (q: string): AiReply => {
    const t = q.toLowerCase();
    const minus = (n: number) => '−' + fmt(n);
    if (/\b(every|all|each|list)\b.*\b(bills?|records?|references?)\b|records behind|bills behind/.test(t) && !ROWS.some(r => t.includes(r.code))) {
      const bills = bulkBills(ROWS);
      const total = bills.reduce((a, b) => a + b.amount, 0);
      const n = new Set(bills.map(b => b.code)).size;
      return {
        text: `${bills.length} bills make up the ${fmt(total)} of actual costs, across ${n} cost codes.`,
        hint: 'Open the list to search the bills or filter by cost code.',
        refs: bills.map(b => ({ source: bulkBillSource(b), sub: `${b.vendor}, ${b.code}`, amount: money2(b.amount) })),
      };
    }
    if (/builder variance|variance bills?|marked as variance/.test(t) && jobId === 'sample') {
      return {
        text: `${fmt(3600)} is marked as builder variance on 3 cost codes: Bill 8710 on 3100 Framing, Bill 8790 on 7500 Electrical rough-in, and Bill 8812 on 4500 HVAC. The client is not billed for these.`,
        sections: [{ title: 'Builder variance bills', rows: [{ label: '7500 Electrical rough-in', value: fmt(1600) }, { label: '3100 Framing', value: fmt(1200) }, { label: '4500 HVAC', value: fmt(800) }] }],
      };
    }
    if (jobId === 'sample' && !ROWS.some(r => t.includes(r.code))) {
      if (/\bchange orders?\b|\bcos\b/.test(t)) {
        const cos = recordData.changeOrders();
        const sum = cos.reduce((a, c) => a + c.amount, 0);
        const name = (code: string) => `${code} ${ROWS.find(r => r.code === code)?.name ?? ''}`.trim();
        const big = [...cos].sort((x, y) => Math.abs(y.amount) - Math.abs(x.amount))[0];
        return {
          text: `${cos.length} approved change orders moved the budget by ${fmtSigned(sum)}.`,
          sections: [{ title: 'Approved change orders', rows: cos.map(c => ({ label: c.label, value: fmtSigned(c.amount), bad: c.amount < 0 })) }, { rows: [{ label: 'Net change', value: fmtSigned(sum), strong: true }] }, { title: 'Waiting on the client', rows: recordData.pendingChangeOrders().map(c => ({ label: c.label, value: fmtSigned(c.amount) })) }],
          why: `The biggest is ${big.label} on ${name(big.code)}. The others are on ${cos.filter(c => c !== big).map(c => name(c.code)).join(' and ')}. Pending change orders are not in these numbers until the client approves them.`,
        };
      }
      if (/\bselections?\b|allowance/.test(t)) {
        const sels = recordData.selections(ROWS);
        const approved = sels.filter(x => x.status.startsWith('Approved')), pending = sels.filter(x => !x.status.startsWith('Approved'));
        const sum = (l: typeof sels) => l.reduce((a, x) => a + x.amount, 0);
        return {
          text: `${approved.length} selections are approved by the client, setting ${fmt(sum(approved))} of the revised budget. ${pending.length} more are waiting on the client for ${fmt(sum(pending))}.`,
          sections: [
            { title: 'Approved', rows: approved.map(x => ({ label: x.label, value: fmt(x.amount) })) },
            { title: 'Waiting on the client', rows: pending.map(x => ({ label: x.label, value: fmt(x.amount) })) },
          ],
          why: 'The approved allowance selections all landed on their allowances. CO-014 Upgraded cabinet package and CO-016 Hardwood selection upgrade then raised two of them by $4,000.00 and $3,000.00.',
        };
      }
      if (/\binvoice(s|d)?\b/.test(t)) {
        const invs = recordData.invoices(ROWS);
        return {
          text: `${invs.length} invoices have been sent for ${fmt(totals.amountInvoiced)}. ${fmt(totals.remainingToInvoice)} is left to invoice.`,
          sections: [
            { title: 'Invoices', rows: invs.map(v => ({ label: v.label, value: fmt(v.total) })) },
            { rows: [{ label: 'Client price', value: fmt(totals.revisedOwnerPrice) }, { label: 'Invoiced so far', value: fmt(totals.amountInvoiced) }, { label: 'Left to invoice', value: fmt(totals.remainingToInvoice), strong: true }] },
          ],
          calc: [[{ label: 'Client price', value: fmt(totals.revisedOwnerPrice) }, { op: '−', label: 'Invoiced so far', value: fmt(totals.amountInvoiced) }, { op: '=', label: 'Left to invoice', value: fmt(totals.remainingToInvoice), strong: true }]],
        };
      }
    }
    const hit = ROWS.find(r => t.includes(r.code.toLowerCase()));
    if (hit) {
      const d = hit.projectedCosts - hit.revisedBudgetCosts;
      const hl: Highlight[] = [{ code: hit.code, col: 'rev' }, { code: hit.code, col: 'proj' }, { code: hit.code, col: 'rvp' }];
      if (hit.actualCosts > hit.revisedBudgetCosts) hl.push({ code: hit.code, col: 'act' });
      if (hit.builderVariance) hl.push({ code: hit.code, col: 'bv' });
      if (hit.committedCosts > hit.revisedBudgetCosts) hl.push({ code: hit.code, col: 'com' });
      const why: FactRow[] = [];
      if (hit.actualCosts > hit.revisedBudgetCosts) why.push({ label: 'Spent so far is already over budget', value: fmt(hit.actualCosts), bad: true });
      if (hit.builderVariance) why.push({ label: 'Marked as builder variance', value: fmt(hit.builderVariance), bad: true });
      if (hit.committedCosts > hit.revisedBudgetCosts) why.push({ label: 'Committed to vendors', value: fmt(hit.committedCosts), bad: true });
      const sections: FactSection[] = [{ rows: [
        { label: 'Revised budget', value: fmt(hit.revisedBudgetCosts) },
        { label: 'Projected cost', value: fmt(hit.projectedCosts) },
        { label: d > 0 ? 'Over budget by' : 'Under budget by', value: fmt(Math.abs(d)), bad: d > 0, strong: true },
      ] }];
      if (why.length) sections.push({ title: 'Why', rows: why });
      return {
        text: d > 0 ? `${hit.code} ${hit.name} is ${fmt(d)} over budget.` : `${hit.code} ${hit.name} is on track.`,
        sections, highlights: hl,
        calc: [[{ label: 'Projected cost', value: fmt(hit.projectedCosts) }, { op: '−', label: 'Revised budget', value: fmt(hit.revisedBudgetCosts) }, { op: '=', label: d > 0 ? 'Over budget by' : 'Under budget by', value: fmt(Math.abs(d)), strong: true }]],
        ...(d > 0 ? overrunNarrative(hit) : {}),
      };
    }
    const catsList = [...new Set(ROWS.map(r => r.category))];
    const byCat = (pick: (r: BudgetRow) => number): FactRow[] => catsList.map(c => ({ label: c, value: fmt(ROWS.filter(r => r.category === c).reduce((a, r) => a + pick(r), 0)) }));
    if (t.includes('revised price')) {
      const original = ROWS.reduce((a, r) => a + r.originalOwnerPrice, 0);
      const diff = job.revised - original;
      const moved = ROWS.map(r => ({ r, d: r.revisedOwnerPrice - r.originalOwnerPrice })).filter(x => x.d !== 0).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
      const sections: FactSection[] = [{ rows: [
        { label: 'Original estimate', value: fmt(original) },
        { label: 'Revised price', value: fmt(job.revised) },
        { label: 'Change', value: fmtSigned(diff), strong: true },
      ] }];
      if (moved.length) sections.push({ title: 'Biggest changes', rows: moved.slice(0, 4).map(x => ({ label: `${x.r.code} ${x.r.name}`, value: fmtSigned(x.d), bad: x.d < 0 })) });
      return {
        text: diff === 0 ? 'Your price matches the original estimate.' : `Your revised price is ${fmt(Math.abs(diff))} ${diff > 0 ? 'higher' : 'lower'} than the estimate.`,
        sections, hint: 'Price changes come from approved change orders and selections.',
        calc: [[{ label: 'Revised price', value: fmt(job.revised) }, { op: '−', label: 'Original estimate', value: fmt(original) }, { op: '=', label: 'Change', value: fmtSigned(diff), strong: true }]],
        highlights: moved.slice(0, 4).map(x => ({ code: x.r.code, col: 'rcp' })),
      };
    }
    if (t.includes('client price')) {
      return {
        text: `Your client price is ${fmt(job.revised)}, with a ${fmtPct(job.margin)} profit margin.`,
        sections: [{ title: 'By category', rows: byCat(r => r.revisedOwnerPrice) }, { rows: [{ label: 'Client price', value: fmt(job.revised), strong: true }] }],
        hint: 'Client price is your projected cost plus markup or margin.',
        calc: [[{ label: 'Projected profit', value: fmt(job.profit) }, { op: '÷', label: 'Client price', value: fmt(job.revised) }, { op: '=', label: 'Profit margin', value: fmtPct(job.margin), strong: true }]],
      };
    }
    if (t.includes('projected cost')) {
      const spent = ROWS.reduce((a, r) => a + r.actualCosts, 0);
      return {
        text: `You're projected to spend ${fmt(job.projected)} to finish this job.`,
        sections: [
          { rows: [{ label: 'Spent so far', value: fmt(spent) }, { label: 'Still to spend', value: fmt(job.projected - spent) }, { label: 'Projected cost', value: fmt(job.projected), strong: true }] },
          { title: 'By category', rows: byCat(r => r.projectedCosts) },
        ],
        calc: [[{ label: 'Spent so far', value: fmt(spent) }, { op: '+', label: 'Still to spend', value: fmt(job.projected - spent) }, { op: '=', label: 'Projected cost', value: fmt(job.projected), strong: true }]],
      };
    }
    if (t.includes('credit memo')) {
      return {
        text: `${fmt(APPLIED_CREDIT_MEMOS)} in credit memos are applied to this job.`,
        sections: [{ rows: [
          { label: 'Profit before credit memos', value: fmt(job.profit + APPLIED_CREDIT_MEMOS) },
          { label: 'Credit memos', value: minus(APPLIED_CREDIT_MEMOS) },
          { label: 'Projected profit', value: fmt(job.profit), strong: true },
        ] }],
        hint: 'Credit memos reduce your projected profit dollar for dollar.',
        calc: [[{ label: 'Profit before credit memos', value: fmt(job.profit + APPLIED_CREDIT_MEMOS) }, { op: '−', label: 'Credit memos', value: fmt(APPLIED_CREDIT_MEMOS) }, { op: '=', label: 'Projected profit', value: fmt(job.profit), strong: true }]],
      };
    }
    const cat = [...new Set(ROWS.map(r => r.category))].find(c => t.includes(c.toLowerCase()));
    if (cat) {
      const items = ROWS.filter(r => r.category === cat && r.projectedCosts > r.revisedBudgetCosts);
      if (!items.length) return `${cat} is within budget.`;
      const total = items.reduce((a, r) => a + r.projectedCosts - r.revisedBudgetCosts, 0);
      return {
        text: `${cat} is ${fmt(total)} over budget.`,
        sections: [{ title: 'Cost codes over budget', rows: items.map(r => ({ label: `${r.code} ${r.name}`, value: '+' + fmt(r.projectedCosts - r.revisedBudgetCosts), bad: true })) }],
        calc: [sumRows(items.map(r => ({ label: `${r.code} ${r.name}`, n: r.projectedCosts - r.revisedBudgetCosts })), `${cat} over budget`, fmt)],
        highlights: [{ code: `cat:${cat}`, col: 'rvp' }, ...items.map(r => ({ code: r.code, col: 'rvp' }))],
      };
    }
    const over = [...rows].map(r => ({ r, d: r.projectedCosts - r.revisedBudgetCosts })).filter(x => x.d > 0).sort((a, b) => b.d - a.d);
    const overRows = (n: number): FactRow[] => over.slice(0, n).map(x => ({ label: `${x.r.code} ${x.r.name}`, value: '+' + fmt(x.d), bad: true }));
    if ((t.includes('over') || t.includes('budget')) && !/change|original/.test(t)) {
      if (!over.length) return 'No cost codes are over budget right now.';
      return {
        text: `${over.length} cost code${over.length === 1 ? ' is' : 's are'} over budget, ${fmt(over.reduce((a, x) => a + x.d, 0))} in all.`,
        sections: [
          { title: over.length > 5 ? 'Biggest overruns' : 'Over budget', rows: overRows(5) },
          { title: 'By category', rows: (() => { const m = new Map<string, number>(); over.forEach(x => m.set(x.r.category, (m.get(x.r.category) ?? 0) + x.d)); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([c, d]) => ({ label: c, value: '+' + fmt(d), bad: true })); })() },
        ],
        highlights: over.map(x => ({ code: x.r.code, col: 'rvp' })),
        calc: [sumRows(over.map(x => ({ label: `${x.r.code} ${x.r.name}`, n: x.d })), 'Total over budget', fmt)],
        ...(() => {
          const top = over[0], e = overrunNarrative(top.r);
          const total = over.reduce((a, x) => a + x.d, 0);
          const share = Math.round((top.d / total) * 100);
          return { why: `${top.r.code} ${top.r.name} is the biggest driver at ${fmt(top.d)}, about ${share}% of the total. ${e.why}`, suggest: [`Start with ${top.r.code} ${top.r.name}. ${e.suggest[0]}`, ...e.suggest.slice(1, 3)] };
        })(),
      };
    }
    if (t.includes('profit') || t.includes('why') || t.includes('margin') || t.includes('explain')) {
      const sections: FactSection[] = [{ rows: [
        { label: 'Client price', value: fmt(totals.revisedOwnerPrice) },
        { label: 'Projected cost', value: minus(totals.projectedCosts) },
        { label: 'Credit memos', value: minus(APPLIED_CREDIT_MEMOS) },
        { label: 'Projected profit', value: fmt(profit), strong: true },
      ] }];
      if (over.length) sections.push({ title: 'Biggest overruns', rows: overRows(3) });
      return {
        text: `You're projected to make ${fmt(profit)}, a ${fmtPct(margin)} margin.`,
        sections,
        highlights: over.slice(0, 3).flatMap(x => [{ code: x.r.code, col: 'proj' }, { code: x.r.code, col: 'rvp' }]),
        calc: [[{ label: 'Client price', value: fmt(totals.revisedOwnerPrice) }, { op: '−', label: 'Projected cost', value: fmt(totals.projectedCosts) }, { op: '−', label: 'Credit memos', value: fmt(APPLIED_CREDIT_MEMOS) }, { op: '=', label: 'Projected profit', value: fmt(profit), strong: true }], [{ label: 'Projected profit', value: fmt(profit) }, { op: '÷', label: 'Client price', value: fmt(totals.revisedOwnerPrice) }, { op: '=', label: 'Margin', value: fmtPct(margin), strong: true }]],
      };
    }
    if (t.includes('invoice') || t.includes('bill')) {
      return {
        text: `${fmt(totals.remainingToInvoice)} is left to invoice.`,
        sections: [{ rows: [
          { label: 'Client price', value: fmt(totals.revisedOwnerPrice) },
          { label: 'Invoiced so far', value: fmt(totals.amountInvoiced) },
          { label: 'Left to invoice', value: fmt(totals.remainingToInvoice), strong: true },
        ] }],
        calc: [[{ label: 'Client price', value: fmt(totals.revisedOwnerPrice) }, { op: '−', label: 'Invoiced so far', value: fmt(totals.amountInvoiced) }, { op: '=', label: 'Left to invoice', value: fmt(totals.remainingToInvoice), strong: true }]],
      };
    }
    if (t.includes('change') || t.includes('original')) {
      const change = totals.revisedBudgetCosts - totals.originalBudgetCosts;
      const moved = rows.map(r => ({ r, d: r.revisedBudgetCosts - r.originalBudgetCosts })).filter(x => x.d !== 0).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
      return {
        text: change === 0 ? 'Your budget hasn’t changed since the original.' : `Your budget is ${fmt(Math.abs(change))} ${change > 0 ? 'higher' : 'lower'} than the original.`,
        sections: [{ rows: [
          { label: 'Original budget', value: fmt(totals.originalBudgetCosts) },
          { label: 'Revised budget', value: fmt(totals.revisedBudgetCosts) },
          { label: 'Change', value: fmtSigned(change), strong: true },
        ] }, ...(moved.length ? [{ title: 'Biggest changes', rows: moved.slice(0, 4).map(x => ({ label: `${x.r.code} ${x.r.name}`, value: fmtSigned(x.d) })) }] : [])],
        highlights: moved.slice(0, 4).map(x => ({ code: x.r.code, col: 'rev' })),
        hint: 'Changes come from approved change orders and selections.',
        calc: [[{ label: 'Revised budget', value: fmt(totals.revisedBudgetCosts) }, { op: '−', label: 'Original budget', value: fmt(totals.originalBudgetCosts) }, { op: '=', label: 'Change', value: fmtSigned(change), strong: true }]],
      };
    }
    return 'I can help with costs, profit, invoicing and changes on this budget. Try one of the suggestions.';
  };
  const scrollToHl = () => { const c = document.querySelector('.jcb-table .jcb-hl'); if (c) revealCell(c); };
  // "Show me" re-applies the answer's highlights (they may have been cleared or hidden in a collapsed category) and scrolls to them.
  const showHighlights = () => {
    setCollapsedCats(new Set());
    setManualHl([]);
    setHlDismissedAt(-1);
    // On a phone the assistant covers the grid, so close it to reveal the highlighted cells.
    if (window.innerWidth <= 768) setAiOpen(false);
    window.setTimeout(scrollToHl, 120);
  };
  const fmtOver = (n: number) => '−' + fmt(n);
  const scopeJobs = scope.kind === 'all' ? JOBS : scope.kind === 'pick' ? JOBS.filter(j => scope.ids.includes(j.id)) : null;
  const answerScoped = (q: string, forceAll = false): AiReply => {
    const t = q.toLowerCase();
    const allJobs = forceAll || scope.kind === 'all';
    const jobsInScope = forceAll ? JOBS : scopeJobs;
    if (jobsInScope) {
      const scopeJobs = jobsInScope;
      const label = allJobs ? `Based on all ${JOBS.length} open jobs` : `Based on ${scopeJobs.length} selected job${scopeJobs.length === 1 ? '' : 's'}`;
      const actions = [{ label: `Ask about ${currentJob.name} only`, run: () => { setScope({ kind: 'job' }); chat.addDivider(`Asking about ${currentJob.name}`); } }];
      if (/invoice|bill/.test(t)) {
        const list = [...scopeJobs].sort((a, b) => JOB_STATS[b.id].remainingToInvoice - JOB_STATS[a.id].remainingToInvoice);
        const total = list.reduce((a, j) => a + JOB_STATS[j.id].remainingToInvoice, 0);
        return { text: `${fmt(total)} is left to invoice across ${list.length} job${list.length === 1 ? '' : 's'}.`, hint: 'Select a job to open it.', scope: label, actions, calc: [sumRows(list.map(j => ({ label: j.name, n: JOB_STATS[j.id].remainingToInvoice })), 'Left to invoice', fmt)], jobs: list.map(j => ({ id: j.id, name: j.name, value: fmt(JOB_STATS[j.id].remainingToInvoice) })) };
      }
      if (/over|budget|profit|why|margin|cost|variance|job/.test(t)) {
        const list = scopeJobs.filter(j => JOB_STATS[j.id].overBy > 0).sort((a, b) => JOB_STATS[b.id].overBy - JOB_STATS[a.id].overBy);
        if (!list.length) return { text: `None of the ${scopeJobs.length} ${allJobs ? 'open ' : ''}jobs are over budget right now.`, scope: label, actions };
        const total = list.reduce((a, j) => a + JOB_STATS[j.id].overBy, 0);
        return { text: `${list.length} of ${scopeJobs.length} ${allJobs ? 'open ' : ''}jobs are over budget, ${fmt(total)} in all.`, hint: 'Select a job to open it.', scope: label, actions, calc: [sumRows(list.map(j => ({ label: j.name, n: JOB_STATS[j.id].overBy })), 'Total over budget', fmt)], jobs: list.map(j => ({ id: j.id, name: j.name, value: fmtOver(JOB_STATS[j.id].overBy), bad: true })) };
      }
      return { text: 'Across several jobs I can compare budget variance and what is left to invoice. Try one of the suggestions.', scope: label, actions };
    }
    if (/\b(jobs|every job|all jobs|across)\b/.test(t)) {
      setScope({ kind: 'all' }); chat.addDivider(`Asking across all ${JOBS.length} open jobs`);
      return answerScoped(q, true);
    }
    const r = answer(q);
    const o = typeof r === 'string' ? { text: r } : r;
    // The sources under the answer replace automatic grid highlights: selecting one highlights its cell.
    const recs = jobId === 'sample' ? allRecords(ROWS) : [];
    const cite = (rows: { label: string; value: string }[]) => rows.map(r => { const rec = recs.find(x => x.label === r.label); if (rec) return { ...r, source: rec }; const code = /^(\d{4})\b/.exec(r.label)?.[1]; const row = code ? ROWS.find(x => x.code === code) : undefined; return row ? { ...r, source: { kind: 'cost_code' as const, id: row.code, code: row.code, label: r.label } } : r; });
    const prose = [o.text, o.why, ...(o.suggest ?? [])].join('\n');
    const cites: Source[] = ROWS.filter(r => prose.includes(`${r.code} ${r.name}`)).map(r => ({ kind: 'cost_code' as const, id: r.code, code: r.code, label: `${r.code} ${r.name}` }));
    cites.push(...recordsMentioned(prose, ROWS, jobId === 'sample'));
    // "Highlight the over budget codes": the answer says so and the grid lights up when it lands.
    const asksHl = /\b(highlight|point out|call out|mark up|flag)\b/i.test(q);
    const hlCodes = new Set<string>([...cites, ...(o.sections ?? []).flatMap(sec => cite(sec.rows).map(r => (r as { source?: Source }).source).filter((x): x is Source => !!x))].filter(c => c.kind === 'cost_code' && c.code).map(c => c.code as string));
    if (asksHl) hlAskedCodes.current = hlCodes.size ? Array.from(hlCodes) : null;
    const text = asksHl && hlCodes.size ? `${o.text} I highlighted ${hlCodes.size === 1 ? 'it' : 'them'} in the grid.` : o.text;
    return { ...o, text, cites, highlights: autoHl === 'cells' ? o.highlights : undefined, scope: `Based on ${currentJob.name}`, sections: o.sections?.map(sec => ({ ...sec, rows: cite(sec.rows) })) };
  };

  // Switching jobs (picker or an answer row) keeps the thread, marks the change, and drops stale highlights.
  const switchJob = (id: string, announce: boolean) => {
    const next = JOBS.find(j => j.id === id);
    if (!next || (id === jobId && !pageAll)) return;
    setJobId(id);
    setScope({ kind: 'job' });
    setPageAll(false);
    setAiFilter({ over: false, category: null });
    setViewResult(null); setManualHl([]); setCellPop(null); setSearch(''); setDetailRow(null);
    if (announce && chat.messages.length > 0) { chat.addDivider(`Now asking about ${next.name}`); }
    setHlDismissedAt(chat.messages.length + 1);
  };

  // Chat history. Starting a new chat archives the current one; opening an old chat restores its job and scope.
  const [threads, setThreads] = useState<Thread[]>(() => {
    const bigmac = JOBS.find(j => j.id === 'bigmac')!;
    const st = statsForJob(bigmac);
    const over = JOBS.filter(j => statsForJob(j).overBy > 0).sort((a, b) => statsForJob(b).overBy - statsForJob(a).overBy);
    return [
      { id: 'seed-1', title: 'Why is 3100 Framing over budget?', scope: JOBS[0].name, jobId: 'sample', when: 'Yesterday', messages: [
        { role: 'user', text: 'Why is 3100 Framing over budget?' },
        { role: 'ai', scope: `Based on ${JOBS[0].name}`, text: '3100 Framing is $3,200 over budget.', sections: [
          { rows: [{ label: 'Revised budget', value: '$25,000' }, { label: 'Projected cost', value: '$28,200' }, { label: 'Over budget by', value: '$3,200', bad: true, strong: true }] },
          { title: 'Why', rows: [{ label: 'Spent so far is already over budget', value: '$26,500', bad: true }, { label: 'Marked as builder variance', value: '$1,200', bad: true }] },
        ] },
      ] },
      { id: 'seed-2', title: 'Which jobs are over budget?', scope: `All ${JOBS.length} open jobs`, jobId: '*', when: 'Yesterday', messages: [
        { role: 'user', text: 'Which jobs are over budget?' },
        { role: 'ai', scope: `Based on all ${JOBS.length} open jobs`, text: `${over.length} of ${JOBS.length} open jobs are over budget.`, hint: 'Select a job to open it.', jobs: over.map(j => ({ id: j.id, name: j.name, value: fmtOver(statsForJob(j).overBy), bad: true })) },
      ] },
      { id: 'seed-3', title: 'How much is left to invoice?', scope: bigmac.name, jobId: 'bigmac', when: daysAgo(4), messages: [
        { role: 'user', text: 'How much is left to invoice?' },
        { role: 'ai', scope: `Based on ${bigmac.name}`, text: `You have invoiced ${fmt(st.invoiced)} of ${fmt(st.revisedPrice)}. ${fmt(st.remainingToInvoice)} is left to invoice.` },
      ] },
    ];
  });
  const archiveCurrent = () => {
    if (!chat.messages.some(m => m.role === 'user')) return;
    const title = chat.messages.find(m => m.role === 'user')!.text;
    const multi = scope.kind !== 'job';
    setThreads(t => [{ id: `t-${Date.now()}`, title, scope: multi ? (scope.kind === 'all' ? `All ${JOBS.length} open jobs` : `${scope.ids.length} jobs`) : currentJob.name, jobId: multi ? '*' : jobId, when: 'Today', messages: chat.messages }, ...t]);
  };
  const newChat = () => {
    archiveCurrent();
    chat.reset();
    setScope({ kind: 'job' });
    setManualHl([]);
    setHlDismissedAt(-1);
  };
  const restoreChat = (id: string) => {
    const t = threads.find(x => x.id === id);
    if (!t) return;
    archiveCurrent();
    setThreads(ts => ts.filter(x => x.id !== id));
    if (t.jobId !== '*' && t.jobId !== jobId) switchJob(t.jobId, false);
    setScope(t.jobId === '*' ? { kind: 'all' } : { kind: 'job' });
    chat.load(t.messages);
    setManualHl([]);
    setHlDismissedAt(t.messages.length);
  };
  // A source can point at a cost code the current filters hide. The agent says so in the thread and offers to update the view, instead of changing it silently.
  const skipGuard = useRef(false);
  const guardView = (codes: string[], go: () => void): boolean => {
    if (skipGuard.current) { skipGuard.current = false; return false; }
    const hidden = codes.filter(c => !rows.some(r => r.code === c));
    if (!hidden.length) return false;
    const names = hidden.map(c => { const r = ROWS.find(x => x.code === c); return r ? `${r.code} ${r.name}` : c; });
    const why = search.trim() ? `your search for "${search.trim()}"` : aiFilter.over ? 'the Over budget filter' : aiFilter.category ? `the ${aiFilter.category} filter` : 'your filters';
    const lead = hidden.length === 1 ? `${names[0]} isn't in your current view.` : `${hidden.length} of those cost codes aren't in your current view.`;
    chat.note(`${lead} ${why[0].toUpperCase() + why.slice(1)} is hiding ${hidden.length === 1 ? 'it' : 'them'}. I can update the view so you can see ${hidden.length === 1 ? 'it' : 'them'}.`, [{ label: 'Update view', run: () => { setSearch(''); setAiFilter({ over: false, category: null }); window.setTimeout(() => { skipGuard.current = true; go(); }, 60); } }]);
    return true;
  };
  const chatUi: ChatUi = {
    leading: <ScopeChip jobs={JOBS} currentName={currentJob.name} scope={scope} currentId={jobId} onChange={aiVariant === 'cell' ? undefined : setScope} />,
    selectJob: (id) => switchJob(id, true),
    hlDismissedAt,
    sourceCard: (src) => cardFor(src, ROWS),
    highlightCodes: (codes) => {
      if (guardView(codes, () => chatUi.highlightCodes?.(codes))) return;
      setView('all');
      setCollapsedCats(prev => { const n = new Set(prev); ROWS.filter(r => codes.includes(r.code)).forEach(r => n.delete(r.category)); return n; });
      setTagHl(null); setManualHl([]); setRowHl(codes);
      if (window.innerWidth <= 768) setAiOpen(false);
      requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector(`.jcb-table tr[data-code="${codes[0]}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })));
    },
    previewSource: (src) => {
      if (!src?.code) { setRowHl([]); setTagHl(null); return; }
      const row = ROWS.find(r => r.code === src.code);
      if (guardView([src.code], () => chatUi.previewSource?.(src))) return;
      setView('all');
      if (row) setCollapsedCats(prev => { const n = new Set(prev); n.delete(row.category); return n; });
      setTagHl(null); setManualHl([]); setRowHl([src.code]);
      // The row opens with the card, so the related records the card links to are already on screen.
      setExpanded(prev => new Set(prev).add(src.code!));
      // On a phone the agent covers the grid, so close it to surface the highlighted row.
      if (window.innerWidth <= 768) setAiOpen(false);
      // Wait for the category to expand, then glide the row to the middle of the grid. No horizontal jump for a row.
      requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector(`.jcb-table tr[data-code="${src.code}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })));
    },
    openSource: (src, asEntity) => {
      // Opening a record closes any source card that is still open, so a card never sits on top of the record.
      if (asEntity) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      if (!asEntity && src.code && src.kind !== 'job_total' && guardView([src.code], () => chatUi.openSource?.(src, asEntity))) return;
      setView('all'); setTagHl(null);
      if (asEntity) { setSearch(''); setAiFilter({ over: false, category: null }); }
      const row = ROWS.find(r => r.code === src.code);
      if (row) {
        setCollapsedCats(prev => { const n = new Set(prev); n.delete(row.category); return n; });
        if (src.kind !== 'job_total') setExpanded(prev => new Set(prev).add(row.code));
      }
      // A record (bill, PO, change order) highlights its own line in the expanded row. A cost code highlights its cells.
      if (src.kind === 'cost_code' || src.kind === 'job_total') { setTagHl(null); setRowHl([]); setManualHl(cellsFor(src) as Highlight[]); if (window.innerWidth <= 768) setAiOpen(false); window.setTimeout(scrollToHl, 120); }
      else { setEntity(asEntity ? src : null); setManualHl([]); setRowHl([]); setTagHl(`${src.kind}:${src.id}`); window.setTimeout(() => { const c = document.querySelector('.jcb-table .jcb-tag-hl'); if (c) revealCell(c); }, 150); }
    },
    history: { threads, currentJobId: jobId, newChat, restore: restoreChat, remove: (id) => setThreads(ts => ts.filter(x => x.id !== id)) },
  };
  const chat = useBudgetChat(answerScoped, showHighlights, chatUi);
  // Switching entry point from the Review panel starts that variant clean.
  const prevVariant = useRef(aiVariant);
  useEffect(() => {
    if (prevVariant.current === aiVariant) return;
    prevVariant.current = aiVariant;
    setAiOpen(false); chat.reset(); setAiFilter({ over: false, category: null }); setViewResult(null); setManualHl([]); setCellPop(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiVariant]);
  const lastAi = [...chat.messages].reverse().find(m => m.role === 'ai');
  // The grid highlights when the builder asked for it ("highlight the over budget codes"), or when Auto highlight is on.
  useEffect(() => {
    const last = chat.messages[chat.messages.length - 1];
    if (!last || last.role !== 'ai') return;
    if (hlAskedCodes.current) { const codes = hlAskedCodes.current; hlAskedCodes.current = null; chatUi.highlightCodes?.(codes); return; }
    if (autoHl !== 'rows') return;
    const fromRows = (last.sections ?? []).flatMap(sec => sec.rows).map(r => r.source).filter((x): x is Source => !!x && x.kind === 'cost_code' && !!x.code);
    const codes = Array.from(new Set([...(last.cites ?? []).filter(c => c.kind === 'cost_code' && c.code), ...fromRows].map(c => c.code as string)));
    if (codes.length) chatUi.highlightCodes?.(codes); else setRowHl([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.messages.length]);
  const highlights: Highlight[] = manualHl.length ? manualHl : hlDismissedAt === chat.messages.length ? [] : (lastAi?.hl ?? []);
  const tableRef = useRef<HTMLTableElement>(null);
  const COL_INDEX: Record<string, number> = { orig: 2, rev: 3, com: 4, act: 5, bv: 6, proj: 7, ctt: 8, rvp: 9, ocp: 10, rcp: 11, ai: 12, rti: 13 };
  useEffect(() => {
    const t = tableRef.current;
    if (!t) return;
    t.querySelectorAll('.jcb-hl').forEach(el => el.classList.remove('jcb-hl'));
    let first: Element | null = null;
    for (const h of highlights) {
      const tr = t.querySelector(`tr[data-code="${CSS.escape(h.code)}"]`);
      const td = tr?.children[COL_INDEX[h.col] - 1];
      if (td) { td.classList.add('jcb-hl'); first = first ?? td; }
    }
    if (first) revealCell(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.messages.length, hlDismissedAt, manualHl, view, collapsedCats, search, aiFilter]);
  const CATS = [...new Set(ROWS.map(r => r.category))];
  const runView = (q: string) => {
    const t = q.toLowerCase();
    const isQuestion = /^(why|what|how|which|who|when|is|are|do|does)\b/.test(t);
    const over = /\b(over|above|overrun|overruns|trouble|problem)/.test(t);
    const category = CATS.find(c => t.includes(c.toLowerCase())) ?? null;
    const nextView: ViewId | null = /invoic|bill/.test(t) ? 'invoicing' : /profit|margin/.test(t) ? 'profit' : /client|price/.test(t) ? 'client' : null;
    const reset = /\b(reset|clear|everything|show all|all codes)\b/.test(t);
    const isViewCommand = !isQuestion && (reset || over || category || nextView);
    // A question needs room to answer: the bar hands off to the side panel chat.
    if (!isViewCommand) {
      setViewResult(null);
      setAiOpen(true);
      chat.send(q);
      return;
    }
    setViewBusy(true);
    setViewResult(null);
    window.setTimeout(() => {
      if (isViewCommand) {
        const f = reset ? { over: false, category: null } : { over, category };
        setAiFilter(f);
        setManualHl([]);
        if (reset) setView('all'); else if (nextView) setView(nextView);
        const n = ROWS.filter(r => (!f.over || r.projectedCosts > r.revisedBudgetCosts) && (!f.category || r.category === f.category)).length;
        const bits = [f.over ? 'over budget' : '', f.category ? `in ${f.category}` : ''].filter(Boolean).join(' ');
        const viewLabel = nextView ? VIEWS.find(v => v.id === nextView)!.label : '';
        setViewResult({ q, text: reset ? 'Showing all cost codes again.' : `Showing ${n} of ${ROWS.length} cost codes${bits ? ' ' + bits : ''}${viewLabel ? `, switched to the ${viewLabel} view` : ''}.`, hl: 0 });
      }
      setViewBusy(false);
    }, 700);
  };
  const dock = entityLayout !== 'modal' && !!entity;
  const floatAgent = dock && entityLayout === 'floating' && usesPanel && aiOpen;
  const panelOpen = usesPanel && aiOpen && !floatAgent;
  // Closing the agent also clears what it highlighted in the grid.
  const closeAgent = () => { setAiOpen(false); setManualHl([]); setRowHl([]); setTagHl(null); setCellPop(null); setHlDismissedAt(chat.messages.length); };
  const railBefore = useRef(true);
  const prevPanel = useRef(false);
  useEffect(() => {
    if (panelOpen && !prevPanel.current) { railBefore.current = railOpen; setRailOpen(false); }
    if (!panelOpen && prevPanel.current) setRailOpen(railBefore.current);
    prevPanel.current = panelOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelOpen]);
  const askAi = (q: string) => {
    if (aiVariant === 'view') { runView(q); return; }
    setAiOpen(true);
    chat.send(q, true);
  };
  const showInsight = (i: Insight) => { setView('all'); setManualHl(i.hl); };
  const openCellPop = (spec: Explain) => (e: ReactMouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - 372));
    const flip = rect.bottom + 330 > window.innerHeight;
    setCellPop({ spec, pos: flip ? { left, bottom: window.innerHeight - rect.top + 6 } : { left, top: rect.bottom + 6 } });
  };
  const insights = useMemo(() => buildInsights(ROWS), [ROWS]);
  const [insI, setInsI] = useState(0);
  const viewChips = [
    ...(aiFilter.over ? [{ label: 'Over budget', onRemove: () => setAiFilter(f => ({ ...f, over: false })) }] : []),
    ...(aiFilter.category ? [{ label: aiFilter.category, onRemove: () => setAiFilter(f => ({ ...f, category: null })) }] : []),
  ];

  // Over-budget cells get a red highlight and an AI icon that asks why.
  const rvpCell = (value: number, _question: string, extra = '', explain?: Explain) => {
    const cls = extra.includes('jcb-nohl') ? '' : value < 0 ? 'jcb-flag' : value > 0 ? 'jcb-flag-good' : '';
    const text = value === 0 ? fmt(0) : fmtSigned(value);
    return (
      <td className={`jcb-num ${cls} ${extra}`}>
        {isCell && explain && value < 0 ? (
          <button type="button" className="jcb-ai-cell" title="Why is this over budget?" aria-expanded={cellPop?.spec.title === explain.title} onClick={openCellPop(explain)}>
            <span className="jcb-ai-spark"><SparkIcon size={11} /></span>{text}
          </button>
        ) : text}
      </td>
    );
  };

  const rvpFor = (r: BudgetRow) => r.revisedBudgetCosts - r.projectedCosts;
  const cttFor = (r: BudgetRow) => r.projectedCosts - r.actualCosts;

  return (
    <div className={`jcb-shell ${panelOpen ? 'has-panel' : ''} ${dock ? 'has-dock' : ''} ${!dock && entity?.kind === 'allowance' && allowancePanel(entity, ROWS) ? 'has-allow' : ''}`} style={{ '--jcb-nav-h': `${navH}px` } as React.CSSProperties}>
    <JobRail
      jobs={JOBS}
      currentId={jobId}
      overIds={new Set(JOBS.filter(j => JOB_STATS[j.id].overBy > 0).map(j => j.id))}
      open={railOpen}
      onToggle={() => setRailOpen(o => !o)}
      onSelect={(id) => switchJob(id, true)}
      allLabel={`All ${JOBS.length} open jobs`}
      allSelected={pageAll}
      onSelectAll={() => { if (!pageAll) { setScope({ kind: 'all' }); setPageAll(true); setManualHl([]); setCellPop(null); if (chat.messages.length > 0) chat.addDivider(`Now asking about all ${JOBS.length} open jobs`); } }}
    />
    <div className="jcb-page">
      {/* Phone: the job rail is replaced by a native job dropdown */}
      <label className="jcb-jobpick">
        <span className="jcb-jobpick-label">Job</span>
        <span className="jcb-jobpick-name">{pageAll ? `All ${JOBS.length} open jobs` : currentJob.name}</span>
        <select value={pageAll ? '__all' : jobId} onChange={(e) => { if (e.target.value === '__all') { setScope({ kind: 'all' }); setPageAll(true); setManualHl([]); setCellPop(null); } else switchJob(e.target.value, true); }} aria-label="Job">
          <option value="__all">All {JOBS.length} open jobs</option>
          {JOBS.map(j => <option key={j.id} value={j.id}>{j.name}{JOB_STATS[j.id].overBy > 0 ? ' · over budget' : ''}</option>)}
        </select>
        <BdsIcon name="chevron-down" size={14} />
      </label>
      {/* ─── Page header ─── */}
      <div className="jcb-header">
        <div className="jcb-header-left">
          <div>
            {onBack && (
              <button type="button" className="jcb-back" onClick={onBack}>
                <BdsIcon name="chevron-left" size={14} /> Back
              </button>
            )}
            <div className="jcb-job-name">{pageAll ? `All ${JOBS.length} open jobs` : currentJob.name}</div>
            <BdsText as="h1" size="heavy-lg" className="jcb-title">Job Costing Budget</BdsText>
          </div>
        </div>
        <div className="jcb-header-right">
          <button type="button" className="jcb-icon-btn" aria-label="Help"><InfoIcon /></button>
          <button type="button" className="jcb-icon-btn" aria-label="Share"><ShareIcon /></button>
          <button type="button" className="jcb-icon-btn" aria-label="Home"><HomeIcon /></button>
          {insightEntry === 'button' && <InsightsButton insights={insights} onAct={(i) => askAi(i.fix?.ask ?? i.ask)} />}
          {usesPanel && (
            <button type="button" className="ba-ask-btn" onClick={() => setAiOpen(o => !o)} aria-pressed={aiOpen}>
              <SparkIcon size={16} /> Budget agent
            </button>
          )}
          <BdsButton displayType="primary" text="Add" icon={<BdsIcon name="plus" size={14} />} iconRight={<BdsIcon name="chevron-down" size={14} />} />
        </div>
      </div>

      {pageAll ? (
        <div className="jcb-empty">
          <BdsText as="div" size="heavy-lg">No job selected</BdsText>
          <BdsText as="div" size="normal-md">Pick a single job to see its budget. The assistant can compare across all jobs.</BdsText>
        </div>
      ) : (<>
      {/* ─── Summary equation: each figure opens the AI with a question about that number ─── */}
      <div className="jcb-summary">
        <div className="jcb-sum-group">
          <button type="button" className="jcb-sum-item ba-sum-tile" title="Ask AI why" onClick={() => askAi(`Why is my revised price ${job.vsEstimatedPct >= 0 ? 'higher' : 'lower'} than the estimate?`)}>
            <span className="ba-sum-spark"><SparkIcon size={11} /></span>
            <span className="jcb-sum-label">Total revised price</span>
            <span className="jcb-sum-value">{fmt(job.revised)}<InfoIcon className="jcb-sum-info" /></span>
            <span className={`jcb-sum-chip ${job.vsEstimatedPct >= 0 ? 'jcb-chip-green' : 'jcb-chip-red'}`}>
              <BdsIcon name={job.vsEstimatedPct >= 0 ? 'arrow-up' : 'arrow-down'} size={12} />
              {fmtPct(Math.abs(job.vsEstimatedPct))} {job.vsEstimatedPct >= 0 ? 'higher' : 'lower'} than estimated
            </span>
          </button>
        </div>
        <div className="jcb-sum-group jcb-sum-equation">
          <button type="button" className="jcb-sum-item ba-sum-tile" title="Ask AI what makes this up" onClick={() => askAi('What makes up my client price?')}>
            <span className="ba-sum-spark"><SparkIcon size={11} /></span>
            <span className="jcb-sum-label">Revised client price</span>
            <span className="jcb-sum-value">{fmt(job.revised)}</span>
            <span className="jcb-sum-chip jcb-chip-neutral">{fmtPct(job.margin)} profit margin</span>
          </button>
          <span className="jcb-sum-op">−</span>
          <button type="button" className="jcb-sum-item ba-sum-tile" title="Ask AI what makes this up" onClick={() => askAi('What makes up my projected cost?')}>
            <span className="ba-sum-spark"><SparkIcon size={11} /></span>
            <span className="jcb-sum-label">Projected cost</span>
            <span className="jcb-sum-value">{fmt(job.projected)}</span>
          </button>
          <span className="jcb-sum-op">−</span>
          <button type="button" className="jcb-sum-item ba-sum-tile" title="Ask AI about these" onClick={() => askAi('What are my applied credit memos?')}>
            <span className="ba-sum-spark"><SparkIcon size={11} /></span>
            <span className="jcb-sum-label">Applied credit memos</span>
            <span className="jcb-sum-value">{fmt(APPLIED_CREDIT_MEMOS)}</span>
          </button>
          <span className="jcb-sum-op">=</span>
          <button type="button" className="jcb-sum-item ba-sum-tile" title="Ask AI what is driving this" onClick={() => askAi('What is driving my projected profit?')}>
            <span className="ba-sum-spark"><SparkIcon size={11} /></span>
            <span className="jcb-sum-label">Projected profit</span>
            <span className="jcb-sum-value">{fmt(job.profit)}<InfoIcon className="jcb-sum-info" /></span>
          </button>
        </div>
        {insightEntry === 'summary' && insights[0] && (() => { const x = insights[Math.min(insI, insights.length - 1)]; return (
          <div className="jcb-sum-group jcb-sum-insight" aria-label="Insight">
            <span className="jcb-sum-label"><SparkIcon size={12} /> {x.kicker}<InsightNav n={insights.length} i={Math.min(insI, insights.length - 1)} setI={setInsI} /></span>
            <span className="jcb-sum-value">{x.figure ?? x.chip}</span>
            <span className="ob-insight-sub" title={x.body}>{x.short ?? (x.chip ?? x.title).replace(x.figure ?? '', '').trim()}</span>
            <span className="ob-insight-row ob-insight-actions">{x.fix ? <button type="button" className="ob-insight-fix" onClick={() => askAi(x.fix!.ask)}>{x.fix.label}</button> : <button type="button" className="ob-insight-fix" onClick={() => askAi(x.ask)}>Ask why</button>}</span>
          </div>
        ); })()}
        <p className="ba-tap-hint"><SparkIcon size={12} /> Tap any figure to ask AI about it.</p>
      </div>

      {/* ─── View bar ─── */}
      {(isCell || aiVariant === 'view') && insightEntry === 'strip' && <InsightLine insights={insights} onAsk={askAi} />}
      {insightEntry === 'sentence' && <InsightSentence insight={insights[0]} onAct={(i) => askAi(i.fix?.ask ?? i.ask)} />}
      <div className="jcb-viewbar">
        <label className="jcb-view-label" htmlFor="jcb-view">View</label>
        <div className="jcb-view-select">
          <select id="jcb-view" value={view} onChange={(e) => setView(e.target.value as ViewId)}>
            {VIEWS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
          <BdsIcon name="chevron-down" size={14} />
        </div>
        <button type="button" className="jcb-icon-btn" aria-label="Filter"><FilterIcon /></button>
        <button type="button" className={`jcb-icon-btn ${searchOpen ? 'is-active' : ''}`} aria-label="Search" onClick={() => setSearchOpen(o => !o)}>
          <BdsIcon name="search" size={18} />
        </button>
        {aiVariant === 'view' && !aiOpen && (
          <AiViewBar
            onSubmit={runView}
            busy={viewBusy}
            chips={viewChips}
            result={viewResult}
            onClearResult={() => { setViewResult(null); setManualHl([]); }}
            suggestions={['Show only over-budget codes', 'Over-budget mechanical codes', 'Show invoicing by code', 'Which cost codes are over budget?']}
          />
        )}
        {(searchOpen || search) && (
          <label className="jcb-control jcb-control-search">
            <input type="text" autoFocus placeholder="Search cost codes" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
        )}
        {(isCell || aiVariant === 'view') && insightEntry === 'flyout' && <InsightsFlyout insights={insights} onShow={showInsight} onAsk={askAi} />}
      </div>


      {/* ─── Spreadsheet ─── */}
      <div className="jcb-table-wrap">
        <table className="jcb-table" data-view={view} ref={tableRef}>
          <thead>
            <tr className="jcb-group-row">
              <th colSpan={1} className="jcb-group-header jcb-group-header-category">Cost categories</th>
              <th colSpan={8} className="jcb-group-header jcb-group-header-job">Job costing</th>
              <th colSpan={2} className="jcb-group-header jcb-group-header-client">Client pricing</th>
              <th colSpan={2} className="jcb-group-header jcb-group-header-invoicing">Invoicing</th>
              <th colSpan={2} className="jcb-group-header jcb-group-header-profit">Profit</th>
            </tr>
            <tr>
              {(['code','orig','rev','com','act','bv','proj','ctt','rvp','ocp','rcp','ai','rti','pp','pm'] as const).map((id) => {
                const c = COL_INFO[id];
                const cls = id === 'code' ? 'jcb-col-code' : (id === 'rev' || id === 'rvp') ? 'jcb-num jcb-emph' : 'jcb-num';
                if (id === 'code') {
                  return (
                    <th key={id} className={cls}>
                      <span className="jcb-code-head">
                        <input type="checkbox" className="jcb-check" aria-label="Select all" />
                        <BdsIcon name="chevron-down" size={14} className="jcb-blue" />
                        {c.label}
                      </span>
                    </th>
                  );
                }
                return (
                  <th key={id} className={cls}>
                    <button type="button" className={`jcb-col-title-btn ${openPopover === id ? 'is-active' : ''}`} onClick={() => togglePopover(id)} aria-expanded={openPopover === id}>
                      {c.label}
                    </button>
                    <span className="jcb-kebab" aria-hidden>⋮</span>
                    {openPopover === id && (
                      <div className="jcb-col-popover" role="dialog" onClick={(e) => e.stopPropagation()}>
                        <div className="jcb-col-popover-title">{c.label}</div>
                        <div className="jcb-col-popover-body">{c.desc}</div>
                        {c.formula && <div className="jcb-col-popover-formula">{c.formula}</div>}
                      </div>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {grouped.map(({ category, items, sub }) => {
              const collapsed = collapsedCats.has(category);
              return (
              <Fragment key={category}>
                <tr className="jcb-category-row" data-code={`cat:${category}`}>
                  <th className="jcb-col-code">
                    <button type="button" className="jcb-category-toggle" onClick={() => toggleCat(category)} aria-expanded={!collapsed}>
                      <span className="jcb-category-sticky-content">
                        <input type="checkbox" className="jcb-check" aria-label={`Select ${category}`} onClick={(e) => e.stopPropagation()} />
                        <BdsIcon name={collapsed ? 'chevron-right' : 'chevron-down'} size={14} className="jcb-blue" />
                        {category}
                        <span className="jcb-category-count">({items.length})</span>
                      </span>
                    </button>
                  </th>
                  <td className="jcb-num">{fmt(sub.originalBudgetCosts)}</td>
                  <td className="jcb-num jcb-emph">{fmt(sub.revisedBudgetCosts)}</td>
                  <td className="jcb-num">{sub.committedCosts === 0 ? '--' : fmt(sub.committedCosts)}</td>
                  <td className="jcb-num">{fmt(sub.actualCosts)}</td>
                  <td className="jcb-num">{fmt(sub.builderVariance)}</td>
                  <td className="jcb-num">{fmt(sub.projectedCosts)}</td>
                  <td className="jcb-num">{fmt(sub.costToComplete)}</td>
                  {rvpCell(sub.revisedVsProjected, `Why is ${category} over budget?`, '', explainCategory(category, ROWS))}
                  <td className="jcb-num">{fmt(sub.originalOwnerPrice)}</td>
                  <td className="jcb-num">{fmt(sub.revisedOwnerPrice)}</td>
                  <td className="jcb-num">{fmt(sub.amountInvoiced)}</td>
                  <td className="jcb-num">{fmt(sub.remainingToInvoice)}</td>
                  <td className="jcb-num">{fmt(sub.projectedProfit)}</td>
                  <td className="jcb-num">{sub.revisedOwnerPrice ? fmtPct(sub.projectedMargin) : '--'}</td>
                </tr>
                {!collapsed && items.map(r => {
                  const rvp = rvpFor(r);
                  const ctt = cttFor(r);
                  return (
                    <Fragment key={r.code}>
                    <tr data-code={r.code} className={rowHl.includes(r.code) ? 'jcb-row-hl' : undefined}>
                      <td className="jcb-col-code">
                        <div className="jcb-col-code-inner jcb-col-code-nested">
                          <input type="checkbox" className="jcb-check" aria-label={`Select ${r.code}`} />
                          <button type="button" className="jcb-row-toggle" aria-expanded={expanded.has(r.code)} aria-label={`${expanded.has(r.code) ? 'Collapse' : 'Expand'} ${r.code}`} onClick={() => toggleExpanded(r.code)}>
                            <BdsIcon name={expanded.has(r.code) ? 'chevron-down' : 'chevron-right'} size={14} className="jcb-blue" />
                          </button>
                          <span className="jcb-code-line"><span className="jcb-code-num">{r.code}</span> - <span className="jcb-code-name">{r.name}</span></span>
                        </div>
                      </td>
                      <td className="jcb-num">{fmt(r.originalBudgetCosts)}</td>
                      <td className="jcb-num jcb-emph">{fmt(r.revisedBudgetCosts)}</td>
                      <td className="jcb-num jcb-muted">{r.committedCosts === 0 ? '--' : fmt(r.committedCosts)}</td>
                      <td className="jcb-num">{fmt(r.actualCosts)}</td>
                      <td className="jcb-num">{r.builderVariance === 0 ? <span className="jcb-muted">--</span> : fmt(r.builderVariance)}</td>
                      <td className="jcb-num"><button type="button" className="jcb-cell-link" onClick={() => setDetailRow(r)}>{fmt(r.projectedCosts)}</button></td>
                      <td className="jcb-num">{fmt(ctt)}</td>
                      {rvpCell(rvp, `Why is ${r.code} ${r.name} over budget?`, '', explainRow(r))}
                      <td className="jcb-num">{fmt(r.originalOwnerPrice)}</td>
                      <td className="jcb-num">{fmt(r.revisedOwnerPrice)}</td>
                      <td className="jcb-num">{fmt(r.amountInvoiced)}</td>
                      <td className="jcb-num">{fmt(r.revisedOwnerPrice - r.amountInvoiced)}</td>
                      <td className="jcb-num">{fmt(r.revisedOwnerPrice - r.projectedCosts)}</td>
                      <td className="jcb-num">{r.revisedOwnerPrice ? fmtPct(((r.revisedOwnerPrice - r.projectedCosts) / r.revisedOwnerPrice) * 100) : '--'}</td>
                    </tr>
                    {expanded.has(r.code) && breakdownFor(r, jobId === 'sample', ROWS).map((slot, i) => (
                      <tr key={i} className="jcb-tag-row" data-parent={r.code}>
                        <td className="jcb-col-code" />
                        {(['orig','rev','com','act','bv','gap','inv','end'] as (BreakdownCol | 'gap' | 'end')[]).map(k => k === 'gap' ? <td key={k} colSpan={5} /> : k === 'end' ? <td key={k} colSpan={3} /> : <td key={k} className={'jcb-tag-cell' + (slot[k]?.source && tagHl === `${slot[k]!.source!.kind}:${slot[k]!.source!.id}` ? ' jcb-tag-hl' : '')}>{slot[k] && <TagChip tag={slot[k]!} card={(slot[k]!.source && { ...cardFor(slot[k]!.source!, ROWS)!, hint: undefined }) || { title: slot[k]!.title, amount: money2(slot[k]!.amount), sub: `${KIND_LABEL[slot[k]!.kind]} on ${r.code} ${r.name}` }} onSelect={() => { const sc = slot[k]!.source; if (sc) chatUi.openSource?.(sc, true); else setTagHl(null); }} />}</td>)}
                      </tr>
                    ))}
                    </Fragment>
                  );
                })}
              </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th className="jcb-col-code">Totals</th>
              <td className="jcb-num">{fmt(totals.originalBudgetCosts)}</td>
              <td className="jcb-num jcb-emph">{fmt(totals.revisedBudgetCosts)}</td>
              <td className="jcb-num">{totals.committedCosts === 0 ? '--' : fmt(totals.committedCosts)}</td>
              <td className="jcb-num">{fmt(totals.actualCosts)}</td>
              <td className="jcb-num">{fmt(totals.builderVariance)}</td>
              <td className="jcb-num">{fmt(totals.projectedCosts)}</td>
              <td className="jcb-num">{fmt(totals.costToComplete)}</td>
              {rvpCell(totals.revisedVsProjected, 'Which cost codes are over budget?', 'jcb-nohl')}
              <td className="jcb-num">{fmt(totals.originalOwnerPrice)}</td>
              <td className="jcb-num">{fmt(totals.revisedOwnerPrice)}</td>
              <td className="jcb-num">{fmt(totals.amountInvoiced)}</td>
              <td className="jcb-num">{fmt(totals.remainingToInvoice)}</td>
              <td className="jcb-num">{fmt(profit)}</td>
              <td className="jcb-num">{totals.revisedOwnerPrice ? fmtPct(margin) : '--'}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      </>)}

    </div>
    {entity && <div className={dock ? 'jcb-ent-dock' : 'jcb-ent-pass'} style={dock ? { right: panelOpen ? 'var(--ba-w, 380px)' : 0 } : undefined}>
    {entity && entity.kind === 'bill' && billSeed(entity, ROWS) && <BillsPage key={entity.id} hideViewer jobName={currentJob.name} record={{ ...billSeed(entity, ROWS)!, job: currentJob.name }} onClose={() => setEntity(null)} />}
    {entity && entity.kind === 'change_order' && coSeed(entity, ROWS) && <div className="jcb-copage" style={{ position: 'fixed', inset: '48px 0 0', zIndex: 90, overflowY: 'auto', background: '#f1f5f9' }}><ChangeOrderPage jobName={currentJob.name} seed={coSeed(entity, ROWS)!} onBack={() => setEntity(null)} /></div>}
    {entity && entity.kind === 'invoice' && invoiceSeed(entity, ROWS) && <InvoiceRecordModal key={entity.id} seed={invoiceSeed(entity, ROWS)!} jobName={currentJob.name} onClose={() => setEntity(null)} />}
    {entity && entity.kind === 'purchase_order' && poPage(entity, ROWS) && (() => { const v = poPage(entity, ROWS)!; return (
      <div className="jcb-selm jcb-pom" role="dialog" aria-modal="true" aria-label="Purchase order">
        <button type="button" className="jcb-selm-x" aria-label="Close" onClick={() => setEntity(null)}>×</button>
        <div className="jcb-selm-head"><div><div className="jcb-invm-job">{currentJob.name}</div><h1>Purchase order</h1></div></div>
        <div className="jcb-pom-grid">
          <div>
            <section className="jcb-pom-sec"><h3>General information</h3>
              <div className="jcb-pom-fields">
                <label>Purchase order #<input className="fi" readOnly value={v.number} /></label>
                <label>Title<input className="fi" readOnly value={v.title} /></label>
                <label>Assigned to<input className="fi" readOnly value={v.vendor} /></label>
                <label>Completion date<input className="fi" readOnly value={v.date} /></label>
              </div>
              <h3>Scope of work</h3><div className="jcb-pom-box" />
              <h3>Plans and specs</h3><p className="jcb-allow-help">Save to add plans and specs</p>
              <h3>Attachments</h3><button type="button" className="btn btn-s">Add</button> <button type="button" className="btn btn-s">Create new doc</button>
              <h3>Variance</h3><label className="jcb-pom-check"><input type="checkbox" readOnly /> Mark as a variance PO</label>
            </section>
            <section className="jcb-pom-sec"><h3>Cost</h3>
              <table className="jcb-selm-table"><thead><tr><th>Items</th><th>Cost code</th><th>Unit cost</th><th>Quantity</th><th>Unit</th><th>Builder cost</th></tr></thead>
                <tbody><tr><td><strong>{v.title}</strong></td><td>{v.costCode}</td><td>{money2(v.amount)}</td><td>1</td><td>--</td><td><strong>{money2(v.amount)}</strong></td></tr></tbody>
                <tfoot><tr><td colSpan={5}>Totals</td><td>{money2(v.amount)}</td></tr></tfoot></table>
            </section>
            <section className="jcb-pom-sec"><h3>Bills and lien waivers</h3>
              {v.bills.length === 0 ? <p className="jcb-allow-help">No bills found</p>
                : <table className="jcb-selm-table"><thead><tr><th>Bill</th><th>Status</th><th>Amount</th></tr></thead><tbody>{v.bills.map(b => <tr key={b.number}><td><button type="button" className="ba-src-link" onClick={() => chatUi.openSource?.(b.source, true)}>{b.number} - {v.title}</button></td><td>{b.status}</td><td>{money2(b.amount)}</td></tr>)}</tbody></table>}
            </section>
          </div>
          <aside className="jcb-pom-side"><h3>Internal only</h3><div className="jcb-allow-label">Internal notes</div><div className="jcb-pom-box" /></aside>
        </div>
        <div className="jcb-invm-foot"><button type="button" className="btn btn-s" onClick={() => setEntity(null)}>Save</button><button type="button" className="btn btn-p" onClick={() => setEntity(null)}>Send</button></div>
      </div>); })()}
    {entity && entity.kind === 'allowance' && allowancePanel(entity, ROWS) && (() => { const a = allowancePanel(entity, ROWS)!; return (
      <aside className="jcb-allow" aria-label={a.name} style={dock ? undefined : { right: panelOpen ? 'var(--ba-w, 380px)' : 0 }}>
        <button type="button" className="jcb-allow-x" aria-label="Close" onClick={() => setEntity(null)}>×</button>
        <h2>{a.name}</h2>
        <span className={'jcb-allow-status' + (a.status === 'Complete' ? ' is-done' : '')}>{a.status}</span>
        <div className="jcb-allow-amt">{money2(a.amount)}</div>
        <h3>Details</h3>
        <div className="jcb-allow-label">Description</div><div className="jcb-allow-val">--</div>
        <div className="jcb-allow-label">Internal notes</div><div className="jcb-allow-val">--</div>
        <h3>Client choice</h3>
        <p className="jcb-allow-help">Selections on this cost code draw against the allowance.</p>
        <h3>Price</h3>
        <div className="jcb-allow-card"><span>{a.costCode}</span><strong>{money2(a.amount)}</strong></div>
        <h3>Options ({a.options.length})</h3>
        {a.options.map(o => (
          <button key={o.id} type="button" className="jcb-allow-card jcb-allow-opt" onClick={() => chatUi.openSource?.(o.source, true)}>
            <span><span className="jcb-allow-optname">{o.title}</span><span className={'jcb-allow-status' + (o.approved ? ' is-done' : '')}>{o.approved ? 'Approved' : 'Pending'}</span><span className="jcb-allow-optamt">{money2(o.amount)}</span></span>
            <span aria-hidden>›</span>
          </button>
        ))}
      </aside>); })()}
    {entity && entity.kind === 'selection' && selectionPage(entity, ROWS) && (() => { const v = selectionPage(entity, ROWS)!; const over = v.allowance !== undefined ? v.amount - v.allowance : 0; const pct = v.allowance ? Math.min(100, (v.amount / v.allowance) * 100) : 0; return (
      <div className="jcb-selm" role="dialog" aria-modal="true" aria-label={`Selection ${v.number}`}>
        <button type="button" className="jcb-selm-x" aria-label="Close" onClick={() => setEntity(null)}>×</button>
        <div className="jcb-selm-head"><h1>Selection {v.number} - {v.title}</h1><span className={'jcb-allow-status' + (v.approved ? ' is-done' : '')}>{v.approved ? 'Approved' : 'Pending'}</span></div>
        <div className="jcb-selm-body">
          <div className="jcb-selm-cols">
            <section>
              <h3>Details</h3>
              <div className="jcb-allow-label">Due date</div><div className="jcb-allow-val">--</div>
              <div className="jcb-allow-label">Description</div><div className="jcb-allow-val">{v.description}</div>
              {v.group && <><div className="jcb-allow-label">Group</div><button type="button" className="jcb-selm-chip" onClick={() => v.allowanceSource && chatUi.openSource?.(v.allowanceSource, true)}>{v.group}</button></>}
              {v.allowance !== undefined && <>
                <div className="jcb-selm-allow"><span>Allowance</span><strong>{money2(v.allowance)}</strong></div>
                <div className="jcb-selm-bar"><div style={{ width: `${pct}%`, background: over > 0 ? '#dc2626' : '#0065db' }} /></div>
                <div className="jcb-selm-barnote"><span>{money2(v.amount)} approved</span><span>{over === 0 ? 'On allowance' : `${money2(Math.abs(over))} ${over > 0 ? 'over' : 'under'}`}</span></div>
              </>}
              <div className="jcb-selm-two"><div><div className="jcb-allow-label">Category</div><div className="jcb-allow-val">None</div></div><div><div className="jcb-allow-label">Location</div><div className="jcb-allow-val">None</div></div></div>
            </section>
            <section><h3>Images and attachments</h3><button type="button" className="btn btn-s">Add</button> <button type="button" className="btn btn-s">Create new doc</button></section>
          </div>
          <h3>Price details</h3>
          <table className="jcb-selm-table"><thead><tr><th>Items</th><th>Description</th><th>Quantity</th><th>Unit</th><th>Unit cost</th><th>Cost type</th><th>Builder cost</th><th>Markup</th></tr></thead>
            <tbody><tr><td><strong>{v.title.toLowerCase()}</strong><div>{v.costCode}</div></td><td>--</td><td>1.0000</td><td>--</td><td>{money2(v.amount)}</td><td>None</td><td><strong>{money2(v.amount)}</strong></td><td>0.00%</td></tr></tbody>
            <tfoot><tr><td colSpan={6}>Totals</td><td>{money2(v.amount)}</td><td>$0.00</td></tr></tfoot></table>
          <div className="jcb-selm-total">Total price: {money2(v.amount)}</div>
        </div>
      </div>); })()}
    {entity && !(entity.kind === 'bill' && billSeed(entity, ROWS)) && !(entity.kind === 'change_order' && coSeed(entity, ROWS)) && !(entity.kind === 'allowance' && allowancePanel(entity, ROWS)) && !(entity.kind === 'selection' && selectionPage(entity, ROWS)) && !(entity.kind === 'invoice' && invoiceSeed(entity, ROWS)) && !(entity.kind === 'purchase_order' && poPage(entity, ROWS)) && (() => { const c = cardFor(entity, ROWS, true); return c ? (
        <div className="jcb-entity-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setEntity(null); }}>
          <div className="jcb-entity" role="dialog" aria-modal="true" aria-label={c.title}>
            <div className="jcb-entity-head"><div><div className="jcb-entity-kind">{ENTITY_NAME[entity.kind]}</div>{ENTITY_PAGE[entity.kind]
              ? <a className="jcb-entity-title jcb-entity-link" href={`${window.location.pathname}${window.location.search}#${ENTITY_PAGE[entity.kind]}`} target="_blank" rel="noreferrer" title={`Open ${ENTITY_NAME[entity.kind].toLowerCase()}`}>{c.title}</a>
              : <div className="jcb-entity-title">{c.title}</div>}</div><button type="button" className="ba-src-x" aria-label="Close" onClick={() => setEntity(null)}>×</button></div>
            {c.amount && <div className="ba-src-amt">{c.amount}</div>}
            {c.lines?.map(l => <div key={l.label} className="ba-src-line"><span>{l.label}{l.value ? ': ' : ''}</span>{l.value}</div>)}
            {c.sub && <div className="ba-src-sub">{c.sub}</div>}
            {c.note && <div className="ba-src-note">{c.note}</div>}
            {c.sections?.map((sec, n) => (
              <div key={n} className="ba-src-sec">
                {sec.title && <div className="ba-src-sectitle">{sec.title}</div>}
                {sec.rows.map(r => <div key={r.label} className={'ba-src-row' + (r.strong ? ' is-strong' : '')}><span>{r.source ? <button type="button" className="ba-src-link" onClick={() => chatUi.openSource?.(r.source!, true)}>{r.label}</button> : r.label}{r.sub && <span className="ba-src-rowsub">{r.sub}</span>}</span><span>{r.value}</span></div>)}
                {sec.after?.map(r => <div key={r.label} className={'ba-src-row' + (r.strong ? ' is-strong' : '')}><span>{r.label}</span><span>{r.value}</span></div>)}
              </div>
            ))}
            
          </div>
        </div>) : null; })()}
    </div>}
    {detailRow && (
      <CostDetailPanel
        row={detailRow}
        onClose={() => setDetailRow(null)}
        onAsk={(q) => { setDetailRow(null); askAi(q); }}
      />
    )}
    {usesPanel && aiOpen && <ChatSurface chat={chat} mode={floatAgent ? 'floating' : 'panel'} onClose={closeAgent} />}
    {cellPop && (
      <CellPopover
        key={cellPop.spec.title}
        spec={cellPop.spec}
        pos={cellPop.pos}
        onClose={closeCellPop}
        onShow={() => { setManualHl(cellPop.spec.hl); setCellPop(null); }}
        onAsk={() => { const q = cellPop.spec.ask; setCellPop(null); askAi(q); }}
      />
    )}
    {aiVariant === 'bar' && !aiOpen && <FloatingBar chat={chat} setOpen={setAiOpen} />}
    {aiVariant === 'floating' && (aiOpen
      ? <ChatSurface chat={chat} mode="floating" onClose={closeAgent} />
      : <FloatingLauncher onClick={() => setAiOpen(true)} />)}
    </div>
  );
}
