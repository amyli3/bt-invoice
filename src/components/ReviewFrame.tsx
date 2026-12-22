import { useState, useEffect, type ReactNode } from 'react';
import { useReviewSettings, setReviewSetting } from '../reviewSettings';

/**
 * ReviewFrame — a floating "Review" control for walking stakeholders through
 * the prototype at a chosen screen size.
 *
 * Wraps the whole app. On Desktop it renders its children untouched, so the
 * normal prototype is exactly what it was. On Tablet or Phone it loads the
 * app into a device-sized iframe, which is how the invoice presentation work
 * gets reviewed at the widths a client actually opens an invoice on.
 *
 * It has to be an iframe rather than a resized div: the app's responsive
 * rules are CSS media queries, and those measure the browser window. Inside
 * a narrow div they'd still see a wide window and lay out for desktop, so a
 * phone "preview" would show a squeezed desktop page instead of the mobile
 * one. An iframe gets its own viewport, so the real breakpoints run.
 */

type ViewportKey = 'desktop' | 'tablet' | 'phone';

/* Real device viewports rather than round numbers, so the breakpoints in
   index.css (1100 / 960 / 600px) get exercised the way they would be on a
   device. Height is capped to the window at render time. */
const VIEWPORTS: { key: ViewportKey; label: string; width: number; height: number }[] = [
  { key: 'desktop', label: 'Desktop', width: 0, height: 0 },
  { key: 'tablet', label: 'Tablet', width: 834, height: 1112 },
  { key: 'phone', label: 'Phone', width: 390, height: 844 },
];

// Marks the iframe's own copy of the app, so it renders the page bare
// instead of nesting another Review pill inside the device.
const EMBED_PARAM = 'rf-embed';
const isEmbedded = new URLSearchParams(window.location.search).has(EMBED_PARAM);

/* Presentation variants the pill can flip. These are comparison switches for
   a review, not builder settings, so they live here rather than as controls
   on the invoice itself. See src/reviewSettings.ts. */
const REVIEW_VARIANTS = [
  {
    key: 'contractType' as const,
    label: 'Contract',
    options: [
      { value: 'open-book' as const, label: 'Open book' },
      { value: 'fixed-price' as const, label: 'Fixed price' },
    ],
    note: {
      'open-book': 'Costs are the contract, so the builder markup is stated in the price breakdown.',
      'fixed-price': 'The client bought a result at a contract price, so no fee row renders.',
    } as Record<string, string>,
  },
  {
    key: 'viewerRole' as const,
    label: 'Viewer',
    options: [
      { value: 'pm' as const, label: 'PM or owner' },
      { value: 'bookkeeper' as const, label: 'Bookkeeper' },
    ],
    note: {
      pm: 'Cares about profit and what is going over, so the assistant suggests those questions first.',
      bookkeeper: 'Cares about what to bill and what has been spent, so the assistant suggests those questions first.',
    } as Record<string, string>,
  },
  {
    key: 'aiEntry' as const,
    label: 'AI entry point',
    stack: true,
    options: [
      { value: 'cell' as const, label: 'Panel' },
      { value: 'compare' as const, label: 'Compare' },
      { value: 'view' as const, label: 'View bar' },
      { value: 'floating' as const, label: 'Chat' },
      { value: 'bar' as const, label: 'Bar' },
    ],
    note: {
      cell: 'The job picker changes jobs and the chat follows it. Sparkles on over-budget cells explain in place.',
      compare: 'Same panel, but the chat has a job dropdown so you can ask across several jobs without changing the page.',
      view: 'Describe the view you want and the grid filters and switches columns for you.',
      floating: 'A launcher bubble opens a hovering chat box.',
      bar: 'An always-visible prompt bar pinned to the bottom; a thread card expands above it.',
    } as Record<string, string>,
  },
  {
    key: 'insightEntry' as const,
    label: 'Insights',
    stack: true,
    options: [
      { value: 'flyout' as const, label: 'Dropdown' },
      { value: 'strip' as const, label: 'Strip' },
      { value: 'summary' as const, label: 'In summary' },
      { value: 'sentence' as const, label: 'One sentence' },
      { value: 'button' as const, label: 'Header button' },
    ],
    note: {
      sentence: 'One quiet sentence under the summary about the most important thing, with a single link. No card, pager or tag.',
      button: 'An Insights button with a count sits beside Budget agent. The summary stays untouched and the list opens from the button.',
      flyout: 'An "N insights" button above the grid opens a list.',
      strip: 'The top insight sits above the grid as one line with Ask why. Arrows cycle through the rest.',
      summary: 'No separate insight. A short chip sits under the figure it explains, such as $800.26 over on 1 code. Click it to ask why.',
    } as Record<string, string>,
  },
  {
    key: 'autoHighlight' as const,
    label: 'Auto highlight',
    options: [
      { value: 'off' as const, label: 'Off' },
      { value: 'rows' as const, label: 'Cost codes' },
      { value: 'cells' as const, label: 'Cells' },
    ],
    note: {
      off: 'The grid only highlights when you click a source or ask the agent to highlight something.',
      rows: 'When the agent answers, the cost codes it mentions highlight in the grid and the first one scrolls into view.',
      cells: 'The exact figures the answer is about highlight, cell by cell.',
    } as Record<string, string>,
  },
  {
    key: 'entityLayout' as const,
    label: 'Records',
    options: [
      { value: 'modal' as const, label: 'Modal' },
      { value: 'beside' as const, label: 'Beside agent' },
      { value: 'floating' as const, label: 'Floating agent' },
    ],
    note: {
      modal: 'A record opens over the budget, and the agent panel stays behind it.',
      beside: 'A record opens as its own panel next to the agent, so the budget, the record and the agent are all on screen.',
      floating: 'A record opens as a panel on the right, and the agent drops into a floating chat over the budget and the record.',
    } as Record<string, string>,
  },
  {
    key: 'coLayout' as const,
    label: 'Change orders',
    options: [
      { value: 'inline' as const, label: 'Same grid' },
      { value: 'ownGrid' as const, label: 'Own grid' },
    ],
    note: {
      inline: 'One line-item grid, so the client reads one column of prices to one total.',
      ownGrid: 'A second grid with its own total, so the client reconciles two tables to one amount due.',
    } as Record<string, string>,
  },
  {
    key: 'hiddenLinesLayout' as const,
    label: 'Hidden lines',
    options: [
      { value: 'oneLine' as const, label: 'One line' },
      { value: 'totals' as const, label: 'Totals' },
      { value: 'summary' as const, label: 'Summary' },
    ],
    note: {
      oneLine: 'The invoice collapses to a single described line, then the usual totals. Reads like a flat-fee invoice.',
      totals: 'No table at all, just the totals block on the right, where it sits when line items show.',
      summary: 'The totals widen into a full-width summary with nested components.',
    } as Record<string, string>,
  },
];

export default function ReviewFrame({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const settings = useReviewSettings();
  const [viewport, setViewport] = useState<ViewportKey>('desktop');
  // The device opens on whatever page the reviewer is currently looking at.
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (isEmbedded) return <>{children}</>;

  const active = VIEWPORTS.find(v => v.key === viewport)!;
  const framed = viewport !== 'desktop';

  return (
    <>
      {framed ? (
        <div className="rf-backdrop">
          <div className="rf-device" style={{ width: active.width, height: `min(${active.height}px, calc(100vh - 88px))` }}>
            {/* Keyed on the size so switching devices remounts the frame at
                the new width, rather than reusing a viewport the app has
                already laid out for. */}
            <iframe
              key={active.key}
              className="rf-iframe"
              title={`Prototype at ${active.label} size`}
              src={`${window.location.pathname}?${EMBED_PARAM}=1${hash}`}
            />
          </div>
          <div className="rf-device-label">{active.label} · {active.width} × {active.height}</div>
        </div>
      ) : (
        children
      )}

      {open && (
        <div className="rf-panel" role="dialog" aria-label="Review controls">
          <div className="rf-panel-head">
            <span className="rf-panel-title">
              <SlidersIcon />
              Review controls
            </span>
            <button type="button" className="rf-close" onClick={() => setOpen(false)} aria-label="Close review controls">
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="rf-group-label">Viewport</div>
          <div className="rf-seg" role="radiogroup" aria-label="Viewport">
            {VIEWPORTS.map(v => (
              <button
                key={v.key}
                type="button"
                role="radio"
                aria-checked={viewport === v.key}
                className={'rf-seg-btn' + (viewport === v.key ? ' on' : '')}
                onClick={() => setViewport(v.key)}
              >
                {v.label}
              </button>
            ))}
          </div>

          {/* The presentation variants. Only meaningful on the invoice pages,
              but harmless elsewhere, and hiding them per-route would make the
              pill's contents shift underfoot mid-walkthrough. */}
          {REVIEW_VARIANTS.map(v => (
            <div key={v.key}>
              <div className="rf-group-label" style={{ marginTop: 12 }}>{v.label}</div>
              <div className={'rf-seg' + ('stack' in v && v.stack ? ' rf-seg-wrap' : '')} role="radiogroup" aria-label={v.label}>
                {v.options.map(o => (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={settings[v.key] === o.value}
                    className={'rf-seg-btn' + (settings[v.key] === o.value ? ' on' : '')}
                    onClick={() => { setReviewSetting(v.key, o.value); if (v.key === 'contractType') setOpen(false); }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          ))}

        </div>
      )}

      <div className="rf-pill-bar">
        <button type="button" className="rf-pill" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          <SlidersIcon />
          Review
        </button>
      </div>
    </>
  );
}

function SlidersIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M2 6h9M15 6h3M2 14h3M9 14h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="13" cy="6" r="2.1" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="7" cy="14" r="2.1" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
