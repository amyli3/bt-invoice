import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PEOPLE, usePaymentAccountViewer, setPaymentAccountViewer } from '../paymentAccounts';
import {
  STANDARD_ROLES, CUSTOM_ROLES, OWNER_ROLE, roleOf, isOwner, roleTitle, emailOf,
  setPaymentAccountRoles, usePaymentAccountRoles,
  usePaymentAccountManagers, setPaymentAccountManagers,
} from '../internalUsers';

/* The Internal Users page and the person modal behind it, as far as this prototype
   needs them: the Role picker, and the payment account permission that sits under
   Financial on the Permissions tab. The other tabs are placeholders. Names, emails
   and roles are made up. */

type Tab = 'Overview' | 'Permissions' | 'Notifications' | 'Messaging' | 'Job Access' | 'Security & Login' | 'Other' | 'Accounting';
const TABS: Tab[] = ['Overview', 'Permissions', 'Notifications', 'Messaging', 'Job Access', 'Security & Login', 'Other', 'Accounting'];

/* What each role can do with payment accounts when nothing has been changed for the
   person. Org owner is fixed. The rest start off, and the admin turns it on per
   person below. */
const ROLE_NOTE: Record<string, string> = {
  'Org owner': 'Access and edit all entities in Buildertrend (including Project Management, Financials, Sales, and company settings)',
};

function RoleSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select className="fi" aria-label="Role" value={value} onChange={e => onChange(e.target.value)} style={{ width: 360 }}>
      <optgroup label="Standard Roles">
        {STANDARD_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
      </optgroup>
      <optgroup label="Custom Roles">
        {CUSTOM_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
      </optgroup>
    </select>
  );
}

function PersonModal({ name, onClose }: { name: string; onClose: () => void }) {
  const person = PEOPLE.find(p => p.name === name)!;
  const savedRole = roleOf(name);
  const managers = usePaymentAccountManagers();
  const [tab, setTab] = useState<Tab>('Permissions');
  const [role, setRole] = useState(savedRole);
  const [manage, setManage] = useState(managers.includes(name));
  const owner = role === OWNER_ROLE;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = () => {
    setPaymentAccountRoles({ [name]: role });
    setPaymentAccountManagers(manage && !owner ? [...new Set([...managers, name])] : managers.filter(m => m !== name));
    onClose();
  };

  return createPortal(
    <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="est-modal bds-scope" role="dialog" aria-label={person.name} style={{ maxWidth: 1180, height: 'min(92vh, 860px)' }}>
        <div className="est-modal-hdr">
          <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--bt-midnight)', margin: 0 }}>{person.name}</h2>
          <button className="est-modal-close" onClick={onClose} aria-label="Close">&times;</button>
        </div>
        <div className="est-modal-body" style={{ background: 'var(--g100)' }}>
          <div style={{ background: '#fff', borderRadius: 8, padding: '16px 20px', marginBottom: 14 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--g800)' }}>{person.name}</div>
            <div style={{ color: 'var(--bt-blue)', fontSize: 14, marginTop: 4 }}>{emailOf(person.name)}</div>
          </div>
          <div role="tablist" style={{ display: 'flex', gap: 22, padding: '4px 20px 0', borderBottom: '1px solid var(--g200)', overflowX: 'auto' }}>
            {TABS.map(t => (
              <button
                key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                style={{
                  background: 'none', border: 0, padding: '10px 0', cursor: 'pointer', font: 'inherit', fontSize: 15, whiteSpace: 'nowrap',
                  color: tab === t ? 'var(--bt-blue)' : 'var(--g600)', fontWeight: tab === t ? 600 : 400,
                  borderBottom: tab === t ? '2px solid var(--bt-blue)' : '2px solid transparent', marginBottom: -1,
                }}
              >{t === 'Job Access' ? 'Job Access (111)' : t}</button>
            ))}
          </div>
          <div style={{ background: '#fff', borderRadius: '0 0 8px 8px', padding: '20px 24px', minHeight: 320 }}>
            {tab === 'Permissions' ? (
              <>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--g800)', marginBottom: 16 }}>Permissions</div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--g700)', marginBottom: 6 }}>Role <span style={{ color: '#d92d20' }}>*</span></label>
                <RoleSelect value={role} onChange={setRole} />
                <div style={{ marginTop: 18, fontSize: 12, fontWeight: 700, color: 'var(--g800)' }}>Role description</div>
                <div style={{ fontSize: 14, color: 'var(--g700)', lineHeight: '22px', marginTop: 4, maxWidth: 760 }}>
                  {ROLE_NOTE[role] ?? `Permissions for ${roleTitle(role)} come from this role. Change a row below to give ${person.name.split(' ')[0]} more or less than the role allows.`}
                </div>

                <div style={{ marginTop: 22, background: 'var(--g50)', borderRadius: 6, padding: '12px 16px', fontSize: 16, fontWeight: 700, color: 'var(--g800)' }}>Financial</div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 20, padding: '16px', borderBottom: '1px solid var(--g200)' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: 'var(--g800)' }}>Payment accounts</div>
                    <div style={{ fontSize: 13, color: 'var(--g600)', marginTop: 2, maxWidth: 520 }}>
                      Choose who can use each payment account on bills
                    </div>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: 'var(--g800)', cursor: owner ? 'default' : 'pointer', flexShrink: 0 }}>
                    <input
                      id="pa-manage" type="checkbox"
                      checked={owner || manage} disabled={owner}
                      onChange={e => setManage(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: 'var(--bt-blue)', margin: 0 }}
                    />
                    <span>{owner ? 'View and edit (included with role)' : 'View and edit'}</span>
                  </label>
                </div>
                <div style={{ padding: '12px 16px', fontSize: 13, color: 'var(--g500)' }}>
                  Other Financial permissions would be listed here.
                </div>
              </>
            ) : (
              <div style={{ color: 'var(--g500)', fontSize: 14, padding: '40px 0', textAlign: 'center' }}>
                {tab} is not part of this prototype.
              </div>
            )}
          </div>
        </div>
        <div className="est-modal-footer" style={{ gap: 8 }}>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-p" onClick={save}>Save</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function InternalUsersPage() {
  usePaymentAccountRoles();
  const managers = usePaymentAccountManagers();
  const viewer = usePaymentAccountViewer();
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div style={{ padding: '24px 32px 40px', background: 'var(--g50)', minHeight: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
        <h1 style={{ fontSize: 30, fontWeight: 700, color: 'var(--bt-midnight)', margin: 0 }}>Internal Users</h1>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button className="btn" type="button" disabled>Invite multiple users</button>
          <button className="btn btn-p" type="button" disabled>+ Internal user</button>
        </div>
      </div>
      <div style={{ background: '#fff', border: '1px solid var(--g200)', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1.1fr 1.6fr 1.2fr', gap: 12, padding: '12px 18px', background: 'var(--g100)', fontSize: 13, fontWeight: 700, color: 'var(--g700)' }}>
          <span>Name</span><span>Role</span><span>Email</span><span>Payment accounts</span>
        </div>
        {PEOPLE.map(p => {
          const owner = isOwner(p.name);
          const can = owner || managers.includes(p.name);
          return (
            <div key={p.name} style={{ display: 'grid', gridTemplateColumns: '1.3fr 1.1fr 1.6fr 1.2fr', gap: 12, padding: '12px 18px', borderTop: '1px solid var(--g200)', fontSize: 14, alignItems: 'center' }}>
              <button
                type="button" onClick={() => setOpen(p.name)}
                style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'var(--bt-blue)' }}
              >{p.name}{p.name === viewer ? ' (you)' : ''}</button>
              <span style={{ color: 'var(--g800)' }}>{roleOf(p.name)}</span>
              <span style={{ color: 'var(--g600)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{emailOf(p.name)}</span>
              <span style={{ color: can ? 'var(--g800)' : 'var(--g500)' }}>{owner ? 'Can manage (role)' : can ? 'Can manage' : 'Cannot manage'}</span>
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 14, fontSize: 13, color: 'var(--g500)' }}>
        This prototype acts as <b style={{ color: 'var(--g700)' }}>{viewer}</b>. Switch who that is with <i>Viewing as</i> on a bill.
        {' '}
        <button
          type="button"
          onClick={() => setPaymentAccountViewer(viewer === 'Amy Li' ? 'John Doe' : 'Amy Li')}
          style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', color: 'var(--bt-blue)' }}
        >Switch to {viewer === 'Amy Li' ? 'John Doe' : 'Amy Li'}</button>
      </div>
      {open && <PersonModal name={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
