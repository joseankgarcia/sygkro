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
npx cap init "StockFlow" "com.stockflow.inventory"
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <Settings className="w-6 h-6 text-cyan-400" />
            System & Deployment Settings
          </h1>
          <p className="text-slate-400 mt-0.5">
            Organization identity, Supabase PostgreSQL configuration, Android APK build guide & PWA settings
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Organization Identity */}
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <Building2 className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">Organization Profile</h2>
          </div>

          <form onSubmit={handleSaveOrg} className="space-y-3">
            <div>
              <label className="block font-medium text-slate-300 mb-1">Company / Facility Name</label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-white"
                required
              />
            </div>

            <div>
              <label className="block font-medium text-slate-300 mb-1">Workspace Identifier (Slug)</label>
              <input
                type="text"
                value={orgSlug}
                onChange={(e) => setOrgSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-cyan-300 font-mono"
                required
              />
            </div>

            {saveSuccess && (
              <div className="p-2.5 bg-emerald-950/40 border border-emerald-800 text-emerald-300 rounded-lg flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Organization settings updated successfully.</span>
              </div>
            )}

            {currentUser.role === 'admin' && (
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 font-semibold text-white transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Save Organization</span>
              </button>
            )}
          </form>
        </div>

        {/* Supabase PostgreSQL Status */}
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">Supabase PostgreSQL Architecture</h2>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                isSupabaseActive
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
              }`}
            >
              {isSupabaseActive ? 'CONNECTED' : 'STANDALONE / LOCAL PROXY'}
            </span>
          </div>

          <div className="space-y-2 text-slate-300">
            <p>
              StockFlow comes with a production schema migration located in:
            </p>
            <code className="block p-2 rounded bg-slate-950 text-cyan-300 font-mono text-[11px] border border-slate-800">
              /supabase/migrations/20260923000000_initial_schema.sql
            </code>
            <p className="text-[11px] text-slate-400">
              Features Row Level Security (RLS) policies, foreign key cascades, automatic timestamps, and audit logging triggers.
            </p>
          </div>

          <div className="p-3 bg-slate-950 rounded-lg border border-slate-800">
            <span className="text-white font-medium block mb-1">Connecting Live Supabase:</span>
            <p className="text-slate-400 text-[11px]">
              Set <code className="text-cyan-400">VITE_SUPABASE_URL</code> and <code className="text-cyan-400">VITE_SUPABASE_ANON_KEY</code> in environment variables to link your remote PostgreSQL instance.
            </p>
          </div>
        </div>

        {/* Mobile APK & Capacitor Distribution Guide */}
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">
                Android APK Distribution (Capacitor & PWA)
              </h2>
            </div>
            <button
              onClick={copyCapacitorCommands}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
            >
              {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCmd ? 'Copied' : 'Copy Commands'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <p className="text-slate-300">
                StockFlow includes <code className="text-cyan-300">capacitor.config.json</code> and full Progressive Web App support for running as a native Android APK with direct camera barcode scanning.
              </p>
              <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 space-y-1.5 text-slate-400 text-[11px]">
                <p>✓ Native display mode (no browser address bar)</p>
                <p>✓ Offline caching via Service Worker</p>
                <p>✓ Device camera access for continuous 1D/2D scanning</p>
                <p>✓ Android Package ID: <span className="font-mono text-cyan-300">com.stockflow.inventory</span></p>
              </div>
            </div>

            <div>
              <span className="font-semibold text-slate-300 block mb-1">Terminal Build Sequence:</span>
              <pre className="p-3 rounded-lg bg-slate-950 text-cyan-300 font-mono text-[11px] border border-slate-800 overflow-x-auto leading-relaxed">
{capacitorCmd}
              </pre>
            </div>
          </div>
        </div>

        {/* Factory Reset Demonstration Data */}
        {currentUser.role === 'admin' && (
          <div className="p-5 rounded-xl bg-red-950/20 border border-red-900/40 space-y-3 lg:col-span-2">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-red-400" />
              <h2 className="text-sm font-semibold text-white">Reset Demo Inventory Dataset</h2>
            </div>
            <p className="text-slate-400">
              Reset all inventory products, ledger transactions, warehouse facilities, and categories back to the initial factory seed dataset. Use this to restart demonstrations or test imports.
            </p>

            {resetConfirm ? (
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={handleResetData}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 font-semibold text-white transition"
                >
                  Yes, Reset Everything
                </button>
                <button
                  onClick={() => setResetConfirm(false)}
                  className="px-3 py-2 rounded-lg bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setResetConfirm(true)}
                className="px-3.5 py-1.5 rounded-lg bg-red-950 border border-red-800 text-red-300 hover:bg-red-900/60 font-medium transition cursor-pointer"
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
