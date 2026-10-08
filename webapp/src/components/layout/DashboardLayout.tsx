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
  const { products } = useInventoryStore();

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
    const match = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === code.toLowerCase()) ||
        p.sku.toLowerCase() === code.toLowerCase()
    );
    if (match) {
      onNavigate(`/dashboard/inventory/${match.id}`);
    } else {
      // Fallback search
      onNavigate(`/dashboard/inventory?search=${encodeURIComponent(code)}`);
    }
  };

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
