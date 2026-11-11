import { positionKey } from '@/lib/supabase/inventoryPersistence';
import React, { useState } from 'react';
import { Boxes, Search, Bell, Settings, PanelLeftOpen, PanelLeftClose } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface SidebarHeaderControlsProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
  onNavigate: (route: string) => void;
}

export const SidebarHeaderControls: React.FC<SidebarHeaderControlsProps> = ({
  sidebarOpen,
  onToggleSidebar,
  onOpenSearch,
  onNavigate,
}) => {
  const { products, hasPermission } = useInventoryStore();
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const headerActionClass = sidebarOpen
    ? 'p-2 rounded-lg text-sidebar-text hover:text-sidebar-text-active hover:bg-control-hover transition cursor-pointer'
    : 'p-1 sm:p-2 rounded-lg text-secondary hover:text-primary hover:bg-control-hover transition cursor-pointer';
  const criticalProducts = products.filter(
    (p) => p.status === 'active' && p.quantity <= p.reorder_level
  );
  const handleNav = (route: string) => {
    setShowNotifMenu(false);
    onNavigate(route);
  };

  return (
    <div className={`relative flex items-center shrink-0 ${sidebarOpen ? 'justify-between gap-2 w-full' : 'gap-1 sm:gap-2'}`}>
      <div>
        <button
          type="button"
          onClick={() => handleNav('/')}
          aria-label="Sygkro home"
          title="Sygkro home"
          className="group cursor-pointer"
        >
          <div className="w-9 h-9 shrink-0 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 group-hover:bg-cyan-500/20 transition">
            <Boxes className="w-5 h-5" />
          </div>
        </button>
      </div>
      <div className={`flex items-center shrink-0 ${sidebarOpen ? 'gap-1' : 'gap-0 sm:gap-1'}`}>
        <button
          type="button"
          onClick={() => {
            setShowNotifMenu(false);
            onOpenSearch();
          }}
          aria-label="Search inventory"
          title="Search inventory (Ctrl+K / Cmd+K)"
          className={headerActionClass}
        >
          <Search className="w-4 h-4" />
        </button>
        {/* Notifications Dropdown */}
        <div className="static">
          <button
            onClick={() => {
              setShowNotifMenu((current) => !current);
            }}
            type="button"
            aria-label="Stock notifications"
            aria-expanded={showNotifMenu}
            title="Stock notifications"
            className={headerActionClass + " relative"}
          >
            <Bell className="w-4 h-4" />
            {criticalProducts.length > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            )}
          </button>

          {showNotifMenu && (
            <div className="absolute left-0 top-full mt-2 w-56 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-10rem)] overflow-y-auto rounded-xl bg-slate-900 border border-slate-800 shadow-2xl p-4 z-50 text-slate-200">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <span className="text-xs font-semibold text-white uppercase tracking-wider">
                  Inventory Alerts ({criticalProducts.length})
                </span>
                <span className="text-[11px] text-cyan-400 font-medium">Automatic</span>
              </div>

              <div className="mt-2 space-y-2 max-h-64 overflow-y-auto">
                {criticalProducts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center">All inventory levels are optimal.</p>
                ) : (
                  criticalProducts.slice(0, 5).map((p) => (
                    <div
                      key={positionKey(p)}
                      onClick={() => {
                        handleNav(`/dashboard/inventory/${positionKey(p)}`);
                      }}
                      className="p-2 rounded-lg bg-slate-800/60 hover:bg-slate-800 border border-slate-700/50 cursor-pointer text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-cyan-300 font-semibold">{p.sku}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            p.quantity <= 0
                              ? 'bg-red-500/20 text-red-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {p.quantity <= 0 ? 'Out of Stock' : 'Low Stock'}
                        </span>
                      </div>
                      <p className="text-slate-300 mt-1 truncate">{p.name}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Current: {p.quantity} {p.unit} (Reorder at: {p.reorder_level})
                      </p>
                    </div>
                  ))
                )}
              </div>

              <button
                onClick={() => {
                  handleNav('/dashboard/inventory?filter=low_stock');
                }}
                className="mt-3 w-full text-center py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-cyan-400 font-medium transition"
              >
                View All Critical Items
              </button>
            </div>
          )}
        </div>

        {hasPermission('iam.manage') && (<button
          type="button"
          onClick={() => handleNav('/dashboard/settings')}
          aria-label="Open settings"
          title="Open settings"
          className={headerActionClass}
        >
          <Settings className="w-4 h-4" />
        </button>)}
        <button
          type="button"
          onClick={() => {
            setShowNotifMenu(false);
            onToggleSidebar();
          }}
          aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          title={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          aria-expanded={sidebarOpen}
          aria-controls="dashboard-sidebar"
          className={headerActionClass}
        >
          {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
