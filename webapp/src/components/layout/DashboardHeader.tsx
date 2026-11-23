import React, { useRef, useState } from 'react';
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
  sidebarId: string;
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
  onOpenScanner: () => void;
  onNavigate: (route: string) => void;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  sidebarOpen,
  sidebarId,
  onToggleSidebar,
  onOpenSearch,
  onOpenScanner,
  onNavigate,
}) => {
  const { currentUser, hasPermission, signOut } = useInventoryStore();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const profileButtonRef = useRef<HTMLButtonElement>(null);

  const getRoleBadge = (role: Role) => {
    switch (role) {
      case 'admin':
        return 'bg-role-admin-fill/20 text-role-admin-muted border-role-admin-border/30';
      case 'manager':
        return 'bg-role-manager-fill/20 text-role-manager-muted border-role-manager-border/30';
      case 'server':
      case 'staff':
        return 'bg-role-staff-fill/20 text-role-staff-muted border-role-staff-border/30';
      case 'guest':
      case 'viewer':
        return 'bg-slate-500/20 text-slate-300 border-slate-500/30';
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-sidebar">
      <div className="flex h-14 items-center justify-between gap-1 px-2 sm:gap-3 sm:px-6">
        <SidebarHeaderControls
          sidebarOpen={sidebarOpen}
          sidebarId={sidebarId}
          onToggleSidebar={onToggleSidebar}
          onOpenSearch={onOpenSearch}
          onNavigate={onNavigate}
        />

        {/* Right action tools */}
        <div className="flex items-center gap-1 sm:gap-2">
          {/* Barcode Quick Scan Trigger */}
          <button
            type="button"
            onClick={(event) => {
              event.currentTarget.focus();
              onOpenScanner();
            }}
            aria-label="Scan barcode with camera"
            title="Scan Barcode with Camera"
            className="app-icon-button sm:w-auto sm:flex sm:gap-2 sm:px-2.5"
          >
            <ScanBarcode aria-hidden="true" className="size-4" />
            <span className="hidden text-xs font-medium sm:inline">Scan barcode</span>
          </button>

          {/* PWA / Android APK button */}
          <PWAInstallButton compact={true} />

          {/* User Profile & Role Switcher */}
          <div
            className="relative"
            onBlur={(event) => {
              if (!isSigningOut && !event.currentTarget.contains(event.relatedTarget)) setShowUserMenu(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && showUserMenu) {
                event.stopPropagation();
                setShowUserMenu(false);
                profileButtonRef.current?.focus();
              }
            }}
          >
            <button
              aria-label="User profile"
              aria-expanded={showUserMenu}
              ref={profileButtonRef}
              type="button"
              onClick={(event) => {
                event.currentTarget.focus();
                setShowUserMenu((current) => !current);
              }}
              className="app-icon-button sm:flex sm:w-auto sm:gap-2 sm:px-2"
            >
              <div className="flex size-6 items-center justify-center rounded-full bg-accent-surface text-xs font-semibold text-accent">
                {currentUser.first_name[0]}
              </div>
              <div className="hidden sm:block text-left">
                <div className="max-w-32 truncate text-xs font-semibold leading-tight text-primary">
                  {currentUser.first_name} {currentUser.last_name}
                </div>
                <div className="text-[10px] uppercase font-mono tracking-wider text-cyan-400">
                  {currentUser.role}
                </div>
              </div>
              <ChevronDown aria-hidden="true" className="hidden size-3.5 text-muted-subtle sm:block" />
            </button>

            {showUserMenu && (
              <div className="app-panel absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-1rem)] p-2 text-secondary shadow-lg">
                <div className="p-2">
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
                  <p className="text-[11px] text-muted truncate mt-0.5">{currentUser.email}</p>
                </div>

                <div className="mt-1 border-t border-border pt-1">
                  {hasPermission('iam.manage') && <button
                    onClick={() => {
                      onNavigate('/dashboard/settings');
                      setShowUserMenu(false);
                    }}
                    className="min-h-9 w-full rounded-md px-2.5 text-left text-sm text-secondary hover:bg-control hover:text-primary"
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
                    className="flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm text-danger hover:bg-danger-surface/40"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {isSigningOut ? 'Signing out...' : 'Sign Out / Switch Account'}
                  </button>
                </div>
                {signOutError && <p role="alert" className="p-2 text-xs text-danger">{signOutError}</p>}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
