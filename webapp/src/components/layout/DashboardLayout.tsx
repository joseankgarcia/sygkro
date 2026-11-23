import { positionKey } from '@/lib/supabase/inventoryPersistence';
import React, { useState, useEffect } from 'react';
import { DashboardSidebar } from './DashboardSidebar';
import { DashboardHeader } from './DashboardHeader';
import { GlobalSearchModal } from '@/components/search/GlobalSearchModal';
import { BarcodeScannerModal } from '@/components/scanner/BarcodeScannerModal';
import { OfflineBanner } from '@/components/pwa/OfflineBanner';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { ChevronRight } from 'lucide-react';

const sectionNames: Record<string, string> = {
  inventory: 'Inventory',
  movements: 'Stock Movements',
  transfers: 'Transfers',
  categories: 'Categories',
  suppliers: 'Suppliers',
  locations: 'Locations',
  reports: 'Reports',
  audit: 'Audit Trail',
  users: 'User Management',
  settings: 'Settings',
};
const desktopViewport = '(min-width: 64rem)';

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
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [desktop, setDesktop] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia(desktopViewport).matches,
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const { products, currentUser, isLoaded, inventoryError, hasPermission, signOut } = useInventoryStore();
  const [signOutError, setSignOutError] = useState<string | null>(null);

  useEffect(() => {
    const viewport = window.matchMedia(desktopViewport);
    const update = () => {
      setDesktop(viewport.matches);
      if (viewport.matches) setSidebarOpen(false);
    };
    update();
    viewport.addEventListener('change', update);
    return () => viewport.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSidebarOpen(false);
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

  const [, , section, detail] = currentRoute.split('?')[0].split('/');
  const sectionName = sectionNames[section];
  const detailName = section === 'inventory' && detail
    ? detail === 'new' ? 'Add New Product' : detail === 'edit' ? 'Edit Product' : 'Product Details'
    : null;

  return (
    <div className="app-shell flex min-h-dvh bg-page font-sans text-primary">
      <a href="#workspace-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
        Skip to content
      </a>
      {/* Sidebar */}
      <DashboardSidebar
        currentRoute={currentRoute}
        onNavigate={onNavigate}
        sidebarOpen={sidebarOpen}
        desktopCollapsed={desktopCollapsed}
        onCloseSidebar={() => setSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <DashboardHeader
          sidebarOpen={desktop ? !desktopCollapsed : sidebarOpen}
          sidebarId={desktop ? 'desktop-dashboard-sidebar' : 'dashboard-sidebar'}
          onToggleSidebar={() => {
            if (desktop) setDesktopCollapsed((collapsed) => !collapsed);
            else setSidebarOpen((open) => !open);
          }}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenScanner={() => setScannerOpen(true)}
          onNavigate={onNavigate}
        />

        <main id="workspace-main" tabIndex={-1} className="min-w-0 flex-1 px-3 py-5 sm:px-6 lg:px-7 lg:py-6">
          <div className={`${fullWidth ? 'max-w-[100rem]' : 'max-w-[80rem]'} mx-auto w-full min-w-0`}>
            {sectionName && (
              <nav aria-label="Breadcrumb" className="mb-4">
                <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-muted">
                  <li><button type="button" onClick={() => onNavigate('/dashboard')} className="rounded hover:text-primary cursor-pointer">Dashboard</button></li>
                  <li className="flex items-center gap-2">
                    <ChevronRight aria-hidden="true" className="size-3 text-muted-subtle" />
                    {detailName
                      ? <button type="button" onClick={() => onNavigate('/dashboard/inventory')} className="rounded hover:text-primary cursor-pointer">{sectionName}</button>
                      : <span aria-current="page" className="text-primary">{sectionName}</span>}
                  </li>
                  {detailName && (
                    <li className="flex items-center gap-2">
                      <ChevronRight aria-hidden="true" className="size-3 text-muted-subtle" />
                      <span aria-current="page" className="text-primary">{detailName}</span>
                    </li>
                  )}
                </ol>
              </nav>
            )}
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
