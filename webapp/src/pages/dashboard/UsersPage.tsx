import React, { useEffect, useRef, useState } from 'react';
import { Users, X } from 'lucide-react';
import { WorkspaceDialog } from '@/components/layout/WorkspaceDialog';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { adminUsers, formatAccountDate, ManagedUser, UserDirectory } from '@/lib/supabase/adminUsers';

interface UsersPageProps { onNavigate: (route: string) => void }
const control = 'app-field max-w-full';

export const UsersPage: React.FC<UsersPageProps> = ({ onNavigate }) => {
  const { currentUser, hasPermission, reloadInventory } = useInventoryStore();
  const canRead = hasPermission('iam.read');
  const canManage = hasPermission('iam.manage');
  const [directory, setDirectory] = useState<UserDirectory | null>(null);
  const [roles, setRoles] = useState<UserDirectory['roles']>([]);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('created_at');
  const [ascending, setAscending] = useState(false);
  const [createdAfter, setCreatedAfter] = useState('');
  const [roleUpdatedAfter, setRoleUpdatedAfter] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDirectory | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const mutation = useRef(false);
  const requestSequence = useRef(0);

  useEffect(() => {
    const sequence = ++requestSequence.current;
    if (!canRead) { setDirectory(null); return; }
    setDirectory(null);
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      void adminUsers({ action: 'list', search, role, status, sort, ascending, createdAfter, roleUpdatedAfter, page })
        .then((data) => { if (sequence === requestSequence.current) { setDirectory(data); setRoles(data.roles); } })
        .catch((error) => { if (sequence === requestSequence.current) setError(error.message); })
        .finally(() => { if (sequence === requestSequence.current) setLoading(false); });
    }, 250);
    return () => { window.clearTimeout(timer); ++requestSequence.current; };
  }, [canRead, currentUser.id, search, role, status, sort, ascending, createdAfter, roleUpdatedAfter, page, revision]);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setDetailError(null);
    if (canRead && selectedId) {
      void adminUsers({ action: 'detail', userId: selectedId })
        .then((data) => { if (!cancelled) setDetail(data); })
        .catch((error) => { if (!cancelled) setDetailError(error.message); });
    }
    return () => { cancelled = true; };
  }, [canRead, currentUser.id, selectedId, revision]);

  const update = async (user: ManagedUser, changes: Record<string, unknown>) => {
    if (!canManage || mutation.current) return;
    mutation.current = true;
    setSaving(true);
    setError(null);
    try {
      await adminUsers({ action: 'update', userId: user.user_id, ...changes });
      if (user.user_id === currentUser.id) await reloadInventory();
      else setRevision((value) => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Account update failed.');
    } finally { mutation.current = false; setSaving(false); }
  };

  if (!canRead) return <div role="alert" className="text-secondary">Access denied. <button className="text-accent" onClick={() => onNavigate('/dashboard')}>Back to dashboard</button></div>;
  const selected = detail?.users[0];
  const pages = Math.max(1, Math.ceil((directory?.total ?? 0) / 25));

  return (
    <div className="space-y-5 text-xs">
      <div className="pb-3 border-b border-border">
        <h1 className="app-page-title flex items-center gap-2"><Users className="w-6 h-6 text-accent" />User Management</h1>
        <p className="app-page-description">Manage application accounts, assigned roles, and account access.</p>
      </div>
      <div className="p-4 app-panel flex flex-wrap gap-3">
        <label className="flex-1 min-w-48 space-y-1"><span className="block text-muted">Search users</span><input className={control + ' w-full'} value={search} placeholder="Name or email" onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></label>
        <label className="space-y-1"><span className="block text-muted">Role</span><select className={control} value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}><option value="">All roles</option>{roles.map((r) => <option key={r.role_code} value={r.role_code}>{r.role_name}</option>)}</select></label>
        <label className="space-y-1"><span className="block text-muted">Account status</span><select className={control} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="active">Active</option><option value="disabled">Disabled</option></select></label>
        <label className="space-y-1"><span className="block text-muted">Sort by</span><select className={control} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="created_at">Created</option><option value="role_updated_at">Role updated</option><option value="display_name">Name</option><option value="email">Email</option><option value="role_code">Role</option><option value="is_active">Status</option></select></label>
        <label className="space-y-1"><span className="block text-muted">Order</span><select className={control} value={String(ascending)} onChange={(e) => { setAscending(e.target.value === 'true'); setPage(1); }}><option value="false">Descending</option><option value="true">Ascending</option></select></label>
        <label className="space-y-1"><span className="block text-muted">Created on or after</span><input type="date" className={control} value={createdAfter} onChange={(e) => { setCreatedAfter(e.target.value); setPage(1); }} /></label>
        <label className="space-y-1"><span className="block text-muted">Role updated on or after</span><input type="date" className={control} value={roleUpdatedAfter} onChange={(e) => { setRoleUpdatedAfter(e.target.value); setPage(1); }} /></label>
      </div>
      {error && <p role="alert" className="p-3 rounded-lg bg-danger-surface text-danger">{error} <button className="underline" onClick={() => setRevision((value) => value + 1)}>Retry loading</button></p>}
      <div className="app-panel overflow-hidden shadow-xs">
        <div className="app-scroll-region overflow-x-auto" role="region" aria-label="User accounts table" tabIndex={0}>
          <table className="app-table min-w-max w-full">
            <thead><tr className="border-b border-border bg-panel-inset/70 text-muted">{['User profile', 'Email', 'Assigned role', 'Status', 'Created', 'Last sign-in', 'Role updated', 'Actions'].map((heading) => <th key={heading} className="p-3 whitespace-nowrap">{heading}</th>)}</tr></thead>
            <tbody className="divide-y divide-border/60">
              {directory?.users.map((user) => <tr key={user.user_id} className="hover:bg-card-hover/40 transition">
                <td className="p-3 text-primary font-semibold"><button className="text-left hover:text-accent" onClick={(event) => { event.currentTarget.focus(); setSelectedId(user.user_id); }}>{user.display_name || 'Unnamed account'}</button>{user.user_id === currentUser.id && <span className="ml-2 text-accent text-[10px]">YOU</span>}</td>
                <td className="p-3 text-secondary font-mono">{user.email || 'Unavailable'}</td>
                <td className="p-3">{canManage ? <select aria-label={'Role for ' + user.display_name} disabled={saving} className={control + ' uppercase'} value={user.role_code} onChange={(e) => void update(user, { role: e.target.value })}>{roles.map((r) => <option key={r.role_code} value={r.role_code}>{r.role_name}</option>)}</select> : <span className="text-secondary uppercase">{user.role_code}</span>}</td>
                <td className={'p-3 ' + (user.is_active ? 'text-success' : 'text-danger')}>{user.is_active ? 'Active' : 'Disabled'}</td>
                <td className="p-3 text-secondary whitespace-nowrap">{formatAccountDate(user.created_at)}</td>
                <td className="p-3 text-secondary whitespace-nowrap">{formatAccountDate(user.last_sign_in_at, user.auth_available ? 'Never' : 'Unavailable')}</td>
                <td className="p-3 text-secondary whitespace-nowrap">{formatAccountDate(user.role_updated_at, 'Never')}</td>
                <td className="p-3 whitespace-nowrap space-x-3"><button className="text-accent" onClick={(event) => { event.currentTarget.focus(); setSelectedId(user.user_id); }}>Details</button>{canManage && <button disabled={saving} className="text-secondary hover:text-primary disabled:opacity-50" onClick={() => void update(user, { isActive: !user.is_active })}>{user.is_active ? 'Disable' : 'Enable'}</button>}</td>
              </tr>)}
            </tbody>

          </table>
        </div>
        {loading && <p role="status" className="p-4 text-muted">Loading users...</p>}
        {!loading && !error && !directory?.users.length && <p className="p-4 text-muted">No users match these filters.</p>}
        <div className="p-3 border-t border-border flex items-center justify-between text-secondary"><span>{directory?.total ?? 0} users · Page {page} of {pages}</span><div className="space-x-3"><button disabled={loading || page <= 1} className="disabled:opacity-40" onClick={() => setPage((value) => value - 1)}>Previous</button><button disabled={loading || page >= pages} className="disabled:opacity-40" onClick={() => setPage((value) => value + 1)}>Next</button></div></div>
      </div>
      {selectedId && (
        <WorkspaceDialog titleId="account-details-title" onClose={() => {
          if (!mutation.current) setSelectedId(null);
        }} className="max-w-2xl p-4 sm:p-5">
          <div className="flex justify-between items-center border-b border-border pb-3"><h2 id="account-details-title" className="app-section-title">Account details</h2><button type="button" className="app-icon-button" disabled={saving} aria-label="Close account details" onClick={() => setSelectedId(null)}><X className="w-5 h-5" /></button></div>
          {detailError && <p role="alert" className="text-danger mt-3">{detailError}</p>}
          {!detail && !detailError && <p role="status" className="mt-3">Loading account details...</p>}
          {selected && <>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4 break-words">{[
              ['Display name', selected.display_name], ['Email', selected.email || 'Unavailable'], ['User ID', selected.user_id],
              ['Assigned role', selected.role_code], ['Status', selected.is_active ? 'Active' : 'Disabled'],
              ['Application account created', formatAccountDate(selected.created_at)], ['Auth account created', formatAccountDate(selected.auth_created_at)],
              ['Last sign-in', formatAccountDate(selected.last_sign_in_at, selected.auth_available ? 'Never' : 'Unavailable')],
              ['Email confirmed', formatAccountDate(selected.email_confirmed_at, selected.auth_available ? 'Never' : 'Unavailable')],
              ['Role last updated', formatAccountDate(selected.role_updated_at, 'Never')], ['Role updated by', selected.role_updated_by || 'Unavailable'],
              ['Account updated', formatAccountDate(selected.updated_at)], ['Updated by', selected.updated_by || 'Unavailable'],
              ['Authentication providers', selected.providers.join(', ') || 'Unavailable'], ['Last activity', 'Unavailable'],
            ].map(([label, value]) => <div key={label}><dt className="text-muted">{label}</dt><dd className="mt-1 text-primary">{value}</dd></div>)}</dl>
            <h3 className="text-sm font-semibold text-primary border-t border-border pt-3">User management history</h3>
            <p className="text-muted mt-1">Latest 50 account changes. Dates use your local timezone.</p>
            {detail.history === null ? <p className="mt-3">History unavailable for your permissions.</p> : !detail.history.length ? <p className="mt-3">No recorded account changes.</p> : <ul className="divide-y divide-border">{detail.history.map((entry) => <li key={entry.audit_id} className="py-3 space-y-1"><p className="text-primary">{entry.operation} · {formatAccountDate(entry.changed_at)}</p><p>Role: {entry.previous_role ?? 'Unavailable'} → {entry.role ?? 'Unavailable'}</p><p>Status: {entry.previous_active === null ? 'Unavailable' : entry.previous_active ? 'Active' : 'Disabled'} → {entry.is_active === null ? 'Unavailable' : entry.is_active ? 'Active' : 'Disabled'}</p><p className="text-muted">Actor: {entry.actor_id || 'Unavailable'}</p></li>)}</ul>}
          </>}
        </WorkspaceDialog>
      )}
    </div>
  );
};
