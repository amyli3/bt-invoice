import { useEffect, useState } from 'react';

/**
 * reviewSettings — presentation variants a reviewer can flip from the Review
 * pill while looking at a page, rather than from a control on the page itself.
 *
 * These are not builder settings. They are the "show me the other version"
 * switches used to walk stakeholders through a comparison: which contract the
 * invoice bills under, and where change orders sit. Putting them on the page
 * would mean shipping a control that no builder should ever see, and putting
 * them in each component's own state would mean they reset whenever the
 * Review frame remounts the app in a device iframe.
 *
 * Persisted in localStorage and mirrored over the `storage` event so the
 * copy of the app running inside the Tablet/Phone iframe follows the same
 * switches as the pill outside it. Same origin, so both see the same key.
 * A custom event covers same-document updates, which `storage` does not fire
 * for. Reads are wrapped because storage access itself can throw in a private
 * window or with site data blocked.
 */

export type ContractType = 'open-book' | 'fixed-price';
export type ViewerRole = 'pm' | 'bookkeeper';
export type AiEntry = 'cell' | 'compare' | 'view' | 'floating' | 'bar';
export type InsightEntry = 'flyout' | 'strip' | 'summary' | 'sentence' | 'button';
export type EntityLayout = 'modal' | 'beside' | 'floating';
export type AutoHighlight = 'off' | 'rows' | 'cells';
export type CoLayout = 'inline' | 'ownGrid';
export type HiddenLinesLayout = 'oneLine' | 'totals' | 'summary';

export interface ReviewSettings {
  contractType: ContractType;
  // Who is looking at the budget. Decides which three questions the assistant suggests.
  viewerRole: ViewerRole;
  // Which AI entry point the budget page shows.
  aiEntry: AiEntry;
  // How the budget page surfaces high level insights.
  insightEntry: InsightEntry;
  // Whether the grid highlights on its own when the agent answers.
  autoHighlight: AutoHighlight;
  // Where a record (CO, selection, PO, bill, invoice, allowance) opens from the agent.
  entityLayout: EntityLayout;
  coLayout: CoLayout;
  // How the client preview reads with "Hide line items" on.
  hiddenLinesLayout: HiddenLinesLayout;
}

const DEFAULTS: ReviewSettings = {
  // Fixed price is the first view; open book sits behind the Review panel's Contract toggle.
  contractType: 'fixed-price',
  viewerRole: 'pm',
  aiEntry: 'cell',
  insightEntry: 'strip',
  autoHighlight: 'off',
  entityLayout: 'beside',
  coLayout: 'inline',
  hiddenLinesLayout: 'oneLine',
};

const KEY = 'bt-review-settings';
const EVENT = 'bt-review-settings-change';

function read(): ReviewSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const saved = JSON.parse(raw) as Partial<ReviewSettings>;
    // The edge tab option was removed; a saved 'tab' falls back to the strip.
    if ((saved.insightEntry as string) === 'tab') saved.insightEntry = 'strip';
    // Auto highlight was tried during review and left on in some browsers. Reset it to Off once, so answers only highlight when asked or clicked.
    if (!localStorage.getItem('bt-ah-reset-1')) {
      delete saved.autoHighlight;
      localStorage.setItem('bt-ah-reset-1', '1');
      localStorage.setItem(KEY, JSON.stringify(saved));
    }
    // Records now open beside the agent by default. Clear an older saved choice once.
    if (!localStorage.getItem('bt-el-reset-1')) {
      delete saved.entityLayout;
      localStorage.setItem('bt-el-reset-1', '1');
      localStorage.setItem(KEY, JSON.stringify(saved));
    }
    return { ...DEFAULTS, ...saved };
  } catch {
    return DEFAULTS;
  }
}

export function setReviewSetting<K extends keyof ReviewSettings>(key: K, value: ReviewSettings[K]) {
  const next = { ...read(), [key]: value };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Non-persistent is still usable for this session's listeners.
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
}

/** Subscribes to the settings, in this document and in the device iframe. */
export function useReviewSettings(): ReviewSettings {
  const [settings, setSettings] = useState<ReviewSettings>(read);
  useEffect(() => {
    const onLocal = () => setSettings(read());
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setSettings(read()); };
    window.addEventListener(EVENT, onLocal);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EVENT, onLocal);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return settings;
}
