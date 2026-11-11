import React, { useEffect, useState } from 'react';
import {
  ScanBarcode,
  ChevronDown,
  LogOut,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { SidebarHeaderControls } from './SidebarHeaderControls';
import { Role } from '@/types/inventory';

interface DashboardHeaderProps {
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
  onOpenSearch: () => void;
  onOpenScanner: () => void;
  onNavigate: (route: string) => void;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  sidebarOpen,
  onOpenSidebar,
  onOpenSearch,
  onOpenScanner,
  onNavigate,
}) => {
  const { currentUser, hasPermission, signOut } = useInventoryStore();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [isUserMenuHovered, setIsUserMenuHovered] = useState(false);

  useEffect(() => {
    if (!showUserMenu || isUserMenuHovered) return;

    const timeout = window.setTimeout(() => {
      setShowUserMenu(false);
    }, 1500);

    return () => window.clearTimeout(timeout);
  }, [showUserMenu, isUserMenuHovered]);

  const getRoleBadge = (role: Role) => {
    switch (role) {
      case 'admin':
        return 'bg-purple-500/20 text-purple-300 border-purple-500/30';
      case 'manager':
        return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
      case 'server':
      case 'staff':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
      case 'guest':
      case 'viewer':
        return 'bg-slate-500/20 text-slate-300 border-slate-500/30';
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-slate-900/90 backdrop-blur-md border-b border-slate-800/80">
      <div className="h-full px-4 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center min-w-0">
          {!sidebarOpen && (
            <SidebarHeaderControls
              sidebarOpen={false}
              onToggleSidebar={onOpenSidebar}
              onOpenSearch={onOpenSearch}
              onNavigate={onNavigate}
            />
          )}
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

          {/* User Profile & Role Switcher */}
          <div
            className="relative"
            onMouseEnter={() => setIsUserMenuHovered(true)}
            onMouseLeave={() => setIsUserMenuHovered(false)}
          >
            <button
              aria-label="User profile"
              aria-expanded={showUserMenu}
              onClick={() => {
                setShowUserMenu((current) => !current);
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

                <div className="border-t border-slate-800 mt-2 pt-2">
                  {hasPermission('iam.manage') && <button
                    onClick={() => {
                      onNavigate('/dashboard/settings');
                      setShowUserMenu(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-slate-800 transition"
                  >
                    Organization & Supabase Settings
                  </button>}
                  <button
                    disabled={isSigningOut}
                    onClick={async () => {
                      setIsSigningOut(true);
                      setSignOutError(null);
                      try {
                        await signOut();
                        setShowUserMenu(false);
                        onNavigate('/login');
                      } catch (error) {
                        setSignOutError(error instanceof Error ? error.message : 'Unable to sign out. Please try again.');
                      } finally {
                        setIsSigningOut(false);
                      }
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-red-400 hover:bg-red-950/30 transition flex items-center gap-1.5 mt-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {isSigningOut ? 'Signing out...' : 'Sign Out / Switch Account'}
                  </button>
                </div>
              </div>
            )}
            {signOutError && <p role="alert" className="mt-2 text-xs text-red-400">{signOutError}</p>}
          </div>
        </div>
      </div>
    </header>
  );
};
