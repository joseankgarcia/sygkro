import React, { useState } from 'react';
import {
  Menu,
  Search,
  ScanBarcode,
  Bell,
  User,
  Shield,
  Check,
  ChevronDown,
  LogOut,
  AlertTriangle,
  Database,
  Smartphone,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { Role } from '@/types/inventory';

interface DashboardHeaderProps {
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
  onOpenScanner: () => void;
  onNavigate: (route: string) => void;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  onOpenMobileMenu,
  onOpenSearch,
  onOpenScanner,
  onNavigate,
}) => {
  const { users, currentUser, switchUser, products, isSupabaseActive } = useInventoryStore();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);

  // Critical stock notifications
  const criticalProducts = products.filter(
    (p) => p.status === 'active' && p.quantity <= p.reorder_level
  );

  const getRoleBadge = (role: Role) => {
    switch (role) {
      case 'admin':
        return 'bg-purple-500/20 text-purple-300 border-purple-500/30';
      case 'manager':
        return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
      case 'staff':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
      case 'viewer':
        return 'bg-slate-500/20 text-slate-300 border-slate-500/30';
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-slate-900/90 backdrop-blur-md border-b border-slate-800/80">
      <div className="h-full px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* Left: Mobile hamburger & title */}
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenMobileMenu}
            aria-label="Open navigation sidebar"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 lg:hidden cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Quick Search Bar trigger */}
          <button
            onClick={onOpenSearch}
            type="button"
            className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-slate-400 hover:text-slate-200 text-xs sm:text-sm w-44 sm:w-72 transition cursor-pointer"
          >
            <Search className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="truncate">Search SKU, product...</span>
            <kbd className="hidden sm:inline-block ml-auto px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-slate-900 border border-slate-700 rounded">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Right action tools */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Barcode Quick Scan Trigger */}
          <button
            onClick={onOpenScanner}
            title="Scan Barcode with Camera"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white text-xs font-medium transition cursor-pointer"
          >
            <ScanBarcode className="w-4 h-4 text-cyan-400" />
            <span className="hidden sm:inline">Scan Barcode</span>
          </button>

          {/* PWA / Android APK button */}
          <PWAInstallButton compact={true} />

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                setShowNotifMenu(!showNotifMenu);
                setShowUserMenu(false);
              }}
              title="Stock notifications"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 relative cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {criticalProducts.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              )}
            </button>

            {showNotifMenu && (
              <div className="absolute right-0 mt-2 w-80 rounded-xl bg-slate-900 border border-slate-800 shadow-2xl p-4 z-50 text-slate-200">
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
                        key={p.id}
                        onClick={() => {
                          onNavigate(`/dashboard/inventory/${p.id}`);
                          setShowNotifMenu(false);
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
                    onNavigate('/dashboard/inventory?filter=low_stock');
                    setShowNotifMenu(false);
                  }}
                  className="mt-3 w-full text-center py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-cyan-400 font-medium transition"
                >
                  View All Critical Items
                </button>
              </div>
            )}
          </div>

          {/* User Profile & Role Switcher */}
          <div className="relative">
            <button
              onClick={() => {
                setShowUserMenu(!showUserMenu);
                setShowNotifMenu(false);
              }}
              className="flex items-center gap-2 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 text-slate-200 transition cursor-pointer"
            >
              <div className="w-6 h-6 rounded-full bg-cyan-600/30 border border-cyan-500/40 text-cyan-300 flex items-center justify-center text-xs font-semibold">
                {currentUser.first_name[0]}
              </div>
              <div className="hidden sm:block text-left">
                <div className="text-xs font-semibold text-white leading-tight">
                  {currentUser.first_name} {currentUser.last_name}
                </div>
                <div className="text-[10px] uppercase font-mono tracking-wider text-cyan-400">
                  {currentUser.role}
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {showUserMenu && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl bg-slate-900 border border-slate-800 shadow-2xl p-3 z-50 text-slate-200">
                <div className="p-2 bg-slate-950/60 rounded-lg border border-slate-800 mb-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">
                      {currentUser.first_name} {currentUser.last_name}
                    </span>
                    <span
                      className={`text-[10px] uppercase font-mono px-1.5 py-0.5 rounded border ${getRoleBadge(
                        currentUser.role
                      )}`}
                    >
                      {currentUser.role}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">{currentUser.email}</p>
                </div>

                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider px-2 py-1">
                  Switch Active Role (RBAC Testing)
                </div>

                <div className="space-y-1 mt-1">
                  {users.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => {
                        switchUser(u.id);
                        setShowUserMenu(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition text-left cursor-pointer ${
                        currentUser.id === u.id
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <div>
                        <span className="font-medium text-white">{u.first_name} {u.last_name}</span>
                        <span className="text-[10px] text-slate-400 ml-1.5 uppercase font-mono">
                          ({u.role})
                        </span>
                      </div>
                      {currentUser.id === u.id && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                    </button>
                  ))}
                </div>

                <div className="border-t border-slate-800 mt-2 pt-2">
                  <button
                    onClick={() => {
                      onNavigate('/dashboard/settings');
                      setShowUserMenu(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-slate-800 transition"
                  >
                    Organization & Supabase Settings
                  </button>
                  <button
                    onClick={() => {
                      onNavigate('/login');
                      setShowUserMenu(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-red-400 hover:bg-red-950/30 transition flex items-center gap-1.5 mt-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out / Switch Session
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
