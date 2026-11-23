import { positionKey } from '@/lib/supabase/inventoryPersistence';
import React, { useRef, useState } from 'react';
import { Search, Bell, Settings, PanelLeftOpen, PanelLeftClose } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface SidebarHeaderControlsProps {
  sidebarOpen: boolean;
  sidebarId: string;
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
  onNavigate: (route: string) => void;
}

export const SidebarHeaderControls: React.FC<SidebarHeaderControlsProps> = ({
  sidebarOpen,
  sidebarId,
  onToggleSidebar,
  onOpenSearch,
  onNavigate,
}) => {
  const { products, hasPermission } = useInventoryStore();
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const notificationButtonRef = useRef<HTMLButtonElement>(null);
  const headerActionClass = 'app-icon-button';
  const criticalProducts = products.filter(
    (p) => p.status === 'active' && p.quantity <= p.reorder_level
  );
  const handleNav = (route: string) => {
    setShowNotifMenu(false);
    onNavigate(route);
  };

  return (
    <div className="relative flex shrink-0 items-center gap-1 sm:gap-2">
      <button
        type="button"
        onClick={(event) => {
          event.currentTarget.focus();
          setShowNotifMenu(false);
          onToggleSidebar();
        }}
        aria-label={sidebarOpen ? 'Collapse navigation' : 'Open navigation'}
        title={sidebarOpen ? 'Collapse navigation' : 'Open navigation'}
        aria-expanded={sidebarOpen}
        aria-controls={sidebarId}
        className={headerActionClass}
      >
        {sidebarOpen ? <PanelLeftClose aria-hidden="true" className="size-4" /> : <PanelLeftOpen aria-hidden="true" className="size-4" />}
      </button>
      <button
        type="button"
        onClick={(event) => {
          event.currentTarget.focus();
          setShowNotifMenu(false);
          onOpenSearch();
        }}
        data-global-search-trigger
        aria-label="Search inventory"
        title="Search inventory (Ctrl+K / Cmd+K)"
        className={headerActionClass + ' sm:flex sm:w-auto sm:gap-2 sm:px-2.5'}
      >
        <Search aria-hidden="true" className="size-4" />
        <span className="hidden text-xs font-medium sm:inline">Search inventory</span>
        <kbd className="hidden rounded border border-border px-1 text-[10px] text-muted-subtle xl:inline">Ctrl / ⌘ K</kbd>
      </button>
      {/* Notifications Dropdown */}
      <div
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setShowNotifMenu(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && showNotifMenu) {
            event.stopPropagation();
            setShowNotifMenu(false);
            notificationButtonRef.current?.focus();
          }
        }}
      >
        <button
          ref={notificationButtonRef}
          onClick={(event) => {
            event.currentTarget.focus();
            setShowNotifMenu((current) => !current);
          }}
          type="button"
          aria-label={criticalProducts.length ? `Stock notifications, ${criticalProducts.length} alerts` : 'Stock notifications'}
          aria-expanded={showNotifMenu}
          title="Stock notifications"
          className={headerActionClass + " relative"}
        >
          <Bell aria-hidden="true" className="size-4" />
          {criticalProducts.length > 0 && (
            <span aria-hidden="true" className="absolute top-1.5 right-1.5 size-2 rounded-full bg-warning" />
          )}
        </button>

        {showNotifMenu && (
          <div className="app-panel absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto p-3 shadow-lg">
            <div className="border-b border-border px-1 pb-2">
              <span className="app-section-title">
                Inventory Alerts ({criticalProducts.length})
              </span>
            </div>

            <div className="mt-2 space-y-2 max-h-64 overflow-y-auto">
              {criticalProducts.length === 0 ? (
                <p className="text-xs text-muted py-3 text-center">All inventory levels are optimal.</p>
              ) : (
                criticalProducts.slice(0, 5).map((p) => (
                  <button
                    key={positionKey(p)}
                    type="button"
                    onClick={() => {
                      handleNav(`/dashboard/inventory/${positionKey(p)}`);
                    }}
                    className="block w-full rounded-md px-2 py-2 text-left text-xs hover:bg-control cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-mono text-accent font-semibold break-all">{p.sku}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                          p.quantity <= 0
                            ? 'bg-danger-fill/20 text-danger-muted'
                            : 'bg-warning-fill/20 text-warning-muted'
                        }`}
                      >
                        {p.quantity <= 0 ? 'Out of Stock' : 'Low Stock'}
                      </span>
                    </div>
                    <p className="text-secondary mt-1 truncate">{p.name}</p>
                    <p className="text-[11px] text-muted mt-0.5">
                      Current: {p.quantity} {p.unit} (Reorder at: {p.reorder_level})
                    </p>
                  </button>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                handleNav('/dashboard/inventory?filter=low_stock');
              }}
              className="app-button-secondary mt-3 w-full"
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
    </div>
  );
};
