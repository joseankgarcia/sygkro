import React, { useState } from 'react';
import {
  Settings,
  Database,
  Smartphone,
  RotateCcw,
  CheckCircle2,
  Building2,
  Globe,
  Code2,
  Terminal,
  Save,
  AlertCircle,
  Copy,
  Check,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface SettingsPageProps {
  onNavigate: (route: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onNavigate }) => {
  const {
    organization,
    updateOrganization,
    isSupabaseActive,
    resetToSeedData,
    currentUser,
  } = useInventoryStore();

  const [orgName, setOrgName] = useState(organization.name);
  const [orgSlug, setOrgSlug] = useState(organization.slug);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);

  const handleSaveOrg = (e: React.FormEvent) => {
    e.preventDefault();
    updateOrganization({ name: orgName.trim(), slug: orgSlug.trim() });
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2000);
  };

  const handleResetData = () => {
    resetToSeedData();
    setResetConfirm(false);
    alert('System data reset to initial demonstration dataset.');
  };

  const capacitorCmd = `npm run build
npx cap init "Sygkro" "com.stockflow.inventory"
npx cap add android
npx cap sync
npx cap open android`;

  const copyCapacitorCommands = () => {
    navigator.clipboard.writeText(capacitorCmd);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight flex items-center gap-2">
            <Settings className="w-6 h-6 text-accent" />
            System & Deployment Settings
          </h1>
          <p className="text-muted mt-0.5">
            Organization identity, Supabase PostgreSQL configuration, Android APK build guide & PWA settings
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Organization Identity */}
        <div className="p-5 rounded-xl bg-card border border-border space-y-4">
          <div className="flex items-center gap-2 border-b border-border pb-3">
            <Building2 className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-primary">Organization Profile</h2>
          </div>

          <form onSubmit={handleSaveOrg} className="space-y-3">
            <div>
              <label className="block font-medium text-secondary mb-1">Company / Facility Name</label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-on-control"
                required
              />
            </div>

            <div>
              <label className="block font-medium text-secondary mb-1">Workspace Identifier (Slug)</label>
              <input
                type="text"
                value={orgSlug}
                onChange={(e) => setOrgSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-accent-muted font-mono"
                required
              />
            </div>

            {saveSuccess && (
              <div className="p-2.5 bg-success-surface/40 border border-success-border-muted text-success-muted rounded-lg flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-success" />
                <span>Organization settings updated successfully.</span>
              </div>
            )}

            {currentUser.role === 'admin' && (
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent-action hover:bg-accent-action-hover font-semibold text-on-accent transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Save Organization</span>
              </button>
            )}
          </form>
        </div>

        {/* Supabase PostgreSQL Status */}
        <div className="p-5 rounded-xl bg-card border border-border space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-success" />
              <h2 className="text-sm font-semibold text-primary">Supabase PostgreSQL Architecture</h2>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                isSupabaseActive
                  ? 'bg-success-fill/20 text-success-muted border border-success-border/40'
                  : 'bg-info-fill/20 text-info-muted border border-info-border/40'
              }`}
            >
              {isSupabaseActive ? 'CONNECTED' : 'STANDALONE / LOCAL PROXY'}
            </span>
          </div>

          <div className="space-y-2 text-secondary">
            <p>
              Sygkro comes with a production schema migration located in:
            </p>
            <code className="block p-2 rounded bg-panel-inset text-accent-muted font-mono text-[11px] border border-border">
              /supabase/migrations/20260923000000_initial_schema.sql
            </code>
            <p className="text-[11px] text-muted">
              Features Row Level Security (RLS) policies, foreign key cascades, automatic timestamps, and audit logging triggers.
            </p>
          </div>

          <div className="p-3 bg-panel-inset rounded-lg border border-border">
            <span className="text-primary font-medium block mb-1">Connecting Live Supabase:</span>
            <p className="text-muted text-[11px]">
              Set <code className="text-accent">VITE_SUPABASE_URL</code> and <code className="text-accent">VITE_SUPABASE_ANON_KEY</code> in environment variables to link your remote PostgreSQL instance.
            </p>
          </div>
        </div>

        {/* Mobile APK & Capacitor Distribution Guide */}
        <div className="p-5 rounded-xl bg-card border border-border space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold text-primary">
                Android APK Distribution (Capacitor & PWA)
              </h2>
            </div>
            <button
              onClick={copyCapacitorCommands}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-control hover:bg-control-hover text-secondary border border-border-strong transition"
            >
              {copiedCmd ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCmd ? 'Copied' : 'Copy Commands'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <p className="text-secondary">
                Sygkro includes <code className="text-accent-muted">capacitor.config.json</code> and full Progressive Web App support for running as a native Android APK with direct camera barcode scanning.
              </p>
              <div className="p-3 bg-panel-inset rounded-lg border border-border space-y-1.5 text-muted text-[11px]">
                <p>✓ Native display mode (no browser address bar)</p>
                <p>✓ Offline caching via Service Worker</p>
                <p>✓ Device camera access for continuous 1D/2D scanning</p>
                <p>✓ Android Package ID: <span className="font-mono text-accent-muted">com.stockflow.inventory</span></p>
              </div>
            </div>

            <div>
              <span className="font-semibold text-secondary block mb-1">Terminal Build Sequence:</span>
              <pre className="p-3 rounded-lg bg-panel-inset text-accent-muted font-mono text-[11px] border border-border overflow-x-auto leading-relaxed">
{capacitorCmd}
              </pre>
            </div>
          </div>
        </div>

        {/* Factory Reset Demonstration Data */}
        {currentUser.role === 'admin' && (
          <div className="p-5 rounded-xl bg-danger-surface/20 border border-danger-border-subtle/40 space-y-3 lg:col-span-2">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-danger" />
              <h2 className="text-sm font-semibold text-primary">Reset Demo Inventory Dataset</h2>
            </div>
            <p className="text-muted">
              Reset all inventory products, ledger transactions, warehouse facilities, and categories back to the initial factory seed dataset. Use this to restart demonstrations or test imports.
            </p>

            {resetConfirm ? (
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={handleResetData}
                  className="px-4 py-2 rounded-lg bg-danger-action hover:bg-danger-action-hover font-semibold text-on-danger transition"
                >
                  Yes, Reset Everything
                </button>
                <button
                  onClick={() => setResetConfirm(false)}
                  className="px-3 py-2 rounded-lg bg-control text-secondary"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setResetConfirm(true)}
                className="px-3.5 py-1.5 rounded-lg bg-danger-surface border border-danger-border-muted text-danger-muted hover:bg-danger-surface-strong/60 font-medium transition cursor-pointer"
              >
                Reset to Seed Data
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
