import React from 'react';
import {
  Boxes,
  Package,
  ScanBarcode,
  ArrowDownUp,
  ShieldCheck,
  Smartphone,
  Database,
  CheckCircle2,
  ArrowRight,
  TrendingUp,
  Layers,
  Truck,
  MapPin,
  ChevronRight,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface LandingPageProps {
  onNavigate: (route: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  const { products, locations, organization } = useInventoryStore();

  const totalUnits = products.reduce((acc, p) => acc + p.quantity, 0);
  const totalValuation = products.reduce((acc, p) => acc + p.quantity * p.cost, 0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-cyan-500 selection:text-white">
      {/* Public Navbar */}
      <header className="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <span className="text-base font-bold text-white tracking-tight flex items-center gap-1.5">
                StockFlow
                <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800">
                  Enterprise
                </span>
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs text-slate-300">
            <a href="#features" className="hover:text-white transition">Features</a>
            <a href="#workflow" className="hover:text-white transition">Workflow</a>
            <a href="#architecture" className="hover:text-white transition">Architecture</a>
            <a href="#faq" className="hover:text-white transition">FAQ</a>
            <button
              onClick={() => onNavigate('/security')}
              className="hover:text-white transition cursor-pointer"
            >
              Security
            </button>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <PWAInstallButton compact={true} />
            <button
              onClick={() => onNavigate('/dashboard')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs sm:text-sm font-semibold transition cursor-pointer shadow-xs"
            >
              <span>Launch App</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-16 lg:pt-20 lg:pb-24 border-b border-slate-800/80">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(6,182,212,0.15),rgba(255,255,255,0))] pointer-events-none" />
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 relative">
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Next-Generation Inventory Infrastructure</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
              Modern Enterprise Inventory Management for Fast Logistics
            </h1>

            <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Track multi-location stock in real-time, execute continuous camera barcode scanning, enforce immutable audit trails, and distribute instantly as an installable PWA or Android APK.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
              <button
                onClick={() => onNavigate('/dashboard')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-sm transition shadow-lg shadow-cyan-950 cursor-pointer"
              >
                <span>Enter Live Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onNavigate('/login')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-medium text-sm transition cursor-pointer"
              >
                <span>Role Switcher Portal</span>
              </button>
            </div>

            {/* Quick stats pills */}
            <div className="pt-6 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-400 font-mono">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-cyan-400" />
                {products.length} Active SKUs
              </span>
              <span>•</span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                {locations.length} Warehouse Hubs
              </span>
              <span>•</span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-amber-400" />
                Offline-First PWA Ready
              </span>
            </div>
          </div>

          {/* Interactive Live Dashboard Teaser Preview */}
          <div className="mt-12 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 overflow-hidden">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-red-500/80" />
                <div className="w-3 h-3 rounded-full bg-amber-500/80" />
                <div className="w-3 h-3 rounded-full bg-emerald-500/80" />
                <span className="ml-2 text-xs font-mono text-slate-400">StockFlow Operational Cockpit</span>
              </div>
              <button
                onClick={() => onNavigate('/dashboard/inventory')}
                className="text-xs text-cyan-400 hover:underline flex items-center gap-1"
              >
                <span>Open Interactive Ledger</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs mb-4">
              <div className="p-3 bg-slate-950/70 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[11px]">Catalog SKUs</span>
                <span className="text-lg font-bold text-white font-mono mt-0.5 block">{products.length}</span>
              </div>
              <div className="p-3 bg-slate-950/70 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[11px]">Physical Units</span>
                <span className="text-lg font-bold text-emerald-400 font-mono mt-0.5 block">{totalUnits.toLocaleString()}</span>
              </div>
              <div className="p-3 bg-slate-950/70 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[11px]">Asset Valuation</span>
                <span className="text-lg font-bold text-cyan-400 font-mono mt-0.5 block">${totalValuation.toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
              </div>
              <div className="p-3 bg-slate-950/70 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[11px]">Active Hubs</span>
                <span className="text-lg font-bold text-amber-400 font-mono mt-0.5 block">{locations.length} Centers</span>
              </div>
            </div>

            {/* Micro table preview */}
            <div className="rounded-lg bg-slate-950/80 border border-slate-800/80 overflow-x-auto text-[11px]">
              <table className="w-full text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-2.5">SKU</th>
                    <th className="p-2.5">Product Title</th>
                    <th className="p-2.5 text-right">Available</th>
                    <th className="p-2.5 text-right">Unit Cost</th>
                    <th className="p-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900 text-slate-300">
                  {products.slice(0, 3).map((p) => (
                    <tr key={p.id}>
                      <td className="p-2.5 font-mono text-cyan-300 font-bold">{p.sku}</td>
                      <td className="p-2.5 text-white font-medium">{p.name}</td>
                      <td className="p-2.5 text-right font-mono">{p.quantity} {p.unit}</td>
                      <td className="p-2.5 text-right font-mono">${p.cost.toFixed(2)}</td>
                      <td className="p-2.5 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          In Stock
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Highlights Grid */}
      <section id="features" className="py-16 border-b border-slate-800/80">
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-xs uppercase font-mono tracking-widest text-cyan-400 font-bold">
              Complete Capabilities
            </h2>
            <p className="text-2xl sm:text-3xl font-bold text-white mt-1">
              Engineered for Scalable Supply Chain Operations
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 transition space-y-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
                <MapPin className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">Multi-Location Inventory</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Partition stock across primary distribution centers, regional hubs, retail racks, and quarantine zones with complete isolation.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 transition space-y-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
                <ScanBarcode className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">Barcode & QR Scanning</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Native hardware camera integration scanning EAN-13, UPC-A, and Code-128 directly from phones and rugged warehouse tablets.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 transition space-y-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
                <ArrowDownUp className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">Audited Stock Movements</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Every inbound receipt, dispatch issue, scrap damage, and cycle count write-off is logged into an append-only ledger.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 transition space-y-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
                <Database className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">Supabase PostgreSQL</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Built upon production SQL migrations with Row Level Security (RLS) policies guaranteeing strict multi-tenant isolation.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 transition space-y-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">Role-Based Access Control</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Granular permissions across Admin, Manager, Staff, and Viewer profiles ensuring users only modify authorized actions.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 transition space-y-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">PWA & Android APK Support</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Service Worker offline capability, home screen installation, and full Capacitor setup for generating standalone Android APK packages.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Operational Workflow Section */}
      <section id="workflow" className="py-16 border-b border-slate-800/80 bg-slate-900/40">
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-xs uppercase font-mono tracking-widest text-cyan-400 font-bold">
              Operational Flow
            </h2>
            <p className="text-2xl sm:text-3xl font-bold text-white mt-1">
              How StockFlow Powers Modern Logistics
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-3">
              <div className="w-8 h-8 rounded-full bg-cyan-950 text-cyan-400 border border-cyan-800 flex items-center justify-center font-bold text-sm">
                1
              </div>
              <h3 className="text-base font-semibold text-white">Inbound Procurement & Receiving</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Register supplier shipments, scan vendor barcodes upon dock arrival, and record landed unit costs to automatically update capital valuation.
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-8 h-8 rounded-full bg-cyan-950 text-cyan-400 border border-cyan-800 flex items-center justify-center font-bold text-sm">
                2
              </div>
              <h3 className="text-base font-semibold text-white">Inter-Facility Transfers & Fulfillment</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Issue transfer orders between distributed warehouses, track in-transit states, and verify physical delivery before releasing stock.
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-8 h-8 rounded-full bg-cyan-950 text-cyan-400 border border-cyan-800 flex items-center justify-center font-bold text-sm">
                3
              </div>
              <h3 className="text-base font-semibold text-white">Audit Trail & Financial Reporting</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Generate real-time stock valuation reports, trigger automated low-stock warnings, and inspect immutable change diffs for regulatory compliance.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture & Tech Stack */}
      <section id="architecture" className="py-16 border-b border-slate-800/80">
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="text-xs uppercase font-mono tracking-widest text-cyan-400 font-bold">
              Engineering Architecture
            </h2>
            <p className="text-2xl sm:text-3xl font-bold text-white mt-1">
              Production Full-Stack Foundation
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-6 text-center text-xs">
            <div>
              <span className="font-mono text-cyan-400 font-bold text-sm block">React + Vite</span>
              <span className="text-slate-400 mt-1 block">Ultra-fast client SPA</span>
            </div>
            <div>
              <span className="font-mono text-cyan-400 font-bold text-sm block">TypeScript + Zod</span>
              <span className="text-slate-400 mt-1 block">Strict runtime schema validation</span>
            </div>
            <div>
              <span className="font-mono text-cyan-400 font-bold text-sm block">Supabase + PostgreSQL</span>
              <span className="text-slate-400 mt-1 block">RLS policies & relational integrity</span>
            </div>
            <div>
              <span className="font-mono text-cyan-400 font-bold text-sm block">Capacitor + PWA</span>
              <span className="text-slate-400 mt-1 block">Android APK packaging ready</span>
            </div>
          </div>
        </div>
      </section>

      {/* Public FAQ Section */}
      <section id="faq" className="py-16 border-b border-slate-800/80">
        <div className="max-w-[800px] mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <h2 className="text-xs uppercase font-mono tracking-widest text-cyan-400 font-bold">
              Frequently Asked Questions
            </h2>
            <p className="text-2xl font-bold text-white mt-1">Everything You Need to Know</p>
          </div>

          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <h3 className="font-semibold text-white text-sm">Can I use StockFlow offline in warehouses without WiFi?</h3>
              <p className="text-slate-400 mt-1.5 leading-relaxed">
                Yes! StockFlow is configured as a Progressive Web App (PWA) with client-side cache and offline persistence. Your data remains fully accessible and operational even when connectivity drops.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <h3 className="font-semibold text-white text-sm">How do I generate an Android APK?</h3>
              <p className="text-slate-400 mt-1.5 leading-relaxed">
                StockFlow includes a pre-configured <code className="text-cyan-300">capacitor.config.json</code> file. In your terminal, run <code className="text-cyan-300">npm run build && npx cap add android && npx cap open android</code> to build a debug or signed release APK using Android Studio.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
              <h3 className="font-semibold text-white text-sm">How does the barcode camera scanner work?</h3>
              <p className="text-slate-400 mt-1.5 leading-relaxed">
                StockFlow leverages the browser's native Camera MediaStream API alongside the high-performance HTML5 BarcodeDetector specification, supporting EAN-13, UPC-A, Code-128, and QR codes directly through your mobile device camera.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 bg-slate-950 border-t border-slate-800 text-xs text-slate-400">
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Boxes className="w-4 h-4 text-cyan-400" />
            <span className="font-bold text-white">StockFlow Enterprise</span>
            <span>• © {new Date().getFullYear()} All rights reserved.</span>
          </div>

          <div className="flex items-center gap-6">
            <button onClick={() => onNavigate('/privacy')} className="hover:text-white transition">Privacy Policy</button>
            <button onClick={() => onNavigate('/terms')} className="hover:text-white transition">Terms of Service</button>
            <button onClick={() => onNavigate('/security')} className="hover:text-white transition">Security & Compliance</button>
            <button onClick={() => onNavigate('/dashboard')} className="text-cyan-400 hover:underline font-semibold">Dashboard</button>
          </div>
        </div>
      </footer>
    </div>
  );
};
