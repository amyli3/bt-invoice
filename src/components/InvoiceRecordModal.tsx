import { useState } from 'react';
import InvoiceInfo from './InvoiceInfo';
import OwnerPrice from './OwnerPrice';
import LineItems from './LineItems';
import { defaultInvoice } from '../mockData';
import type { Invoice, ColumnVisibility } from '../types';

/* An invoice opened from a budget record: the real invoice form, filled in with that invoice's lines. */
export default function InvoiceRecordModal({ seed, jobName, onClose }: { seed: Partial<Invoice>; jobName: string; onClose: () => void }) {
  const [invoice, setInvoice] = useState<Invoice>({ ...defaultInvoice, ...seed, to: { ...defaultInvoice.to, name: jobName } });
  const [vis, setVis] = useState<ColumnVisibility>({ items: true, costType: true, unitCost: true, quantity: true, unit: true, builderCost: true, markup: true, clientPrice: true, tax: true, bill: false });
  const [tab, setTab] = useState<'details' | 'preview'>('details');
  return (
    <div className="jcb-invm" role="dialog" aria-modal="true" aria-label="Invoice">
      <div className="jcb-invm-head">
        <div><div className="jcb-invm-job">{jobName}</div><h1>Invoice</h1></div>
        <button type="button" className="jcb-invm-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="jcb-invm-tabs">
        <button type="button" className={tab === 'details' ? 'is-on' : ''} onClick={() => setTab('details')}>Details</button>
        <button type="button" className={tab === 'preview' ? 'is-on' : ''} onClick={() => setTab('preview')}>Client preview</button>
      </div>
      <div className="jcb-invm-body">
        {tab === 'details'
          ? <><InvoiceInfo invoice={invoice} onChange={setInvoice} /><OwnerPrice invoice={invoice} onChange={setInvoice} /><LineItems invoice={invoice} onChange={setInvoice} vis={vis} onVisChange={setVis} /></>
          : <p className="jcb-allow-help">Client preview is not wired up in this view.</p>}
      </div>
      <div className="jcb-invm-foot"><button type="button" className="btn btn-s" onClick={onClose}>Cancel</button><button type="button" className="btn btn-s" onClick={onClose}>Save</button><button type="button" className="btn btn-p" onClick={onClose}>Send</button></div>
    </div>
  );
}
