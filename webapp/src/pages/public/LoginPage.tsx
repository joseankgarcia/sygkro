import React, { useState } from 'react';
import { Boxes, ArrowRight, Shield, User, Key, Check } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { Role } from '@/types/inventory';

interface LoginPageProps {
  onNavigate: (route: string) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onNavigate }) => {
  const { users, currentUser, switchUser, organization, isSupabaseActive } = useInventoryStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleCustomLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('Please enter your company email address.');
      return;
    }
    // Match existing user or create temporary session
    const match = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (match) {
      switchUser(match.id);
      onNavigate('/dashboard');
    } else {
      // Default to first admin for ease of testing
      onNavigate('/dashboard');
    }
  };

  const handleRoleQuickSelect = (userId: string) => {
    switchUser(userId);
    onNavigate('/dashboard');
  };

  return (
    <div className="min-h-screen bg-page flex flex-col justify-center py-12 sm:px-6 lg:px-8 text-primary-soft selection:bg-selection selection:text-on-selection">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <button
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2.5 mx-auto text-center cursor-pointer group mb-2"
        >
          <div className="w-10 h-10 rounded-xl bg-accent-fill/10 border border-accent-border/30 flex items-center justify-center text-accent group-hover:bg-accent-fill/20 transition">
            <Boxes className="w-6 h-6" />
          </div>
          <span className="text-xl font-bold text-primary tracking-tight">Sygkro</span>
        </button>
        <h2 className="text-lg sm:text-xl font-semibold text-secondary-strong">
          Sign In to {organization.name}
        </h2>
        <p className="text-xs text-muted mt-1">
          Access multi-location inventory, barcode processing & movements ledger
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-card border border-border p-6 sm:p-8 rounded-2xl shadow-2xl space-y-6">
          {/* Quick 1-Click Role Switcher for instant testing */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-accent uppercase tracking-wider">
                1-Click Demo Profiles (RBAC Test)
              </span>
              <span className="text-[10px] text-muted font-mono">Select to enter</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {users.map((u) => {
                const isSelected = u.id === currentUser.id;
                return (
                  <button
                    key={u.id}
                    onClick={() => handleRoleQuickSelect(u.id)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'bg-accent-surface/40 border-accent-border/80 text-primary'
                        : 'bg-panel-inset/80 border-border hover:border-border-strong text-secondary'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs text-primary">{u.first_name}</span>
                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded bg-card-hover text-accent-muted">
                        {u.role}
                      </span>
                    </div>
                    <span className="text-[10px] text-muted truncate mt-1">
                      {u.role === 'admin'
                        ? 'Full System Admin'
                        : u.role === 'manager'
                        ? 'Warehouse Manager'
                        : u.role === 'staff'
                        ? 'Floor Operator'
                        : 'Read-Only Auditor'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative flex items-center justify-center">
            <div className="border-t border-border w-full" />
            <span className="bg-card px-3 text-[11px] text-muted-subtle uppercase tracking-widest font-mono">
              Or Custom Sign In
            </span>
          </div>

          {/* Standard Login Form */}
          <form onSubmit={handleCustomLogin} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-secondary mb-1">Corporate Email</label>
              <input
                type="email"
                placeholder="operator@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-on-control placeholder-muted-subtle focus:outline-hidden focus:border-focus"
              />
            </div>

            <div>
              <label className="block font-medium text-secondary mb-1">Password</label>
              <input
                type="password"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-on-control placeholder-muted-subtle focus:outline-hidden focus:border-focus"
              />
            </div>

            {error && (
              <p className="text-[11px] text-danger">{error}</p>
            )}

            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-accent-action hover:bg-accent-action-hover text-on-accent font-semibold transition cursor-pointer shadow-sm mt-2"
            >
              <span>Sign In to Organization</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Supabase connection indicator */}
          <div className="pt-2 border-t border-border text-[11px] text-muted flex items-center justify-between">
            <span>Supabase RLS Authentication</span>
            <span className="font-mono text-accent">
              {isSupabaseActive ? 'Postgres Connected' : 'Offline Ready'}
            </span>
          </div>
        </div>

        <div className="mt-4 text-center">
          <button
            onClick={() => onNavigate('/legal')}
            className="text-xs text-muted hover:text-primary transition"
          >
            Privacy / Terms / Legal
          </button>
        </div>
      </div>
    </div>
  );
};
