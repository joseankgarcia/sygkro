import React, { useState } from 'react';
import { Users, UserPlus, Shield, Check, X, AlertCircle } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { Role } from '@/types/inventory';

interface UsersPageProps {
  onNavigate: (route: string) => void;
}

export const UsersPage: React.FC<UsersPageProps> = ({ onNavigate }) => {
  const { users, currentUser, switchUser, updateUserRole, organization } = useInventoryStore();

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('staff');
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !inviteName.trim()) return;

    // Simulate enterprise invitation
    setInviteSuccess(`Invitation dispatched to ${inviteEmail} with role "${inviteRole}".`);
    setTimeout(() => {
      setInviteModalOpen(false);
      setInviteSuccess(null);
      setInviteEmail('');
      setInviteName('');
    }, 1500);
  };

  const getRoleColor = (role: Role) => {
    switch (role) {
      case 'admin':
        return 'bg-purple-500/15 text-purple-300 border-purple-500/30';
      case 'manager':
        return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
      case 'staff':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      case 'viewer':
        return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <Users className="w-6 h-6 text-cyan-400" />
            Enterprise Role-Based Access Control (RBAC)
          </h1>
          <p className="text-slate-400 mt-0.5">
            Manage organization members, assign operational roles, and enforce security boundaries
          </p>
        </div>

        <button
          onClick={() => setInviteModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium transition cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Invite Team Member</span>
        </button>
      </div>

      {/* Role explanation cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-900 border border-purple-500/30">
          <span className="font-bold text-purple-400 uppercase tracking-wider text-[11px] block">Admin</span>
          <p className="text-slate-300 mt-1">Full system control, user access, security audit logs, database configuration.</p>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-900 border border-blue-500/30">
          <span className="font-bold text-blue-400 uppercase tracking-wider text-[11px] block">Manager</span>
          <p className="text-slate-300 mt-1">Create/edit products, conduct stock transfers, approve physical counts & adjustments.</p>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-900 border border-emerald-500/30">
          <span className="font-bold text-emerald-400 uppercase tracking-wider text-[11px] block">Staff / Operator</span>
          <p className="text-slate-300 mt-1">Barcode scanning, stock-in receiving, dispatch stock-out, internal transfers.</p>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-700">
          <span className="font-bold text-slate-400 uppercase tracking-wider text-[11px] block">Viewer</span>
          <p className="text-slate-400 mt-1">Read-only visibility for reporting, external auditors, or executive summaries.</p>
        </div>
      </div>

      {/* Users table */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-medium">
                <th className="p-3">User Profile</th>
                <th className="p-3">Email Address</th>
                <th className="p-3">Assigned Role</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Session Switch / Test</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {users.map((u) => {
                const isCurrent = u.id === currentUser.id;
                return (
                  <tr key={u.id} className="hover:bg-slate-800/40 transition">
                    <td className="p-3 flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 text-cyan-300 font-bold flex items-center justify-center">
                        {u.first_name[0]}
                      </div>
                      <div>
                        <span className="font-semibold text-white">
                          {u.first_name} {u.last_name}
                        </span>
                        {isCurrent && (
                          <span className="ml-2 text-[10px] text-cyan-400 font-mono bg-cyan-950 px-1.5 py-0.2 rounded border border-cyan-800">
                            YOU (Active)
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="p-3 text-slate-300 font-mono">{u.email}</td>

                    <td className="p-3">
                      {currentUser.role === 'admin' ? (
                        <select
                          value={u.role}
                          onChange={(e) => updateUserRole(u.id, e.target.value as Role)}
                          className="rounded bg-slate-950 border border-slate-800 px-2 py-1 text-slate-200 uppercase font-mono text-[11px]"
                        >
                          <option value="admin">ADMIN</option>
                          <option value="manager">MANAGER</option>
                          <option value="staff">STAFF</option>
                          <option value="viewer">VIEWER</option>
                        </select>
                      ) : (
                        <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono font-medium border ${getRoleColor(u.role)}`}>
                          {u.role}
                        </span>
                      )}
                    </td>

                    <td className="p-3">
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        Active
                      </span>
                    </td>

                    <td className="p-3 text-right">
                      {!isCurrent ? (
                        <button
                          onClick={() => switchUser(u.id)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-400 border border-slate-700 text-[11px] font-medium transition cursor-pointer"
                        >
                          Switch to this User
                        </button>
                      ) : (
                        <span className="text-slate-500 text-[11px]">Currently logged in</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invite Modal */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-2xl text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white">Invite User to {organization.name}</h3>
              <button onClick={() => setInviteModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleInvite} className="mt-4 space-y-3">
              <div>
                <label className="block font-medium text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  placeholder="e.g. Jordan Miller"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">Email Address</label>
                <input
                  type="email"
                  placeholder="name@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">Assign Role</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as Role)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                >
                  <option value="staff">Staff (Stock In/Out & Barcode Scanning)</option>
                  <option value="manager">Manager (Transfers & Product Management)</option>
                  <option value="viewer">Viewer (Read-Only Access)</option>
                  <option value="admin">Admin (Full System Privilege)</option>
                </select>
              </div>

              {inviteSuccess && (
                <div className="p-3 bg-emerald-950/40 border border-emerald-800 text-emerald-300 rounded-lg flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>{inviteSuccess}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 font-semibold text-white"
                >
                  Send Invite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
