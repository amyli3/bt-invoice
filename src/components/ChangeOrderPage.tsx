import { useState, useEffect } from 'react';
import { LineItem } from '../types';
import { EXISTING_INVOICES } from '../mockData';

const fmt = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface OverageItem {
  costCode: string;
  label: string;
  budget: number;
  invoiced: number;
  overage: number;
}

// Where an approved change order should land when "Invoice client upon
// approval" is checked. 'openbook' is the one progress invoice already
// being built for this job (AIAPayApp/addedCOIds); 'existing' points at any
// other in-progress progress invoice (EXISTING_INVOICES).
export type COInvoiceTarget =
  | { type: 'new'; invoiceType: 'invoice' | 'progress' }
  | { type: 'existing'; invoiceNumber: string }
  | { type: 'openbook' };

interface Props {
  onBack: () => void;
  onApprove?: (invoiceTarget?: COInvoiceTarget, lineItems?: LineItem[], coTitle?: string) => void;
  overages?: OverageItem[];
  coId?: string | null;
  jobName?: string;
  /* Opened from a budget record: the page shows that change order instead of the demo one. */
  seed?: { number: string; title: string; statusLabel: string; approved: boolean; items: { description: string; costType: string; amount: number }[] };
}

const COST_CODE_LABELS: Record<string, string> = {
  '4100': '4100 – Stone masonry',
  '3100': '3100 – Framing (C)',
  '2010': '2010 – Foundation (C)',
};

// Pre-defined CO data for CO #3 (budget reallocation)
const CO3_LINE_ITEMS = [
  { id: '1', description: '3100 – Framing (C)', costType: 'Labor', unitCost: 8500, quantity: 1, unit: 'LS', builderCost: 8500, markup: 0, clientPrice: 8500 },
  { id: '2', description: '2010 – Foundation (C)', costType: 'Materials', unitCost: -8500, quantity: 1, unit: 'LS', builderCost: -8500, markup: 0, clientPrice: -8500 },
];

// "Existing progress invoice" choices — the OpenBook draw already being
// built plus any other progress invoice that hasn't gone out to the client
// yet (once it's Sent, it's no longer a fit for tacking on a new CO).
// OpenBook isn't a separate target; it's just the first entry in this list.
const OPENBOOK_INVOICE_NUMBER = 'openbook';
const progressInvoiceOptions = [
  { invoiceNumber: OPENBOOK_INVOICE_NUMBER, title: 'Progress invoice 2', status: 'current draw' },
  ...EXISTING_INVOICES.filter(inv => inv.type === 'progress' && inv.status !== 'Sent').map(inv => ({ invoiceNumber: inv.invoiceNumber, title: inv.title, status: inv.status })),
];

// Same idea, but for regular (non-progress) invoices that are still unsent.
const existingInvoiceOptions = EXISTING_INVOICES
  .filter(inv => inv.type !== 'progress' && inv.status !== 'Sent')
  .map(inv => ({ invoiceNumber: inv.invoiceNumber, title: inv.title, status: inv.status }));

const allExistingInvoiceOptions = [...progressInvoiceOptions, ...existingInvoiceOptions];

function formatInvoiceOption(inv: { invoiceNumber: string; title: string; status: string }) {
  return inv.invoiceNumber === OPENBOOK_INVOICE_NUMBER ? inv.title : `${inv.invoiceNumber} — ${inv.title}`;
}

const SHOW_EXISTING_INVOICE_OPTION = true;

export default function ChangeOrderPage({ onBack, onApprove, overages, coId, seed, jobName = 'Hargrove Residence' }: Props) {
  const [status, setStatus] = useState<'draft' | 'pending' | 'approved' | 'declined'>(seed ? (seed.approved ? 'approved' : 'pending') : 'draft');
  const [toast, setToast] = useState<string | null>(null);
  const [invoiceUponApproval, setInvoiceUponApproval] = useState(false);
  const [targetKind, setTargetKind] = useState<'new' | 'new-progress' | 'existing'>('existing');
  const [existingInvoiceNumber, setExistingInvoiceNumber] = useState(OPENBOOK_INVOICE_NUMBER);
  const [existingInvoiceMenuOpen, setExistingInvoiceMenuOpen] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const handleApprove = () => {
    setStatus('approved');

    let invoiceTarget: COInvoiceTarget | undefined;
    let toastMsg = 'Change order approved';
    if (invoiceUponApproval) {
      if (targetKind === 'new') {
        invoiceTarget = { type: 'new', invoiceType: 'invoice' };
        toastMsg = 'Change order approved — added to a new invoice';
      } else if (targetKind === 'new-progress') {
        invoiceTarget = { type: 'new', invoiceType: 'progress' };
        toastMsg = 'Change order approved — added to a new progress invoice';
      } else if (targetKind === 'existing' && existingInvoiceNumber) {
        if (existingInvoiceNumber === OPENBOOK_INVOICE_NUMBER) {
          invoiceTarget = { type: 'openbook' };
          toastMsg = 'Change order approved — added to Progress invoice 2';
        } else {
          invoiceTarget = { type: 'existing', invoiceNumber: existingInvoiceNumber };
          const inv = allExistingInvoiceOptions.find(i => i.invoiceNumber === existingInvoiceNumber);
          toastMsg = `Change order approved — added to ${inv ? formatInvoiceOption(inv) : existingInvoiceNumber}`;
        }
      }
    }
    setToast(toastMsg);

    const coLineItems: LineItem[] = lineItems.map(item => ({
      id: `co-${coId ?? '1'}-${item.id}`,
      description: item.description,
      costCode: item.description.match(/^\d{3,4}/)?.[0] ?? '',
      costType: item.costType,
      unitCost: item.unitCost,
      quantity: item.quantity,
      unit: item.unit,
      markup: item.markup,
    }));

    onApprove?.(invoiceTarget, coLineItems, coTitle);
  };

  // Determine which CO to show
  const isCO3 = coId === 'co-3';
  const coTitle = seed ? `Change Order CO-${seed.number.padStart(4, '0')}` : isCO3 ? 'Change Order CO-0003' : coId === 'co-2' ? 'Change Order CO-0002' : 'Change Order CO-0001';

  // Line item data
  const lineItems = seed
    ? seed.items.map((it, i) => ({ id: String(i + 1), description: it.description, costType: it.costType, unitCost: it.amount, quantity: 1, unit: 'LS', builderCost: it.amount, markup: 0, clientPrice: it.amount }))
    : isCO3
    ? CO3_LINE_ITEMS
    : (overages && overages.length > 0)
      ? overages.map((o, i) => ({
          id: String(i + 1),
          description: COST_CODE_LABELS[o.costCode] || o.label,
          costType: 'Materials',
          unitCost: o.overage,
          quantity: 1,
          unit: 'LS',
          builderCost: o.overage,
          markup: 0,
          clientPrice: o.overage,
        }))
      : [
          { id: '1', description: '4100 – Stone masonry', costType: 'Materials', unitCost: 13600, quantity: 1, unit: 'LS', builderCost: 13600, markup: 0, clientPrice: 13600 },
          { id: '2', description: '6100 – Rough carpentry framing', costType: 'Labor', unitCost: 8500, quantity: 1, unit: 'LS', builderCost: 8500, markup: 0, clientPrice: 8500 },
        ];

  const subtotal = lineItems.reduce((s, i) => s + i.clientPrice, 0);

  const isPending = status === 'pending';
  const badge = { draft: ['Draft', '#f1f5f9', '#475569'], pending: ['Pending', '#fef3c7', '#92400e'], approved: ['Approved', '#dcfce7', '#15803d'], declined: ['Declined', '#fee2e2', '#b91c1c'] }[status];
  const [menu, setMenu] = useState<null | 'add' | 'more'>(null);
  const [tab, setTab] = useState<'details' | 'preview'>('details');
  const [notes, setNotes] = useState({ internal: '', sub: '', client: '' });
  const soon = (m: string) => { setMenu(null); setToast(m); };
  const btn2: React.CSSProperties = { padding: '8px 16px', fontSize: 13, border: '1px solid #e2e8f0', borderRadius: 6, background: 'white', cursor: 'pointer', color: '#334155', fontFamily: 'inherit' };
  const btnP: React.CSSProperties = { ...btn2, border: 'none', background: '#0065db', color: 'white', fontWeight: 600 };
  const secT: React.CSSProperties = { fontSize: 16, fontWeight: 700, color: '#0f172a', margin: '0 0 12px' };
  const sec: React.CSSProperties = { borderTop: '1px solid #e2e8f0', padding: '22px 0' };
  const menuBox: React.CSSProperties = { position: 'absolute', right: 0, top: 'calc(100% + 4px)', minWidth: 200, background: 'white', border: '1px solid #e2e8f0', borderRadius: 8, boxShadow: '0 8px 24px rgba(15,23,42,.14)', padding: 4, zIndex: 20, textAlign: 'left' };
  const menuItem: React.CSSProperties = { display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', fontSize: 13, background: 'none', border: 'none', borderRadius: 4, cursor: 'pointer', color: '#334155', fontFamily: 'inherit' };
  const money = (v: number) => (v < 0 ? '-' : '') + '$' + fmt(Math.abs(v));
  const COLS = ['Cost code', 'Description', 'Cost type', 'Unit cost', 'Qty', 'Unit', 'Builder cost', 'Markup', 'Unit price', 'Client price', 'Margin', 'Profit', '% Invoiced'];

  return (
    <div style={{ fontFamily: "'Inter', sans-serif", background: '#f1f5f9', minHeight: '100%' }} onClick={() => menu && setMenu(null)}>
      <div style={{ maxWidth: 1040, margin: '0 auto', background: 'white', minHeight: '100%', borderLeft: '1px solid #e2e8f0', borderRight: '1px solid #e2e8f0' }}>
        {/* Header */}
        <div style={{ padding: '14px 28px 0', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <button onClick={onBack} aria-label="Back" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, marginTop: 4, color: '#334155' }}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M11 3.5L5.5 9l5.5 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <div>
                <div style={{ fontSize: 13, color: '#475569' }}>{jobName}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <h1 style={{ fontSize: 22, fontWeight: 700, color: '#0f172a', margin: 0 }}>Change Order</h1>
                  <span style={{ fontSize: 12, padding: '2px 10px', borderRadius: 10, fontWeight: 500, background: badge[1], color: badge[2] }}>{badge[0]}</span>
                </div>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 12 }}>
          <div style={{ display: 'flex', gap: 4 }}>
            {([['details', 'Details'], ['preview', 'Client preview']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} style={{ padding: '10px 14px', fontSize: 13, background: 'none', border: 'none', borderBottom: tab === k ? '2px solid #0065db' : '2px solid transparent', color: tab === k ? '#0065db' : '#475569', fontWeight: tab === k ? 600 : 400, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>
            ))}
          </div>
            <div className="co-actions" style={{ display: 'flex', gap: 8, alignItems: 'center', position: 'relative' }} onClick={e => e.stopPropagation()}>
              {status === 'draft' && <><button style={btn2} onClick={() => soon('Declined in the prototype')}>Decline</button><button style={btn2} onClick={handleApprove}>Approve</button></>}
              {status === 'pending' && <><button style={btn2} onClick={() => soon('Declined in the prototype')}>Decline</button><button style={btn2} onClick={handleApprove}>Approve</button></>}
              <div style={{ position: 'relative' }}>
                <button style={btn2} onClick={() => setMenu(menu === 'add' ? null : 'add')}>Add to ▾</button>
                {menu === 'add' && (
                  <div style={menuBox}>
                    {status === 'draft' && <button style={menuItem} onClick={() => soon('New bid package is not wired up')}>New bid package</button>}
                    <button style={menuItem} onClick={() => soon('New schedule item is not wired up')}>New schedule item</button>
                    <button style={menuItem} onClick={() => soon('New purchase order is not wired up')}>New purchase order</button>
                    <button style={menuItem} onClick={() => soon('Existing purchase order is not wired up')}>Existing purchase order</button>
                    {status === 'approved' && <><button style={menuItem} onClick={() => soon('New invoice is not wired up')}>New invoice</button><button style={menuItem} onClick={() => soon('Existing invoice is not wired up')}>Existing invoice</button></>}
                  </div>
                )}
              </div>
              {status !== 'approved' && status !== 'declined' && <button style={btnP} onClick={() => soon(isPending ? 'Resent to the client' : 'Sent to the client')}>{isPending ? 'Resend' : 'Send'}</button>}
              <div style={{ position: 'relative' }}>
                <button style={btn2} aria-label="More" onClick={() => setMenu(menu === 'more' ? null : 'more')}>…</button>
                {menu === 'more' && (
                  <div style={menuBox}>
                    <button style={menuItem} onClick={() => soon('Print is not wired up')}>Print</button>
                    {status !== 'draft' && <button style={menuItem} onClick={() => { setStatus('draft'); soon('Recalled to draft'); }}>Recall</button>}
                    <button style={{ ...menuItem, color: '#b91c1c' }} onClick={() => soon('Delete is not wired up')}>Delete</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {tab === 'preview' ? (
          <div style={{ padding: '24px 28px' }}>
            <p style={{ fontSize: 13, color: '#475569', margin: '0 0 16px' }}>Below is a preview of your change order. Your client will be able to open it by emailed link or through the client portal once you send it.</p>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 20 }}>
              <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 12 }}>{coTitle}</div>
              {lineItems.map(it => <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 14 }}><span>{it.description}</span><span>{money(it.clientPrice)}</span></div>)}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #0f172a', marginTop: 8, paddingTop: 8, fontWeight: 700 }}><span>Total price</span><span>{money(subtotal)}</span></div>
            </div>
          </div>
        ) : (
        <div style={{ padding: '4px 28px 32px' }}>
          {/* Required client approvals */}
          <div style={{ ...sec, borderTop: 'none' }}>
            <div style={secT}>Required client approvals</div>
            <div style={{ fontSize: 13, color: '#475569', marginBottom: 12 }}>All clients you select will be required to sign this change order in order for it to be marked approved.</div>
            <label style={lbl}>Required approvers</label>
            <select style={{ ...inp, maxWidth: 360 }}><option>Select clients</option></select>
          </div>

          {/* Change order information */}
          <div style={sec}>
            <div style={secT}>Change order information</div>
            <div style={{ display: 'flex', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 280px' }}>
                <label style={lbl}>Title *</label>
                <input style={inp} defaultValue={seed ? seed.title : 'Change order #1'} />
              </div>
              <div style={{ width: 140 }}>
                <label style={lbl}>ID#</label>
                <input style={inp} defaultValue={seed ? seed.number : ''} placeholder="(Auto assign)" />
              </div>
              <div style={{ width: 200 }}>
                <label style={lbl}>Approval deadline *</label>
                <input type="date" style={inp} />
              </div>
              {status !== 'draft' && <div style={{ width: 160 }}>
                <label style={lbl}>Client last viewed</label>
                <div style={{ fontSize: 13, color: '#334155', paddingTop: 8 }}>Never</div>
              </div>}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: 'var(--g800)', cursor: 'pointer' }}>
              <input type="checkbox" checked={invoiceUponApproval} onChange={(e) => setInvoiceUponApproval(e.target.checked)} style={{ width: 16, height: 16, accentColor: '#0065db' }} />
              Invoice client upon approval
            </label>
            {invoiceUponApproval && (
              <div style={{ marginTop: 12, marginLeft: 22, maxWidth: 360, background: 'var(--g50)', border: '1px solid var(--g200)', borderRadius: 'var(--radius)', padding: '12px 14px' }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--g500)', letterSpacing: 0.4, marginBottom: 8 }}>Add to</div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {SHOW_EXISTING_INVOICE_OPTION && (
                    <div
                      onClick={() => setTargetKind('existing')}
                      style={targetKind === 'existing' ? optionRowSelected : optionRow}
                    >
                      <label style={optionLabel(targetKind === 'existing')}>
                        <input type="radio" name="co-invoice-target" checked={targetKind === 'existing'} onChange={() => setTargetKind('existing')} style={radioInput} />
                        Existing invoice
                      </label>
                      {targetKind === 'existing' && (
                        <div style={{ position: 'relative', marginTop: 8, marginLeft: 22, width: 280 }} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="fi"
                            onClick={() => setExistingInvoiceMenuOpen(o => !o)}
                            aria-expanded={existingInvoiceMenuOpen}
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', textAlign: 'left' }}
                          >
                            <span>{formatInvoiceOption(allExistingInvoiceOptions.find(i => i.invoiceNumber === existingInvoiceNumber)!)}</span>
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" style={{ flexShrink: 0, transform: existingInvoiceMenuOpen ? 'rotate(180deg)' : 'none' }}><path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                          </button>
                          {existingInvoiceMenuOpen && (
                            <>
                              <div className="sp-menu-backdrop" onClick={() => setExistingInvoiceMenuOpen(false)} />
                              <div className="sp-mass-action-dropdown" style={{ position: 'absolute', bottom: 'auto', top: 'calc(100% + 4px)', left: 0, right: 'auto', width: '100%', minWidth: 'auto', maxHeight: 240, overflowY: 'auto' }}>
                                <div className="sp-menu-group-label">Progress invoice</div>
                                {progressInvoiceOptions.map(inv => (
                                  <button
                                    key={inv.invoiceNumber}
                                    type="button"
                                    className="sp-mass-action-dropdown-item"
                                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                                    onClick={() => { setExistingInvoiceNumber(inv.invoiceNumber); setExistingInvoiceMenuOpen(false); }}
                                  >
                                    <span>{formatInvoiceOption(inv)}</span>
                                    {inv.invoiceNumber === existingInvoiceNumber && <span>✓</span>}
                                  </button>
                                ))}
                                {existingInvoiceOptions.length > 0 && (
                                  <div>
                                    <div className="sp-menu-group-label">Invoice</div>
                                    {existingInvoiceOptions.map(inv => (
                                      <button
                                        key={inv.invoiceNumber}
                                        type="button"
                                        className="sp-mass-action-dropdown-item"
                                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                                        onClick={() => { setExistingInvoiceNumber(inv.invoiceNumber); setExistingInvoiceMenuOpen(false); }}
                                      >
                                        <span>{formatInvoiceOption(inv)}</span>
                                        {inv.invoiceNumber === existingInvoiceNumber && <span>✓</span>}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div onClick={() => setTargetKind('new-progress')} style={targetKind === 'new-progress' ? optionRowSelected : optionRow}>
                    <label style={optionLabel(targetKind === 'new-progress')}>
                      <input type="radio" name="co-invoice-target" checked={targetKind === 'new-progress'} onChange={() => setTargetKind('new-progress')} style={radioInput} />
                      New progress invoice
                    </label>
                  </div>

                  <div onClick={() => setTargetKind('new')} style={targetKind === 'new' ? optionRowSelected : optionRow}>
                    <label style={optionLabel(targetKind === 'new')}>
                      <input type="radio" name="co-invoice-target" checked={targetKind === 'new'} onChange={() => setTargetKind('new')} style={radioInput} />
                      New invoice
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Price information */}
          <div style={sec}>
            <div style={secT}>Price information</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              <button style={btn2} onClick={() => soon('Add line item is not wired up')}>Add line item</button>
              <button style={btn2} onClick={() => soon('Add group is not wired up')}>Add group</button>
              <button style={btn2} onClick={() => soon('Add flat fee is not wired up')}>Add flat fee</button>
              <button style={btn2} onClick={() => soon('Add from catalog is not wired up')}>Add from catalog</button>
              <button style={btn2} onClick={() => soon('Add from cost codes is not wired up')}>Add from cost codes</button>
            </div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'auto', marginBottom: 8 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 980 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #e2e8f0', background: '#f8fafc' }}>
                    <th style={{ ...th, minWidth: 200 }}>Title</th>
                    {COLS.map(c => <th key={c} style={{ ...th, textAlign: ['Unit cost', 'Qty', 'Builder cost', 'Markup', 'Unit price', 'Client price', 'Margin', 'Profit', '% Invoiced'].includes(c) ? 'right' : 'left' }}>{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {lineItems.length === 0 && <tr><td colSpan={COLS.length + 1} style={{ ...td, textAlign: 'center', padding: 28 }}><div style={{ fontWeight: 600 }}>No line items yet</div><div style={{ color: '#64748b' }}>Add line items to estimate the cost of this change order.</div></td></tr>}
                  {lineItems.map(item => {
                    const costCode = item.description.match(/^\d{3,4}/)?.[0] ?? '';
                    const title = item.description.replace(/^\d{3,4}\s*[-–]?\s*/, '').replace(/^[^:]*:\s*/, '');
                    return (
                    <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ ...td, fontWeight: 600, color: '#0f172a' }}>{title || item.description}</td>
                      <td style={td}>{costCode}</td>
                      <td style={td}>--</td>
                      <td style={td}>{item.costType}</td>
                      <td style={{ ...td, textAlign: 'right' }}>{money(item.unitCost)}</td>
                      <td style={{ ...td, textAlign: 'right' }}>{item.quantity}</td>
                      <td style={td}>{item.unit}</td>
                      <td style={{ ...td, textAlign: 'right', color: item.builderCost < 0 ? '#dc2626' : undefined }}>{money(item.builderCost)}</td>
                      <td style={{ ...td, textAlign: 'right' }}>{item.markup.toFixed(2)}%</td>
                      <td style={{ ...td, textAlign: 'right' }}>{money(item.clientPrice)}</td>
                      <td style={{ ...td, textAlign: 'right', fontWeight: 600, color: item.clientPrice < 0 ? '#dc2626' : undefined }}>{money(item.clientPrice)}</td>
                      <td style={{ ...td, textAlign: 'right' }}>0.00%</td>
                      <td style={{ ...td, textAlign: 'right' }}>$0.00</td>
                      <td style={{ ...td, textAlign: 'right' }}>0.00%</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <div style={{ textAlign: 'right', fontSize: 13, minWidth: 240 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 40, padding: '3px 0', color: '#64748b' }}><span>Subtotal</span><span style={{ fontWeight: 500, color: '#0f172a' }}>{money(subtotal)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 40, padding: '3px 0', color: '#64748b' }}><span>Tax</span><span style={{ fontWeight: 500, color: '#0f172a' }}>$0.00</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 40, padding: '6px 0', borderTop: '2px solid #0f172a', marginTop: 4, fontWeight: 700, fontSize: 14, color: '#0f172a' }}><span>Total price</span><span>{money(subtotal)}</span></div>
              </div>
            </div>
          </div>

          {/* Scope of work */}
          <div style={sec}>
            <div style={secT}>Scope of work</div>
            <textarea style={{ ...inp, minHeight: 90, resize: 'vertical' }} />
          </div>

          {/* Plans and specs */}
          <div style={sec}>
            <div style={secT}>Plans and specs</div>
            <button style={btn2} onClick={() => soon('Plans and specs opens in a side panel')}>View plans and specs</button>
          </div>

          {/* Terms and conditions */}
          <div style={sec}>
            <div style={secT}>Terms and conditions</div>
            <textarea style={{ ...inp, minHeight: 90, resize: 'vertical' }} />
          </div>

          {/* Attachments */}
          <div style={sec}>
            <div style={secT}>Attachments</div>
            {status === 'approved' || status === 'declined'
              ? <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                  {['Pre-approval attachments', 'Post-approval attachments'].map(t => <div key={t}><div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>{t}</div><button style={btn2}>Add</button> <button style={btn2}>Create new doc</button></div>)}
                </div>
              : <div style={{ display: 'flex', gap: 8 }}><button style={btn2}>Add</button><button style={btn2}>Create new doc</button></div>}
          </div>

          {/* Subs and vendors */}
          <div style={sec}>
            <div style={secT}>Subs and vendors</div>
            <div style={{ fontSize: 13, color: '#475569', marginBottom: 10 }}>When this change order is approved, any subs or vendors you select can see it and get alerts.</div>
            <select style={{ ...inp, maxWidth: 360 }}><option>Select subs and vendors</option></select>
          </div>

          {/* Notes: three stacked boxes, 500 characters each */}
          <div style={sec}>
            <div style={secT}>Notes</div>
            {([['internal', 'Internal notes'], ['sub', 'Sub/vendor notes'], ['client', 'Client notes']] as const).map(([k, l]) => (
              <div key={k} style={{ marginBottom: 16 }}>
                <label style={lbl}>{l}</label>
                <textarea maxLength={500} value={notes[k]} onChange={e => setNotes(n => ({ ...n, [k]: e.target.value }))} style={{ ...inp, minHeight: 70, resize: 'vertical' }} />
                <div style={{ fontSize: 11, color: '#94a3b8', textAlign: 'right' }}>{notes[k].length}/500</div>
              </div>
            ))}
          </div>

          {(status === 'approved' || status === 'declined') && (
            <div style={sec}>
              <div style={secT}>Approval status</div>
              <label style={lbl}>Comments</label>
              <div style={{ fontSize: 13, color: '#475569' }}>{status === 'approved' ? 'Approved by the client.' : 'Declined by the client.'}</div>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)',
          background: '#15803d', color: 'white', padding: '12px 24px', borderRadius: 8,
          fontSize: 14, fontWeight: 600, boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          display: 'flex', alignItems: 'center', gap: 10, zIndex: 2000,
          animation: 'fadeIn 0.2s ease',
        }}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <circle cx="9" cy="9" r="8" fill="white" fillOpacity="0.2"/>
            <path d="M5.5 9.5l2 2 5-5" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          {toast}
        </div>
      )}
    </div>
  );
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 500, color: '#334155', marginBottom: 4 };
const radioInput: React.CSSProperties = { width: 14, height: 14, accentColor: '#0065db' };
const inp: React.CSSProperties = { padding: '7px 10px', fontSize: 13, border: '1px solid #e2e8f0', borderRadius: 6, width: '100%', boxSizing: 'border-box', outline: 'none', color: '#0f172a', fontFamily: 'inherit' };
const optionRow: React.CSSProperties = { border: '1px solid var(--g200)', borderRadius: 'var(--radius)', padding: '10px 12px', cursor: 'pointer', background: 'white' };
const optionRowSelected: React.CSSProperties = { ...optionRow, border: '1.5px solid var(--bt-blue)', background: 'var(--bt-blue-light)' };
const optionLabel = (selected: boolean): React.CSSProperties => ({ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: selected ? 'var(--g800)' : 'var(--g700)', cursor: 'pointer' });
const th: React.CSSProperties = { padding: '10px 12px', fontSize: 12, fontWeight: 500, color: '#64748b', textAlign: 'left', whiteSpace: 'nowrap' };
const td: React.CSSProperties = { padding: '10px 12px', fontSize: 13, color: '#334155' };
