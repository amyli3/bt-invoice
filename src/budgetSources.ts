// Prototype-only: the records behind an answer from the budget agent.
// Each answer can end with a Sources line. Every source is a chip: hover shows a card with the
// record's details, select jumps to its row in the budget.

import type { BudgetRow } from './jcbMockData';

export type SourceKind = 'cost_code' | 'allowance' | 'change_order' | 'selection' | 'invoice' | 'purchase_order' | 'bill' | 'job_total';
/** `code` is the cost code row the source belongs to. A whole-job source has none. */
export type Source = { kind: SourceKind; id: string; label: string; code?: string; col?: string };
export type CardRow = { label: string; value: string; strong?: boolean; source?: Source ; sub?: string };
/** What the hover card shows. */
/** `lines` are the "Label: value" lines under the amount (Vendor, Approved by, Paid, Approved...). */
export type CardLine = { label: string; value: string };
/** `more` is the link under a long list that opens the whole record; `after` rows (the total) stay pinned below it. */
export type CardSection = { title?: string; rows: CardRow[]; more?: { label: string; source: Source }; after?: CardRow[] };
export type SourceCard = { kind?: string; title: string; amount?: string; lines?: CardLine[]; sub?: string; note?: string; tip?: string; sections?: CardSection[]; hint?: string };

const m2 = (n: number) => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (n: number) => (n > 0 ? '+' : '') + m2(n);

type ChangeOrder = { id: string; code: string; title: string; amount: number; status: string; approved: string; by: string; items: { label: string; amount: number }[] };
type PurchaseOrder = { id: string; code: string; vendor: string; title: string; amount: number; status: string; date: string; bills: { id: string; amount: number; status: string }[] };
type VarianceBill = { id: string; code: string; title: string; vendor: string; amount: number; status: string; date: string };

const CHANGE_ORDERS: ChangeOrder[] = [
  { id: 'CO-014', code: '6400', title: 'Upgraded cabinet package', amount: 4000, status: 'Approved', approved: 'Oct 14, 2026', by: 'Dana Whitaker', items: [{ label: 'Upgraded door style', amount: 3200 }, { label: 'Soft-close hardware', amount: 800 }] },
  { id: 'CO-015', code: '2800', title: 'Remove front yard sod', amount: -2500, status: 'Approved by builder', approved: 'Oct 22, 2026', by: 'Dana Whitaker', items: [{ label: 'Sod and install, front yard', amount: -2500 }] },
  { id: 'CO-016', code: '9700', title: 'Hardwood selection upgrade', amount: 3000, status: 'Approved', approved: 'Nov 2, 2026', by: 'Dana Whitaker', items: [{ label: 'Site-finished white oak upgrade', amount: 3000 }] },
];

/** Pending change orders are not in the revised budget until the client approves them, so they never feed the grid. */
const PENDING_COS: ChangeOrder[] = [
  { id: 'CO-017', code: '', title: 'Covered back patio', amount: 12500, status: 'Pending', approved: 'Sent Nov 18, 2026', by: '', items: [{ label: 'Framing and roof', amount: 8000 }, { label: 'Concrete pad', amount: 4500 }] },
];

const PURCHASE_ORDERS: PurchaseOrder[] = [
  { id: 'PO-1042', code: '6400', vendor: 'Westside Millwork', title: 'Cabinets', amount: 48000, status: 'Approved', date: 'Aug 18, 2026', bills: [{ id: 'Bill 8841', amount: 24000, status: 'Paid' }] },
  { id: 'PO-1049', code: '8500', vendor: 'Lakeside Window Co.', title: 'Windows and exterior doors', amount: 36000, status: 'Approved', date: 'Jul 29, 2026', bills: [{ id: 'Bill 8802', amount: 32400, status: 'Paid' }] },
  { id: 'PO-1051', code: '7600', vendor: 'Prairie Exteriors', title: 'Siding and trim', amount: 30000, status: 'Approved', date: 'Aug 4, 2026', bills: [{ id: 'Bill 8830', amount: 21000, status: 'Open' }] },
  { id: 'PO-1058', code: '9700', vendor: 'Heartland Floors', title: 'Flooring', amount: 39000, status: 'Approved', date: 'Nov 3, 2026', bills: [] },
  { id: 'PO-1066', code: '6200', vendor: 'Oak & Iron Carpentry', title: 'Interior trim and doors', amount: 22500, status: 'Approved', date: 'Sep 9, 2026', bills: [{ id: 'Bill 8903', amount: 6000, status: 'Paid' }] },
];

const VARIANCE_BILLS: VarianceBill[] = [
  { id: 'Bill 8710', code: '3100', title: 'Framing rework', vendor: 'Ridgeline Framing', amount: 1200, status: 'Paid', date: 'Sep 22, 2026' },
  { id: 'Bill 8790', code: '7500', title: 'Electrical rework', vendor: 'Brightline Electric', amount: 1600, status: 'Open', date: 'Oct 30, 2026' },
  { id: 'Bill 8812', code: '4500', title: 'Duct modification', vendor: 'Prairie Heating and Air', amount: 800, status: 'Open', date: 'Nov 6, 2026' },
];

type Selection = { id: string; code: string; title: string; choice: string; vendor: string; status: string; date: string; by: string };
const SELECTIONS: Selection[] = [
  { id: 'SEL-201', code: '6400', title: 'Cabinet package', choice: 'Shaker door, painted white, full overlay', vendor: 'Westside Millwork', status: 'Approved by client', date: 'Jul 12, 2026', by: 'Morgan Foster' },
  { id: 'SEL-202', code: '9700', title: 'Hardwood flooring', choice: 'White oak, 5 inch plank, matte finish', vendor: 'Heartland Floors', status: 'Approved by client', date: 'Aug 30, 2026', by: 'Morgan Foster' },
  { id: 'SEL-203', code: '6500', title: 'Kitchen countertops', choice: 'Quartz, Calacatta Laza, 3 cm', vendor: 'Stonebridge Surfaces', status: 'Approved by client', date: 'Sep 4, 2026', by: 'Morgan Foster' },
  { id: 'SEL-204', code: '7800', title: 'Lighting package', choice: 'Matte black fixtures, warm white', vendor: 'Brightline Electric', status: 'Pending client approval', date: 'Dec 2, 2026', by: 'Morgan Foster' },
  { id: 'SEL-205', code: '6800', title: 'Appliance package', choice: 'Stainless steel, counter depth refrigerator', vendor: 'Capital Appliance', status: 'Pending client approval', date: 'Dec 9, 2026', by: 'Morgan Foster' },
];
/** Card titles drop the type prefix, since the record type sits above the title: 014 - Upgraded cabinet package. */
const num = (id: string) => id.replace(/^(CO-|SEL-|PO-|Bill |Invoice )/, '');
const selLabel = (x: { id: string; title: string }) => `${x.id} ${x.title}`;
const coLabel = (x: { id: string; title: string }) => `${x.id} ${x.title}`;
/** What the client chose costs the revised budget on its row, less any change orders on top of it. */
const selAmount = (sel: Selection, rows: BudgetRow[]) => {
  const row = rows.find(r => r.code === sel.code);
  return row ? row.revisedBudgetCosts - CHANGE_ORDERS.filter(c => c.code === sel.code).reduce((a, c) => a + c.amount, 0) : 0;
};

// Client invoices. Each cost code's amount invoiced is split across the invoices that billed it, so the lines always add up to the grid.
export type Invoice = { id: string; title: string; date: string; status: string; sentTo: string; lines: { code: string; amount: number }[]; total: number };
const INVOICE_META = [
  { title: 'Draw 1 deposit', date: 'May 6, 2026', status: 'Paid' },
  { title: 'Draw 2 site and foundation', date: 'Jun 10, 2026', status: 'Paid' },
  { title: 'Draw 3 framing', date: 'Jul 21, 2026', status: 'Paid' },
  { title: 'Draw 4 exterior and rough-in', date: 'Sep 8, 2026', status: 'Paid' },
  { title: 'Draw 5 interior', date: 'Nov 3, 2026', status: 'Sent' },
];
export function invoicesFor(rows: BudgetRow[]): Invoice[] {
  const inv: Invoice[] = INVOICE_META.map((m, i) => ({ id: `Invoice ${1001 + i}`, ...m, sentTo: 'Morgan Foster', lines: [], total: 0 }));
  rows.filter(r => r.amountInvoiced > 0).forEach((r, i) => {
    // Work gets billed in the order it is built: site first, then structure, exterior and mechanical, then interior.
    const first = ({ Site: 0, Structural: 1, Exterior: 3, Mechanical: 3, Interior: 4, Finishes: 4 } as Record<string, number>)[r.category] ?? 3;
    const k = Math.min(1 + (i % 2), inv.length - first), start = first;
    let left = r.amountInvoiced;
    for (let j = 0; j < k; j++) {
      const amount = j === k - 1 ? left : Math.round((r.amountInvoiced / k) * (0.8 + ((i + j) % 3) * 0.2) / 100) * 100;
      left -= amount;
      if (amount) inv[start + j].lines.push({ code: r.code, amount });
    }
  });
  inv.forEach(v => { v.total = v.lines.reduce((a, l) => a + l.amount, 0); });
  return inv;
}
const invLabel = (x: Invoice) => `${x.id} ${x.title}`;

const nameOf = (rows: BudgetRow[], code: string) => rows.find(r => r.code === code)?.name ?? '';
const label = (rows: BudgetRow[], code: string) => `${code} ${nameOf(rows, code)}`.trim();

/** The records behind an answer. Cost codes come first, then the change orders, purchase orders and bills on them. */
export function sourcesFor(q: string, codes: string[], rows: BudgetRow[], withRecords: boolean): Source[] {
  if (!codes.length) return [{ kind: 'job_total', id: 'job', label: 'Whole job' }];
  const t = q.toLowerCase();
  const out: Source[] = codes.slice(0, 3).map(c => ({ kind: 'cost_code', id: c, code: c, label: label(rows, c) }));
  if (!withRecords) return out;
  const records: Source[] = [];
  for (const c of codes.slice(0, 3)) {
    const row = rows.find(r => r.code === c);
    for (const co of CHANGE_ORDERS.filter(x => x.code === c)) records.push({ kind: 'change_order', id: co.id, code: c, label: coLabel(co) });
    if (/change|original/.test(t)) continue;
    for (const po of PURCHASE_ORDERS.filter(x => x.code === c && row && x.amount > row.revisedBudgetCosts)) records.push({ kind: 'purchase_order', id: po.id, code: c, label: po.id });
    for (const b of VARIANCE_BILLS.filter(x => x.code === c)) records.push({ kind: 'bill', id: b.id, code: c, label: b.id });
  }
  return [...out, ...records.slice(0, 4)];
}

/** Which grid cells a source points at. */
export function cellsFor(s: Source): { code: string; col: string }[] {
  if (!s.code) return [];
  if (s.col) return [{ code: s.code, col: s.col }];
  if (s.kind === 'allowance') return [{ code: s.code, col: 'orig' }];
  if (s.kind === 'change_order' || s.kind === 'selection') return [{ code: s.code, col: 'rev' }];
  if (s.kind === 'invoice') return [{ code: s.code, col: 'ai' }];
  if (s.kind === 'purchase_order') return [{ code: s.code, col: 'com' }];
  if (s.kind === 'bill') return [{ code: s.code, col: 'bv' }];
  return [{ code: s.code, col: 'rev' }, { code: s.code, col: 'proj' }, { code: s.code, col: 'rvp' }];
}

export function cardFor(s: Source, rows: BudgetRow[], full = false): SourceCard | null {
  const raw = cardBody(s, rows, full);
  // Status and dates are not on the cards: the note and the record page carry them.
  const c = raw && raw.lines ? { ...raw, lines: raw.lines.filter(l => l.label !== '__status') } : raw;
  return c && ENTITY_NAME[s.kind] ? { kind: ENTITY_NAME[s.kind], ...c } : c;
}

/** One line per cost code. The biggest invoice is split into the labor, materials and fees behind each code, so the long list has real depth. */
const SPLIT_PARTS = ['Labor', 'Materials', 'Equipment', 'Permits and fees', 'Cleanup'];
function invoiceLines(inv: Invoice, rows: BudgetRow[]): { label: string; amount: number; source?: Source }[] {
  const byCode = inv.lines.map(l => ({ label: label(rows, l.code), amount: l.amount, source: { kind: 'cost_code' as const, id: l.code, code: l.code, label: label(rows, l.code), col: 'ai' } }));
  if (inv.id !== 'Invoice 1005') return byCode;
  return inv.lines.flatMap(l => {
    const n = Math.min(SPLIT_PARTS.length, Math.max(1, Math.floor(l.amount / 800)));
    let left = Math.round(l.amount * 100);
    return Array.from({ length: n }, (_, i) => {
      const cents = i === n - 1 ? left : Math.round((left / (n - i)) * (0.8 + ((i * 7 + l.code.length) % 5) * 0.1));
      left -= cents;
      return { label: `${label(rows, l.code)}, ${SPLIT_PARTS[i].toLowerCase()}`, amount: cents / 100 };
    });
  });
}

/** "Approved: Oct 14, 2026" becomes a label and a value. */
const statusLine = (_status: string, _date?: string): CardLine => ({ label: '__status', value: '' });

function cardBody(s: Source, rows: BudgetRow[], full = false): SourceCard | null {
  if (s.kind === 'job_total') {
    const sum = (f: (r: BudgetRow) => number) => rows.reduce((a, r) => a + f(r), 0);
    const rev = sum(r => r.revisedBudgetCosts), proj = sum(r => r.projectedCosts);
    return { title: 'Whole job', sub: 'Totals from every cost code on this budget.', sections: [{ rows: [{ label: 'Revised budget costs', value: m2(rev) }, { label: 'Projected costs', value: m2(proj) }, { label: 'Revised client price', value: m2(sum(r => r.revisedOwnerPrice)) }, { label: 'Amount invoiced', value: m2(sum(r => r.amountInvoiced)) }] }] };
  }
  if (s.kind === 'cost_code') {
    const r = rows.find(x => x.code === s.id); if (!r) return null;
    const diff = r.projectedCosts - r.revisedBudgetCosts;
    const nothing = !r.actualCosts && !r.committedCosts && r.revisedBudgetCosts > 0;
    const status = diff > 0 ? 'Over budget' : diff < 0 ? 'Under budget' : 'On budget';
    // The card holds facts: the status, the four numbers and the POs and bills behind them. The response carries the why.
    const pos = PURCHASE_ORDERS.filter(p => p.code === r.code);
    const driving: CardRow[] = [
      ...pos.map(p => ({ label: `PO ${num(p.id)} · ${p.title}`, value: m2(p.amount), source: { kind: 'purchase_order' as const, id: p.id, code: p.code, label: p.id } })),
      ...pos.flatMap(p => p.bills.map(b => ({ label: `Bill ${num(b.id)} · ${p.title}`, value: m2(b.amount), source: { kind: 'bill' as const, id: b.id, code: p.code, label: b.id } }))),
      ...VARIANCE_BILLS.filter(v => v.code === r.code).map(v => ({ label: `Bill ${num(v.id)} · ${v.title}`, value: m2(v.amount), source: { kind: 'bill' as const, id: v.id, code: v.code, label: v.id } })),
    ];
    return { title: `${r.code} ${r.name}`, tip: diff > 0 ? `Over budget by ${m2(diff)}` : diff < 0 ? `Under budget by ${m2(-diff)}` : 'On budget', amount: nothing || diff === 0 ? undefined : m2(Math.abs(diff)),
      sub: nothing || diff === 0 ? `Category: ${r.category}` : `${status} · Category: ${r.category}`,
      sections: [{ rows: [
        { label: 'Revised budget', value: m2(r.revisedBudgetCosts) },
        { label: 'Committed', value: r.committedCosts ? m2(r.committedCosts) : '--' },
        { label: 'Actual', value: r.actualCosts ? m2(r.actualCosts) : '--' },
        ...(nothing ? [{ label: 'Cost to complete', value: m2(r.projectedCosts) }] : []),
        { label: 'Projected', value: m2(r.projectedCosts), strong: true },
      ] }, ...(driving.length ? [{ title: 'POs and bills', rows: driving }] : [])] };
  }
  if (s.kind === 'change_order') {
    const co = [...CHANGE_ORDERS, ...PENDING_COS].find(x => x.id === s.id); if (!co) return null;
    const pending = co.status === 'Pending';
    return { title: `${num(co.id)} - ${co.title}`, amount: signed(co.amount), lines: [statusLine(co.status, co.approved)],
      note: pending ? 'Not in the revised budget until the client approves it.' : `Changes the revised budget on ${label(rows, co.code)}.`,
      sections: [{ title: 'Line items', rows: [...co.items.map(i => ({ label: i.label, value: signed(i.amount) })), { label: 'Total', value: signed(co.amount), strong: true }] }], hint: pending ? undefined : 'Select to show this row in the budget.' };
  }
  if (s.kind === 'selection') {
    const sel = SELECTIONS.find(x => x.id === s.id); if (!sel) return null;
    const row = rows.find(r => r.code === sel.code); const amt = selAmount(sel, rows);
    const al = ALLOWANCES[sel.code];
    const cos = CHANGE_ORDERS.filter(c => c.code === sel.code);
    return { title: `${num(sel.id)} - ${sel.title}`, amount: m2(amt),
      lines: [{ label: 'Vendor', value: sel.vendor }],
      note: `${sel.choice}.${row ? ` Sets the revised budget on ${label(rows, sel.code)}.` : ''}`,
      sections: [...(al && row ? [{ rows: [{ label: 'Allowance', value: m2(row.originalBudgetCosts), source: { kind: 'allowance' as const, id: sel.code, code: sel.code, label: al.allowance } }, { label: 'Selection', value: m2(amt) }, { label: 'Difference', value: amt === row.originalBudgetCosts ? m2(0) : signed(amt - row.originalBudgetCosts), strong: true }] }] : []),
        ...(cos.length ? [{ title: 'Change orders on this selection', rows: cos.map(c => ({ label: `${num(c.id)} - ${c.title}`, value: signed(c.amount), source: { kind: 'change_order' as const, id: c.id, code: c.code, label: coLabel(c) } })) }] : [])], hint: 'Select to show this row in the budget.' };
  }
  if (s.kind === 'allowance') {
    const al = ALLOWANCES[s.id]; const row = rows.find(r => r.code === s.id); if (!al || !row) return null;
    const sel = SELECTIONS.find(x => x.code === s.id); const amt = sel ? selAmount(sel, rows) : 0;
    const diff = amt - row.originalBudgetCosts;
    return { title: al.allowance, amount: m2(row.originalBudgetCosts), lines: [{ label: 'Cost code', value: label(rows, s.id) }], note: 'Selections on this cost code draw against it.',
      sections: [{ rows: [{ label: 'Allowance', value: m2(row.originalBudgetCosts) }, { label: 'Selection', value: m2(amt), ...(sel ? { source: { kind: 'selection' as const, id: sel.id, code: sel.code, label: selLabel(sel) } } : {}) }, { label: 'Difference', value: diff === 0 ? m2(0) : signed(diff), strong: true }] }], hint: 'Select to show this row in the budget.' };
  }
  if (s.kind === 'invoice') {
    const inv = invoicesFor(rows).find(x => x.id === s.id); if (!inv) return null;
    const lines = invoiceLines(inv, rows);
    const CAP = 6;
    const long = !full && lines.length > CAP + 2;
    // A long invoice shows its largest lines and a link that opens the invoice with every line. The total stays pinned.
    const shown = long ? [...lines].sort((a, b) => b.amount - a.amount).slice(0, CAP) : lines;
    const rowOf = (l: typeof lines[number]): CardRow => ({ label: l.label, value: m2(l.amount), source: l.source });
    return { title: `${num(inv.id)} - ${inv.title}`, amount: m2(inv.total), lines: [statusLine(inv.status, inv.date)],
      sections: [{ title: 'Invoiced by cost code', rows: shown.map(rowOf), more: long ? { label: `View all ${lines.length} line items`, source: s } : undefined, after: [{ label: 'Total', value: m2(inv.total), strong: true }] }], hint: 'Select to show this row in the budget.' };
  }
  if (s.kind === 'purchase_order') {
    const po = PURCHASE_ORDERS.find(x => x.id === s.id); if (!po) return null;
    const row = rows.find(r => r.code === po.code);
    const billed = po.bills.reduce((a, b) => a + b.amount, 0);
    return { title: `${num(po.id)} - ${po.title}`, amount: m2(po.amount), lines: [{ label: 'Vendor', value: po.vendor }, statusLine(po.status, po.date)],
      note: row && po.amount > row.revisedBudgetCosts ? `Committed ${m2(po.amount - row.revisedBudgetCosts)} above the ${m2(row.revisedBudgetCosts)} revised budget.` : undefined,
      sections: [po.bills.length
        ? { title: 'Linked bills', rows: [...po.bills.map(b => ({ label: `${num(b.id)} - ${po.title}`, sub: b.status, value: m2(b.amount), source: { kind: 'bill' as const, id: b.id, code: po.code, label: b.id } })), { label: 'Remaining to bill', value: m2(po.amount - billed), strong: true }] }
        : { title: 'Linked bills', rows: [{ label: 'No bill linked yet', value: m2(0) }] }], hint: 'Select to show this row in the budget.' };
  }
  if (s.kind === 'bill' && /^Bill 9\d{3}$/.test(s.id)) return bulkBillCard(s.id, rows);
  const pb = PURCHASE_ORDERS.flatMap(p => p.bills.map(b => ({ p, b }))).find(x => x.b.id === s.id);
  if (pb) return { title: `${num(pb.b.id)} - ${pb.p.title}`, amount: m2(pb.b.amount), lines: [{ label: 'Vendor', value: pb.p.vendor }, { label: 'Status', value: pb.b.status }], note: `Billed against ${pb.p.id}.`,
    sections: [{ rows: [{ label: 'Cost code', value: label(rows, pb.p.code) }, { label: 'Purchase order', value: pb.p.id, source: { kind: 'purchase_order' as const, id: pb.p.id, code: pb.p.code, label: pb.p.id } }] }], hint: 'Select to show this row in the budget.' };
  const b = VARIANCE_BILLS.find(x => x.id === s.id); if (!b) return null;
  return { title: `${num(b.id)} - ${b.title}`, amount: m2(b.amount), lines: [{ label: 'Vendor', value: b.vendor }, statusLine(b.status, b.date)], note: 'Marked as builder variance, so the client is not billed for it.',
    sections: [{ rows: [{ label: 'Cost code', value: label(rows, b.code) }, { label: 'Purchase order', value: 'Not linked' }] }], hint: 'Select to show this row in the budget.' };
}

// ─── Row breakdown ───
// Mirrors BT's expanded cost code row: the related records pack down each value column, one chip per
// column per row. Original budget shows estimates and allowances, revised shows selections, change
// orders and estimates, committed shows POs, actual shows bills, builder variance shows variance bills.
export type TagKind = 'estimate' | 'allowance' | 'selection' | 'change_order' | 'purchase_order' | 'bill' | 'invoice';
export type BreakdownTag = { kind: TagKind; title: string; amount: number; source?: Source };
export type BreakdownCol = 'orig' | 'rev' | 'com' | 'act' | 'bv' | 'inv';
export type BreakdownSlot = Partial<Record<BreakdownCol, BreakdownTag>>;

const ALLOWANCES: Record<string, { allowance: string; selection: string }> = {
  '6400': { allowance: 'Cabinet allowance', selection: 'Cabinet package' },
  '9700': { allowance: 'Flooring allowance', selection: 'Hardwood flooring' },
  '6500': { allowance: 'Countertop allowance', selection: 'Kitchen countertops' },
  '7800': { allowance: 'Lighting allowance', selection: 'Lighting package' },
  '6800': { allowance: 'Appliance allowance', selection: 'Appliance package' },
};

export function breakdownFor(row: BudgetRow, withRecords: boolean, allRows?: BudgetRow[]): BreakdownSlot[] {
  const cols: Record<BreakdownCol, BreakdownTag[]> = { orig: [], rev: [], com: [], act: [], bv: [], inv: [] };
  // Only an approved selection sets the revised budget. A pending one still shows its package, without a record behind it.
  const sel = withRecords ? SELECTIONS.find(x => x.code === row.code && x.status.startsWith('Approved')) : undefined;
  const al = withRecords ? ALLOWANCES[row.code] : undefined;
  const cos = withRecords ? CHANGE_ORDERS.filter(c => c.code === row.code) : [];
  const coTotal = cos.reduce((a, c) => a + c.amount, 0);
  if (row.originalBudgetCosts) cols.orig.push(al ? { kind: 'allowance', title: al.allowance, amount: row.originalBudgetCosts, source: { kind: 'allowance', id: row.code, code: row.code, label: al.allowance } } : { kind: 'estimate', title: `${row.name} estimate`, amount: row.originalBudgetCosts });
  const base = row.revisedBudgetCosts - coTotal;
  if (base) cols.rev.push(sel ? { kind: 'selection', title: selLabel(sel), amount: base, source: { kind: 'selection', id: sel.id, code: row.code, label: selLabel(sel) } } : al ? { kind: 'selection', title: al.selection, amount: base } : { kind: 'estimate', title: `${row.name} estimate`, amount: base });
  for (const c of cos) cols.rev.push({ kind: 'change_order', title: coLabel(c), amount: c.amount, source: { kind: 'change_order', id: c.id, code: row.code, label: coLabel(c) } });
  if (withRecords) {
    for (const p of PURCHASE_ORDERS.filter(x => x.code === row.code)) {
      cols.com.push({ kind: 'purchase_order', title: `${p.id} ${p.vendor}`, amount: p.amount, source: { kind: 'purchase_order', id: p.id, code: row.code, label: p.id } });
      for (const b of p.bills) cols.act.push({ kind: 'bill', title: `${b.id} ${p.vendor}`, amount: b.amount, source: { kind: 'bill', id: b.id, code: row.code, label: b.id } });
    }
    for (const v of invoicesFor(allRows ?? [row])) { const l = v.lines.find(x => x.code === row.code); if (l) cols.inv.push({ kind: 'invoice', title: invLabel(v), amount: l.amount, source: { kind: 'invoice', id: v.id, code: row.code, label: invLabel(v) } }); }
    for (const b of VARIANCE_BILLS.filter(x => x.code === row.code)) cols.bv.push({ kind: 'bill', title: `${b.id} ${b.title}`, amount: b.amount, source: { kind: 'bill', id: b.id, code: row.code, label: b.id } });
  }
  const n = Math.max(0, ...Object.values(cols).map(c => c.length));
  return Array.from({ length: n }, (_, i) => {
    const slot: BreakdownSlot = {};
    (Object.keys(cols) as BreakdownCol[]).forEach(k => { if (cols[k][i]) slot[k] = cols[k][i]; });
    return slot;
  });
}

export const ENTITY_NAME: Record<string, string> = { cost_code: 'Cost code', allowance: 'Allowance', change_order: 'Change order', selection: 'Selection', invoice: 'Invoice', purchase_order: 'Purchase order', bill: 'Bill' };

// ─── Large answers: every bill behind actual costs ───
// Bills are split from each row's actual costs, so a row's bills always add up to its Actual costs.
export type BulkBill = { id: string; code: string; vendor: string; amount: number; status: string; date: string };
const VENDORS = ['Ridgeline Framing', 'Westside Millwork', 'Prairie Exteriors', 'Lakeside Window Co.', 'Brightline Electric', 'Heartland Floors', 'Oak & Iron Carpentry', 'Prairie Heating and Air', 'Summit Concrete', 'Northgate Lumber', 'Clearwater Plumbing', 'Keystone Supply'];
export function bulkBills(rows: BudgetRow[]): BulkBill[] {
  const out: BulkBill[] = [];
  let n = 9001;
  rows.filter(r => r.actualCosts > 0).forEach((r, i) => {
    const parts = 3 + (i % 4);
    let left = r.actualCosts;
    for (let k = 0; k < parts; k++) {
      const amount = k === parts - 1 ? left : Math.round((r.actualCosts / parts) * (0.7 + ((k * 7 + i) % 5) * 0.15) / 10) * 10;
      left -= amount;
      const day = 1 + ((i * 5 + k * 9) % 27), month = 5 + ((i + k) % 6);
      out.push({ id: `Bill ${n++}`, code: r.code, vendor: VENDORS[(i + k) % VENDORS.length], amount, status: (i + k) % 4 === 0 ? 'Open' : 'Paid', date: `${['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'][month - 5]} ${day}, 2026` });
    }
  });
  return out;
}
export function bulkBillSource(b: BulkBill): Source { return { kind: 'bill', id: b.id, code: b.code, label: b.id }; }
export function bulkBillCard(id: string, rows: BudgetRow[]): SourceCard | null {
  const b = bulkBills(rows).find(x => x.id === id); if (!b) return null;
  return { title: num(b.id), amount: m2(b.amount), lines: [{ label: 'Vendor', value: b.vendor }, statusLine(b.status, b.date)], sections: [{ rows: [{ label: 'Cost code', value: label(rows, b.code) }] }] };
}

/** Every change order, PO or bill whose id appears in the text, so the answer can link it. */
export function recordsMentioned(text: string, rows: BudgetRow[], withRecords: boolean): Source[] {
  if (!withRecords) return [];
  const all: Source[] = [
    ...allRecords(rows),
    ...bulkBills(rows).map(bulkBillSource),
  ];
  return all.filter(r => text.includes(r.label));
}

/** Every named record on the sample job as a source, so an answer's rows and prose can link to it. */
export function allRecords(rows: BudgetRow[]): Source[] {
  return [
    ...[...CHANGE_ORDERS, ...PENDING_COS].map(x => ({ kind: 'change_order' as const, id: x.id, code: x.code || undefined, label: coLabel(x) })),
    ...SELECTIONS.map(x => ({ kind: 'selection' as const, id: x.id, code: x.code, label: selLabel(x) })),
    ...invoicesFor(rows).map(x => ({ kind: 'invoice' as const, id: x.id, code: x.lines[0]?.code, label: invLabel(x) })),
    ...PURCHASE_ORDERS.map(x => ({ kind: 'purchase_order' as const, id: x.id, code: x.code, label: x.id })),
    ...VARIANCE_BILLS.map(x => ({ kind: 'bill' as const, id: x.id, code: x.code, label: x.id })),
  ];
}

/** Data the answers read. */
export const recordData = {
  changeOrders: () => CHANGE_ORDERS.map(c => ({ ...c, label: coLabel(c) })),
  pendingChangeOrders: () => PENDING_COS.map(c => ({ ...c, label: coLabel(c) })),
  selections: (rows: BudgetRow[]) => SELECTIONS.map(x => ({ ...x, label: selLabel(x), amount: selAmount(x, rows) })),
  invoices: (rows: BudgetRow[]) => invoicesFor(rows).map(x => ({ ...x, label: invLabel(x) })),
};

/** Everything the Bill modal needs to open a budget bill filled in. Null when the id is not a bill. */
export function billSeed(s: Source, rows: BudgetRow[]) {
  if (s.kind !== 'bill') return null;
  const pb = PURCHASE_ORDERS.flatMap(p => p.bills.map(b => ({ p, b }))).find(x => x.b.id === s.id);
  const vb = VARIANCE_BILLS.find(x => x.id === s.id);
  const bb = bulkBills(rows).find(x => x.id === s.id);
  const d = pb ? { title: pb.p.title, vendor: pb.p.vendor, amount: pb.b.amount, status: pb.b.status, date: pb.p.date, code: pb.p.code, po: `${num(pb.p.id)} - ${pb.p.title}` }
    : vb ? { title: vb.title, vendor: vb.vendor, amount: vb.amount, status: vb.status, date: vb.date, code: vb.code, po: '' }
    : bb ? { title: '', vendor: bb.vendor, amount: bb.amount, status: bb.status, date: bb.date, code: bb.code, po: '' } : null;
  if (!d) return null;
  const paid = d.status === 'Paid';
  const costCode = label(rows, d.code);
  return { title: d.title, type: 'Bill', status: (paid ? 'Paid' : 'Ready for payment') as 'Paid' | 'Ready for payment', paidTo: d.vendor, name: d.vendor, billNumber: num(s.id), job: '',
    invoiceDate: d.date, datePaid: paid ? d.date : '', purchaseOrder: d.po,
    costs: [{ id: `${s.id}-1`, title: d.title || 'Item', costCode, costType: 'None', unit: '--', unitCost: d.amount, quantity: 1 }] };
}

/** Everything the Change order page needs to open a budget change order filled in. */
export function coSeed(s: Source, rows: BudgetRow[]) {
  if (s.kind !== 'change_order') return null;
  const co = [...CHANGE_ORDERS, ...PENDING_COS].find(x => x.id === s.id); if (!co) return null;
  const pending = co.status === 'Pending';
  const costType = 'Materials';
  const code = co.code ? label(rows, co.code) : '';
  return { number: num(co.id), title: co.title, approved: !pending, statusLabel: pending ? 'Pending client approval' : 'Approved',
    items: co.items.map(i => ({ description: code ? `${code}: ${i.label}` : i.label, costType, amount: i.amount })) };
}

/** What the Allowance side panel shows for a budget allowance. */
export function allowancePanel(s: Source, rows: BudgetRow[]) {
  if (s.kind !== 'allowance') return null;
  const al = ALLOWANCES[s.id]; const row = rows.find(r => r.code === s.id); if (!al || !row) return null;
  const options = SELECTIONS.filter(x => x.code === s.id).map(x => ({ id: x.id, title: x.title, approved: x.status.startsWith('Approved'), amount: selAmount(x, rows), source: { kind: 'selection' as const, id: x.id, code: x.code, label: selLabel(x) } }));
  const complete = options.some(o => o.approved);
  return { name: al.allowance, status: complete ? 'Complete' : 'In progress', amount: row.originalBudgetCosts, costCode: label(rows, s.id), options };
}

/** What the Selection modal shows for a budget selection. */
export function selectionPage(s: Source, rows: BudgetRow[]) {
  if (s.kind !== 'selection') return null;
  const sel = SELECTIONS.find(x => x.id === s.id); if (!sel) return null;
  const row = rows.find(r => r.code === sel.code); const al = ALLOWANCES[sel.code];
  const amount = selAmount(sel, rows); const approved = sel.status.startsWith('Approved');
  return { number: num(sel.id), title: sel.title, approved, description: sel.choice, vendor: sel.vendor, amount, costCode: label(rows, sel.code),
    group: al?.allowance, allowance: row && al ? row.originalBudgetCosts : undefined, allowanceSource: al ? { kind: 'allowance' as const, id: sel.code, code: sel.code, label: al.allowance } : undefined };
}

/** What the Invoice modal needs to open a budget invoice with its line items. */
export function invoiceSeed(s: Source, rows: BudgetRow[]) {
  if (s.kind !== 'invoice') return null;
  const inv = invoicesFor(rows).find(x => x.id === s.id); if (!inv) return null;
  const d = new Date(`${inv.date} 12:00`); const iso = isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
  return { title: inv.title, invoiceNumber: num(inv.id), date: iso, dueDate: iso, paymentTerms: 'Due upon receipt', status: inv.status, datePaid: inv.status === 'Paid' ? iso : '',
    lineItems: invoiceLines(inv, rows).map((l, i) => ({ id: `${inv.id}-${i}`, description: l.label, costCode: '', costType: 'None', unitCost: l.amount, quantity: 1, unit: '--', markup: 0 })) };
}

/** What the Purchase order modal shows for a budget PO. */
export function poPage(s: Source, rows: BudgetRow[]) {
  if (s.kind !== 'purchase_order') return null;
  const po = PURCHASE_ORDERS.find(x => x.id === s.id); if (!po) return null;
  return { number: num(po.id), title: po.title, vendor: po.vendor, date: po.date, amount: po.amount, costCode: label(rows, po.code),
    bills: po.bills.map(b => ({ number: num(b.id), amount: b.amount, status: b.status, source: { kind: 'bill' as const, id: b.id, code: po.code, label: b.id } })) };
}
