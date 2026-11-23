import React, { useLayoutEffect, useRef } from 'react';
import {
  LayoutDashboard,
  Package,
  Layers,
  Truck,
  MapPin,
  ArrowDownUp,
  GitCompareArrows,
  BarChart3,
  ShieldCheck,
  Users,
  Settings,
  AlertTriangle,
  PlusCircle,
  ExternalLink,
  Boxes,
  X,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface DashboardSidebarProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
  sidebarOpen: boolean;
  desktopCollapsed: boolean;
  onCloseSidebar: () => void;
}

export const DashboardSidebar: React.FC<DashboardSidebarProps> = ({
  currentRoute,
  onNavigate,
  sidebarOpen,
  desktopCollapsed,
  onCloseSidebar,
}) => {
  const { products, hasPermission } = useInventoryStore();
  const drawerRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const drawer = drawerRef.current;
    if (!sidebarOpen || !drawer) return;

    drawer.showModal();
    closeRef.current?.focus();
    return () => drawer.close();
  }, [sidebarOpen]);

  const lowStockCount = products.filter(
    (p) => p.status === 'active' && p.quantity > 0 && p.quantity <= p.reorder_level
  ).length;

  const outOfStockCount = products.filter(
    (p) => p.status === 'active' && p.quantity <= 0
  ).length;

  const navItems = [
    { label: 'Dashboard', icon: LayoutDashboard, route: '/dashboard' },
    {
      label: 'Inventory',
      icon: Package,
      route: '/dashboard/inventory',
      badge: products.length,
    },
    {
      label: 'Low & Out of Stock',
      icon: AlertTriangle,
      route: '/dashboard/inventory?filter=low_stock',
      badge: lowStockCount + outOfStockCount > 0 ? lowStockCount + outOfStockCount : undefined,
      badgeColor: 'bg-warning-fill/20 text-warning-muted border-warning-border/30',
    },
    { label: 'Stock Movements', icon: ArrowDownUp, route: '/dashboard/movements' },
    { label: 'Transfers', icon: GitCompareArrows, route: '/dashboard/transfers' },
    { label: 'Categories', icon: Layers, route: '/dashboard/categories' },
    { label: 'Suppliers', icon: Truck, route: '/dashboard/suppliers' },
    { label: 'Locations', icon: MapPin, route: '/dashboard/locations' },
    { label: 'Reports', icon: BarChart3, route: '/dashboard/reports' },
    {
      label: 'Audit Trail',
      icon: ShieldCheck,
      route: '/dashboard/audit',
      permission: 'audit.read',
    },
    {
      label: 'User Management',
      icon: Users,
      route: '/dashboard/users',
      permission: 'iam.read',
    },
    { label: 'Settings', icon: Settings, route: '/dashboard/settings', permission: 'iam.manage' },
  ];

  const handleNav = (route: string) => {
    onNavigate(route);
    onCloseSidebar();
  };

  const groups = [
    { label: 'Operations', items: navItems.slice(0, 5) },
    { label: 'Catalogue', items: navItems.slice(5, 8) },
    { label: 'Management', items: navItems.slice(8) },
  ];

  const renderNavigation = (compact: boolean, mobile = false) => (
    <>
      <div className={`flex h-14 shrink-0 items-center border-b border-sidebar-border ${compact ? 'justify-center px-1' : 'justify-between px-3'}`}>
        <button
          type="button"
          aria-label="Sygkro home"
          title="Sygkro home"
          onClick={() => handleNav('/')}
          className="flex min-h-9 items-center gap-2.5 rounded-md px-2 font-semibold text-primary hover:bg-control cursor-pointer"
        >
          <Boxes aria-hidden="true" className="size-5 text-accent" />
          {!compact && <span>Sygkro</span>}
        </button>
        {mobile && (
          <button ref={closeRef} type="button" aria-label="Close navigation" onClick={onCloseSidebar} className="app-icon-button">
            <X aria-hidden="true" className="size-5" />
          </button>
        )}
      </div>

      {/* Quick Action Button for Authorized Roles */}
      {hasPermission('products.write') && (
        <div className={`shrink-0 pt-3 ${compact ? 'px-2' : 'px-3'}`}>
          <button
            type="button"
            onClick={() => handleNav('/dashboard/inventory/new')}
            title={compact ? 'Add New Product' : undefined}
            className={`app-button-primary w-full ${compact ? 'px-0' : ''}`}
          >
            <PlusCircle aria-hidden="true" className="size-4 shrink-0" />
            <span className={compact ? 'sr-only' : undefined}>Add New Product</span>
          </button>
        </div>
      )}

      {/* Navigation list */}
      <nav aria-label="Workspace" className={`flex-1 min-h-0 space-y-4 overflow-y-auto py-3 ${compact ? 'px-2' : 'px-3'}`}>
        {groups.map(({ label, items }) => (
          <div key={label} className="space-y-1">
            <p className={compact ? 'sr-only' : 'px-2.5 pb-1 text-xs font-medium text-muted-subtle'}>{label}</p>
            {items.filter((item) => !item.permission || hasPermission(item.permission)).map((item) => {
              const lowStockRoute = currentRoute.startsWith('/dashboard/inventory?filter=low_stock');
              const isActive = item.route === '/dashboard'
                ? currentRoute.replace(/\/$/, '') === item.route
                : item.route === '/dashboard/inventory'
                  ? !lowStockRoute && currentRoute.startsWith(item.route)
                  : currentRoute.startsWith(item.route);

              const Icon = item.icon;

              return (
                <button
                  type="button"
                  key={item.route}
                  onClick={() => handleNav(item.route)}
                  aria-current={isActive ? 'page' : undefined}
                  title={compact ? item.label : undefined}
                  className={`flex min-h-9 w-full items-center gap-2 rounded-md border text-sm font-medium transition-colors cursor-pointer ${compact ? 'justify-center px-0' : 'justify-between px-2.5'} ${
                    isActive
                      ? 'border-accent-border-muted bg-accent-surface/60 font-semibold text-accent'
                      : 'border-transparent text-secondary hover:bg-control hover:text-primary'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Icon
                      aria-hidden="true"
                      className="size-4 shrink-0"
                    />
                    <span className={compact ? 'sr-only' : 'truncate'}>{item.label}</span>
                  </div>
                  {!compact && item.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 text-[11px] rounded-full border font-mono ${
                        item.badgeColor || 'bg-control text-muted border-border'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Public Website / Org Footer link */}
      <div className={`shrink-0 border-t border-sidebar-border ${compact ? 'p-2' : 'p-3'}`}>
        <button
          type="button"
          onClick={() => handleNav('/legal')}
          title={compact ? 'Public Portal & Legal' : undefined}
          className={`flex min-h-9 w-full items-center gap-2 rounded-md text-xs text-muted hover:text-primary hover:bg-control transition-colors cursor-pointer ${compact ? 'justify-center' : 'px-2'}`}
        >
          <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
          <span className={compact ? 'sr-only' : undefined}>Public Portal & Legal</span>
        </button>
      </div>
    </>
  );

  return (
    <>
      <aside id="desktop-dashboard-sidebar" className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex ${desktopCollapsed ? 'w-14' : 'w-56'}`}>
        {renderNavigation(desktopCollapsed)}
      </aside>
      <dialog
        id="dashboard-sidebar"
        ref={drawerRef}
        aria-label="Workspace navigation"
        onCancel={(event) => {
          event.preventDefault();
          onCloseSidebar();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) onCloseSidebar();
        }}
        className="app-dialog fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-72 max-w-[calc(100vw-2rem)] overscroll-contain border-r border-sidebar-border bg-sidebar text-primary backdrop:bg-black/65 lg:hidden"
      >
        <div className="flex h-full flex-col">{renderNavigation(false, true)}</div>
      </dialog>
    </>
  );
};
