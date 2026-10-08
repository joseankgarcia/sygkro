import React from 'react';
import { ShieldCheck, ArrowLeft, Lock, FileText } from 'lucide-react';

interface LegalPageProps {
  type: 'privacy' | 'terms' | 'security';
  onNavigate: (route: string) => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({ type, onNavigate }) => {
  return (
    <div className="min-h-screen bg-page text-primary-soft py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-[800px] mx-auto space-y-6">
        <button
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-primary transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Sygkro Home</span>
        </button>

        {type === 'privacy' && (
          <div className="space-y-6 bg-card border border-border p-6 sm:p-10 rounded-2xl">
            <div>
              <h1 className="text-2xl font-bold text-primary">Privacy Policy</h1>
              <p className="text-xs text-muted mt-1">Last Updated: September 2026</p>
            </div>

            <div className="space-y-4 text-xs text-secondary leading-relaxed">
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-primary">1. Data Ownership & Storage</h2>
                <p>
                  Sygkro provides enterprise inventory management infrastructure. All catalog items, SKU specifications, barcode numbers, quantity balances, and internal warehouse layouts uploaded into your organization remain strictly your exclusive property.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-primary">2. Camera & Hardware Permissions</h2>
                <p>
                  When utilizing the mobile or desktop barcode scanning tool, camera video streams are evaluated strictly on the client device using the standard browser BarcodeDetector API. Video frames and raw optical feeds are never recorded, saved, or transmitted to any external server.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-primary">3. Offline Storage & Caching</h2>
                <p>
                  In Progressive Web App (PWA) mode, data is securely cached within the local browser IndexedDB / localStorage partition to allow seamless operations during network downtime.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-primary">4. No Behavioral Tracking</h2>
                <p>
                  Sygkro enforces zero tracking cookies, zero third-party advertising scripts, and zero invasive behavioral telemetry.
                </p>
              </section>
            </div>
          </div>
        )}

        {type === 'terms' && (
          <div className="space-y-6 bg-card border border-border p-6 sm:p-10 rounded-2xl">
            <div>
              <h1 className="text-2xl font-bold text-primary">Terms of Service</h1>
              <p className="text-xs text-muted mt-1">Effective Date: September 2026</p>
            </div>

            <div className="space-y-4 text-xs text-secondary leading-relaxed">
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-primary">1. SLA</h2>
                <p>
                  By accessing Sygkro, your enterprise is granted a non-exclusive license to administer corporate supply chains, warehouse locations, and inventory valuation ledgers in accordance with assigned seat licenses.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-primary">2. Multi-Tenant Role Isolation</h2>
                <p>
                  Organizations agree to designate proper administrative roles (Admin, Manager, Staff, Viewer) to prevent unauthorized transactions. All destructive actions or manual ledger adjustments are recorded permanently in the system audit logs.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-primary">3. Android APK Packaging & Distribution</h2>
                <p>
                  Sygkro provides Capacitor integration configurations for creating internal corporate Android APK builds. Organizations are responsible for managing internal enterprise distribution keys and MDM deployments.
                </p>
              </section>
            </div>
          </div>
        )}

        {type === 'security' && (
          <div className="space-y-6 bg-card border border-border p-6 sm:p-10 rounded-2xl">
            <div>
              <h1 className="text-2xl font-bold text-primary flex items-center gap-2">
                <ShieldCheck className="w-6 h-6 text-accent" />
                Enterprise Security & Compliance
              </h1>
              <p className="text-xs text-muted mt-1">SOC 2 & ISO 27001 Alignment Architecture</p>
            </div>

            <div className="space-y-4 text-xs text-secondary leading-relaxed">
              <div className="p-4 rounded-xl bg-panel-inset border border-border space-y-2">
                <h3 className="text-sm font-semibold text-accent">PostgreSQL Row Level Security (RLS)</h3>
                <p>
                  Every database table in Sygkro enforces granular Postgres RLS policies. Queries are bound strictly to <code className="text-primary">auth.uid()</code> and validated membership in the <code className="text-primary">organization_id</code> hierarchy.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-panel-inset border border-border space-y-2">
                <h3 className="text-sm font-semibold text-success">Immutable Audit Ledger</h3>
                <p>
                  Stock movements, inventory adjustments, and user role modifications trigger automated audit records capturing the operator identity, role, timestamp, network IP, and before/after JSON state differences.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-panel-inset border border-border space-y-2">
                <h3 className="text-sm font-semibold text-info">Encrypted Transport & Strict Content Policies</h3>
                <p>
                  All network communication requires TLS 1.3 encryption. Offline caches in PWA mode are isolated to the origin browser domain sandbox.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
