import React from 'react';
import { SidebarHeaderControls } from './SidebarHeaderControls';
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
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface DashboardSidebarProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
  onOpenSearch: () => void;
  sidebarOpen: boolean;
  onCloseSidebar: () => void;
}

export const DashboardSidebar: React.FC<DashboardSidebarProps> = ({
  currentRoute,
  onNavigate,
  onOpenSearch,
  sidebarOpen,
  onCloseSidebar,
}) => {
  const { products, currentUser, hasPermission } = useInventoryStore();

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
      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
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

  return (
    <>
      {/* Drawer backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs"
          onClick={onCloseSidebar}
        />
      )}

      {/* Sidebar container */}
      <aside
        id="dashboard-sidebar"
        inert={!sidebarOpen}
        aria-hidden={!sidebarOpen}
        className={`fixed inset-y-0 left-0 z-40 w-64 overflow-hidden bg-sidebar border-r border-sidebar-border flex flex-col transition-transform duration-200 ease-in-out ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="relative shrink-0 h-16 px-3 flex items-center border-b border-sidebar-border">
          {sidebarOpen && (
            <SidebarHeaderControls
              sidebarOpen={true}
              onToggleSidebar={onCloseSidebar}
              onOpenSearch={() => {
                onOpenSearch();
                onCloseSidebar();
              }}
              onNavigate={handleNav}
            />
          )}
        </div>

        {/* Quick Action Button for Authorized Roles */}
        {(currentUser.role !== 'viewer' && currentUser.role !== 'guest') && (
          <div className="shrink-0 px-4 pt-4 pb-1">
            <button
              onClick={() => handleNav('/dashboard/inventory/new')}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-xs shadow-sm transition cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Add New Product</span>
            </button>
          </div>
        )}

        {/* Navigation list */}
        <nav id="dashboard-sidebar-navigation" className="flex-1 min-h-0 px-3 py-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            if (item.permission && !hasPermission(item.permission)) {
              return null;
            }

            const isActive =
              item.route === '/dashboard'
                ? currentRoute === '/dashboard'
                : currentRoute.startsWith(item.route);

            const Icon = item.icon;

            return (
              <button
                key={item.route}
                onClick={() => handleNav(item.route)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer ${
                  isActive
                    ? 'bg-cyan-500/15 text-sidebar-text-active border border-cyan-500/30'
                    : 'text-sidebar-text hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 truncate">
                  <Icon
                    className="w-4 h-4 shrink-0"
                  />
                  <span className="truncate">{item.label}</span>
                </div>
                {item.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 text-[11px] rounded-full border font-mono ${
                      item.badgeColor || 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Public Website / Org Footer link */}
        <div className="shrink-0 p-3 border-t border-sidebar-border bg-sidebar-footer">
          <button
            onClick={() => handleNav('/legal')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-sidebar-footer-text hover:text-white hover:bg-slate-800/50 transition cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <ExternalLink className="w-3.5 h-3.5" />
              Public Portal & Legal
            </span>
            <span className="text-[10px] text-sidebar-footer-text">v1.2</span>
          </button>
        </div>
      </aside>
    </>
  );
};
