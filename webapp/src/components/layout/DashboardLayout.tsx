import { positionKey } from '@/lib/supabase/inventoryPersistence';
import React, { useState, useEffect } from 'react';
import { DashboardSidebar } from './DashboardSidebar';
import { DashboardHeader } from './DashboardHeader';
import { GlobalSearchModal } from '@/components/search/GlobalSearchModal';
import { BarcodeScannerModal } from '@/components/scanner/BarcodeScannerModal';
import { OfflineBanner } from '@/components/pwa/OfflineBanner';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface DashboardLayoutProps {
  children: React.ReactNode;
  currentRoute: string;
  onNavigate: (route: string) => void;
  fullWidth?: boolean;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  currentRoute,
  onNavigate,
  fullWidth = false,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const { products, currentUser, isLoaded, inventoryError, hasPermission, signOut } = useInventoryStore();
  const [signOutError, setSignOutError] = useState<string | null>(null);

  // Keyboard shortcut for search Cmd+K or Ctrl+K or '/'
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleBarcodeDetected = (code: string) => {
    // Find matching product
    const matches = products.filter(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === code.toLowerCase()) ||
        p.sku.toLowerCase() === code.toLowerCase()
    );
    if (matches.length === 1) {
      const match = matches[0];
      onNavigate(`/dashboard/inventory/${positionKey(match)}`);
    } else {
      // Fallback search
      onNavigate(`/dashboard/inventory?search=${encodeURIComponent(code)}`);
    }
  };

  if (!isLoaded) return <p role="status" className="p-6 text-secondary">Loading your account...</p>;
  if (!currentUser.id || currentUser.status !== 'active') {
    return (
      <div className="p-6 space-y-3 text-secondary">
        <p role="alert">{inventoryError || 'An active application account is required.'}</p>
        <button className="text-accent" onClick={async () => {
          try { await signOut(); onNavigate('/login'); }
          catch (error) { setSignOutError(error instanceof Error ? error.message : 'Unable to sign out.'); }
        }}>Sign Out / Switch Account</button>
        {signOutError && <p role="alert">{signOutError}</p>}
      </div>
    );
  }
  const requiredPermission = currentRoute.startsWith('/dashboard/users') ? 'iam.read'
    : currentRoute.startsWith('/dashboard/settings') ? 'iam.manage'
    : currentRoute.startsWith('/dashboard/audit') ? 'audit.read'
    : currentRoute === '/dashboard/inventory/new' || currentRoute.startsWith('/dashboard/inventory/edit/') ? 'products.write' : null;
  if (requiredPermission && !hasPermission(requiredPermission)) {
    return <div className="p-6 text-secondary"><p role="alert">Access denied.</p><button className="text-accent" onClick={() => onNavigate('/dashboard')}>Back to dashboard</button></div>;
  }

  return (
    <div className="min-h-screen bg-page text-slate-100 flex">
      {/* Sidebar */}
      <DashboardSidebar
        currentRoute={currentRoute}
        onOpenSearch={() => setSearchOpen(true)}
        onNavigate={onNavigate}
        sidebarOpen={sidebarOpen}
        onCloseSidebar={() => setSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <DashboardHeader
          sidebarOpen={sidebarOpen}
          onOpenSidebar={() => setSidebarOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenScanner={() => setScannerOpen(true)}
          onNavigate={onNavigate}
        />

        {/* Primary application content area with ~1100px centered container */}
        <main className="flex-1 py-6 px-4 sm:px-6 lg:px-8">
          <div className={`${fullWidth ? 'max-w-7xl' : 'max-w-[1100px]'} mx-auto w-full transition-all duration-150`}>
            {children}
          </div>
        </main>
      </div>

      {/* Search Modal */}
      <GlobalSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={onNavigate}
      />

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onBarcodeDetected={handleBarcodeDetected}
      />

      {/* Offline Connectivity Notification */}
      <OfflineBanner />
    </div>
  );
};
