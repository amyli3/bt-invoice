import { useSyncExternalStore } from 'react';
import { PEOPLE } from './paymentAccounts';

/* What the Internal Users page adds on top of the people in paymentAccounts: an
   email, a role from the standard and custom role lists, and who may manage the
   payment account list. Saved in the browser like the rest of the prototype. Names
   and emails are made up. */

export const STANDARD_ROLES = [
  'Admin', 'Project manager', 'Field crew', 'Org owner', 'Design coordinator',
  'Purchasing and finance', 'Sales and warranty', 'Bookkeeper', 'Architect', 'Sales rep',
  'Office manager', 'Sales manager', 'Selections coordinator', 'Project estimator',
  'Purchasing coordinator', 'Warranty coordinator',
];
export const CUSTOM_ROLES = ['Online Bill Pay role test'];
export const OWNER_ROLE = 'Org owner';

const EMAILS: Record<string, string> = {
  'Amy Li': 'amy.li@example.com',
  'John Doe': 'john.doe@example.com',
  'Jane Smith': 'jane.smith@example.com',
  'Sam Taylor': 'sam.taylor@example.com',
};
export const emailOf = (name: string) => EMAILS[name] ?? '';

/* paymentAccounts keeps a title per person ("Owner", "Project Manager"). Map it onto
   the role list so each person starts on the right role. */
const startingRole = (name: string): string => {
  const p = PEOPLE.find(x => x.name === name);
  if (!p) return '';
  if (p.owner) return OWNER_ROLE;
  return STANDARD_ROLES.find(r => r.toLowerCase() === p.title.toLowerCase()) ?? p.title;
};

const ROLES_KEY = 'bt-invoice:internal-user-roles';
const MANAGERS_KEY = 'bt-invoice:payment-account-managers';

function loadRoles(): Record<string, string> {
  const base: Record<string, string> = Object.fromEntries(PEOPLE.map(p => [p.name, startingRole(p.name)]));
  try {
    const parsed = JSON.parse(window.localStorage.getItem(ROLES_KEY) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) if (k in base && typeof v === 'string') base[k] = v;
    }
  } catch { /* storage unavailable */ }
  return base;
}
function loadManagers(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(MANAGERS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}

let roles = loadRoles();
let managers = loadManagers();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const roleOf = (name: string) => roles[name] ?? startingRole(name);
export const isOwner = (name: string) => roleOf(name) === OWNER_ROLE;
/* How a role reads next to a name: Org owner shortens to Owner, the rest as is. */
export const roleTitle = (role: string) => (role === OWNER_ROLE ? 'Owner' : role);

export function setPaymentAccountRoles(next: Record<string, string>) {
  roles = { ...roles, ...next };
  try { window.localStorage.setItem(ROLES_KEY, JSON.stringify(roles)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}
export function setPaymentAccountManagers(next: string[]) {
  managers = next;
  try { window.localStorage.setItem(MANAGERS_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}
export function usePaymentAccountRoles(): Record<string, string> { return useSyncExternalStore(subscribe, () => roles); }
export function usePaymentAccountManagers(): string[] { return useSyncExternalStore(subscribe, () => managers); }
