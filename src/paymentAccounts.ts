import { useMemo, useSyncExternalStore } from 'react';

/* The QuickBooks accounts the Payment Account picker can offer, which of them the
   accounting admin has hidden, and the nickname the admin gave each one. People
   never see a QuickBooks name or card number: an account without a nickname shows
   under a generic name such as "Credit card 1". These account names are made up.

   Shared between Accounting setup (where the admin ticks accounts) and the bill
   and receipt form (where everyone else picks), so it lives outside both. It is
   saved in the browser because the two screens are separate pages in the
   prototype. */

export type PaymentAccount = { name: string; type: 'Credit card' | 'Bank' | 'Other asset' };

export const QBO_PAYMENT_ACCOUNTS: PaymentAccount[] = [
  { name: 'Capital One Spark Business (4821)', type: 'Credit card' },
  { name: 'Chase Ink Business Cash (9937)', type: 'Credit card' },
  { name: 'American Express Gold (1008)', type: 'Credit card' },
  { name: 'Operating Checking (1234)', type: 'Bank' },
];

const KEY = 'bt-invoice:hidden-payment-accounts';
const ALIAS_KEY = 'bt-invoice:payment-account-aliases';
const ACCESS_KEY = 'bt-invoice:payment-account-access';
const VIEWER_KEY = 'bt-invoice:payment-account-viewer';
const MANAGERS_KEY = 'bt-invoice:payment-account-managers';

/* The internal users the access list can name. Owners can always use every
   account, so they are never listed per account and can't be taken off one. */
export type Person = { name: string; role: string; email: string };

/* The roles on the Internal Users page, in the order its Role picker lists them.
   The standard ones first, then any the company made itself. Only Org owner has
   built-in access to every payment account. */
export const STANDARD_ROLES = [
  'Admin', 'Project manager', 'Field crew', 'Org owner', 'Design coordinator',
  'Purchasing and finance', 'Sales and warranty', 'Bookkeeper', 'Architect', 'Sales rep',
  'Office manager', 'Sales manager', 'Selections coordinator', 'Project estimator',
  'Purchasing coordinator', 'Warranty coordinator',
];
export const CUSTOM_ROLES = ['Online Bill Pay role test'];
export const OWNER_ROLE = 'Org owner';

export const PEOPLE: Person[] = [
  { name: 'Amy Li', role: 'Org owner', email: 'amy.li@example.com' },
  { name: 'John Doe', role: 'Project manager', email: 'john.doe@example.com' },
  { name: 'Jane Smith', role: 'Project manager', email: 'jane.smith@example.com' },
  { name: 'Sam Taylor', role: 'Bookkeeper', email: 'sam.taylor@example.com' },
];

/* Role each person holds right now. Changing it on the Internal Users page is saved
   here, so "owner" always follows the role. */
const ROLES_KEY = 'bt-invoice:payment-account-roles';
function loadRoles(): Record<string, string> {
  const base: Record<string, string> = Object.fromEntries(PEOPLE.map(p => [p.name, p.role]));
  try {
    const raw = window.localStorage.getItem(ROLES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) if (k in base && typeof v === 'string') base[k] = v;
    }
  } catch { /* storage unavailable */ }
  return base;
}
let roles: Record<string, string> = loadRoles();

export const roleOf = (name: string) => roles[name] ?? PEOPLE.find(p => p.name === name)?.role ?? '';
export const isOwner = (name: string) => roleOf(name) === OWNER_ROLE;

/* How a role reads next to a name: Org owner shortens to Owner, the rest as is. */
export const roleTitle = (role: string) => (role === OWNER_ROLE ? 'Owner' : role);

/* How a person reads wherever they are listed: their name and their role. */
export const personLabel = (p: Person) => `${p.name} (${roleTitle(roleOf(p.name))})`;

/* QuickBooks account name -> the people (besides owners) who can use it. An
   account with no entry here can be used by everyone, which is how it works today. */
export type AccessMap = Record<string, string[]>;

function loadAccess(): AccessMap {
  try {
    const raw = window.localStorage.getItem(ACCESS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: AccessMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === 'string');
    }
    return out;
  } catch {
    return {};
  }
}

function loadViewer(): string {
  try {
    const v = window.localStorage.getItem(VIEWER_KEY);
    return v && PEOPLE.some(p => p.name === v) ? v : PEOPLE[0].name;
  } catch {
    return PEOPLE[0].name;
  }
}

function load(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/* QuickBooks account name -> the alias people see instead of it. An account with
   no alias is shown under its QuickBooks name. */
export type AliasMap = Record<string, string>;

/* Dummy nicknames so the prototype opens with something to look at. They apply
   only until someone saves: once the admin presses Save, whatever they saved
   (even nothing) replaces these. */
const SAMPLE_NICKNAMES: AliasMap = {
  'Capital One Spark Business (4821)': 'Office card',
  'Chase Ink Business Cash (9937)': 'Fuel card',
  'American Express Gold (1008)': 'Materials card',
  'Operating Checking (1234)': 'Main account',
};

function loadAliases(): AliasMap {
  try {
    const raw = window.localStorage.getItem(ALIAS_KEY);
    if (raw === null) return { ...SAMPLE_NICKNAMES };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: AliasMap = {};
    for (const [k, v] of Object.entries(parsed)) if (typeof v === 'string' && v.trim()) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

/* Who besides owners may change the payment account list: nicknames, which accounts
   show, and who can use each one. Set on the person's Permissions tab. Owners always
   can, so they are never listed. */
function loadManagers(): string[] {
  try {
    const raw = window.localStorage.getItem(MANAGERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

let managers: string[] = loadManagers();
let hidden: string[] = load();
let aliases: AliasMap = loadAliases();
let access: AccessMap = loadAccess();
let viewer: string = loadViewer();
const listeners = new Set<() => void>();

export function setHiddenPaymentAccounts(next: string[]) {
  hidden = next;
  try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}

export function setPaymentAccountAliases(next: AliasMap) {
  const clean: AliasMap = {};
  for (const [k, v] of Object.entries(next)) if (v.trim()) clean[k] = v.trim();
  aliases = clean;
  try { window.localStorage.setItem(ALIAS_KEY, JSON.stringify(clean)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}

export function setPaymentAccountAccess(next: AccessMap) {
  access = next;
  try { window.localStorage.setItem(ACCESS_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}

/* Who the prototype is acting as, so one screen can show what each person gets. */
export function setPaymentAccountViewer(name: string) {
  viewer = name;
  try { window.localStorage.setItem(VIEWER_KEY, name); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}

export function setPaymentAccountRoles(next: Record<string, string>) {
  roles = { ...roles, ...next };
  try { window.localStorage.setItem(ROLES_KEY, JSON.stringify(roles)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}

export function usePaymentAccountRoles(): Record<string, string> {
  return useSyncExternalStore(subscribe, () => roles);
}

export function setPaymentAccountManagers(next: string[]) {
  managers = next;
  try { window.localStorage.setItem(MANAGERS_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}

/* What each account is used for: receipts, offline payments, or both. Starts from the
   account type (cards for receipts, banks for offline payments) until the admin picks. */
export type UsedFor = 'Receipt' | 'Offline payment';
export const USED_FOR_OPTIONS: UsedFor[] = ['Receipt', 'Offline payment'];
const USED_FOR_KEY = 'bt-invoice:payment-account-used-for';
export const defaultUsedFor = (a: PaymentAccount): UsedFor[] => a.type === 'Credit card' ? ['Receipt'] : ['Offline payment'];
export const usedForLabel = (v: UsedFor[]) => USED_FOR_OPTIONS.filter(o => v.includes(o)).join(', ');
function loadUsedFor(): Record<string, UsedFor[]> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(USED_FOR_KEY) || '{}');
    const out: Record<string, UsedFor[]> = {};
    if (parsed && typeof parsed === 'object') for (const [k, v] of Object.entries(parsed)) {
      const list = Array.isArray(v) ? v : v === 'Receipt and offline payment' ? USED_FOR_OPTIONS : [v];
      const clean = USED_FOR_OPTIONS.filter(o => list.includes(o));
      if (clean.length) out[k] = clean;
    }
    return out;
  } catch { return {}; }
}
let usedFor: Record<string, UsedFor[]> = loadUsedFor();
export function setPaymentAccountUsedFor(next: Record<string, UsedFor[]>) {
  usedFor = next;
  try { window.localStorage.setItem(USED_FOR_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}
export function usePaymentAccountUsedFor(): Record<string, UsedFor[]> {
  return useSyncExternalStore(subscribe, () => usedFor);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};

export function useHiddenPaymentAccounts(): string[] {
  return useSyncExternalStore(subscribe, () => hidden);
}

export function usePaymentAccountAccess(): AccessMap {
  return useSyncExternalStore(subscribe, () => access);
}

export function usePaymentAccountManagers(): string[] {
  return useSyncExternalStore(subscribe, () => managers);
}

/* Owners can always manage the list. Anyone else needs the permission. */
export function canManagePaymentAccounts(personName: string, list: string[]): boolean {
  return isOwner(personName) || list.includes(personName);
}

/* What a card reads as to someone who may look but not change: the last four digits
   are hidden. */
export const maskCardDigits = (accountName: string) => accountName.replace(/\(\d{4}\)/, '(****)');

export function usePaymentAccountViewer(): string {
  return useSyncExternalStore(subscribe, () => viewer);
}

/* Owners can use every account. Everyone else can use an account that has no
   access list, or one that names them. */
export function canUseAccount(accountName: string, personName: string, map: AccessMap): boolean {
  if (isOwner(personName)) return true;
  const list = map[accountName];
  return !list || list.includes(personName);
}

export function usePaymentAccountAliases(): AliasMap {
  return useSyncExternalStore(subscribe, () => aliases);
}

/* The name an account shows under until the admin gives it a nickname: its type and
   its place in the list, never anything from QuickBooks. The number follows the
   QuickBooks list, so naming one account doesn't renumber the others. */
const GENERIC: Record<PaymentAccount['type'], string> = {
  'Credit card': 'Credit card',
  'Bank': 'Bank account',
  'Other asset': 'Other account',
};
export function genericAccountName(accountName: string): string {
  const account = QBO_PAYMENT_ACCOUNTS.find(a => a.name === accountName);
  if (!account) return 'Payment account';
  const sameType = QBO_PAYMENT_ACCOUNTS.filter(a => a.type === account.type);
  return `${GENERIC[account.type]} ${sameType.indexOf(account) + 1}`;
}

/* What an account reads as to anyone but the admin: its nickname, else its generic
   name. */
export const accountDisplayName = (accountName: string, _nicknames?: AliasMap) => accountName;

/* One entry in the receipt picker: the QuickBooks name is what gets saved, the
   label is what people read. */
export type PaymentAccountOption = { name: string; label: string };

/* What the receipt picker offers the person using it: every account that is not
   hidden and that the person may use. One with no nickname shows under its generic
   name, because its QuickBooks name can carry the card's last four digits. */
export function usePaymentAccountOptions(): PaymentAccountOption[] {
  const hiddenNow = useHiddenPaymentAccounts();
  const aliasesNow = usePaymentAccountAliases();
  const accessNow = usePaymentAccountAccess();
  const viewerNow = usePaymentAccountViewer();
  const rolesNow = usePaymentAccountRoles();
  return useMemo(
    () => QBO_PAYMENT_ACCOUNTS
      .filter(a => !hiddenNow.includes(a.name) && canUseAccount(a.name, viewerNow, accessNow))
      .map(a => ({ name: a.name, label: accountDisplayName(a.name, aliasesNow) })),
    [hiddenNow, aliasesNow, accessNow, viewerNow, rolesNow],
  );
}
