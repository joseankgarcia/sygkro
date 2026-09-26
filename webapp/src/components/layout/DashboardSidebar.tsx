import React from 'react';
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
  Boxes,
  PlusCircle,
  ExternalLink,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface DashboardSidebarProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

export const DashboardSidebar: React.FC<DashboardSidebarProps> = ({
  currentRoute,
  onNavigate,
  isOpenMobile,
  onCloseMobile,
}) => {
  const { products, organization, currentUser } = useInventoryStore();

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
      adminOnly: true,
    },
    {
      label: 'User Management',
      icon: Users,
      route: '/dashboard/users',
      adminOnly: true,
    },
    { label: 'Settings', icon: Settings, route: '/dashboard/settings' },
  ];

  const handleNav = (route: string) => {
    onNavigate(route);
    onCloseMobile();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 w-64 bg-slate-900/95 border-r border-slate-800/80 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand header */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <button
            onClick={() => handleNav('/')}
            className="flex items-center gap-2.5 text-left group cursor-pointer"
          >
            <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 group-hover:bg-cyan-500/20 transition">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <span className="text-base font-bold text-white tracking-tight flex items-center gap-1.5">
                StockFlow
                <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800">
                  SaaS
                </span>
              </span>
              <p className="text-[11px] text-slate-400 truncate max-w-[130px]">
                {organization.name}
              </p>
            </div>
          </button>
        </div>

        {/* Quick Action Button for Authorized Roles */}
        {currentUser.role !== 'viewer' && (
          <div className="px-4 pt-4 pb-1">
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
        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            if (item.adminOnly && currentUser.role !== 'admin') {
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
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-cyan-400' : 'text-slate-400'
                    }`}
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
        <div className="p-3 border-t border-slate-800/80 bg-slate-950/40">
          <button
            onClick={() => handleNav('/')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-slate-800/50 transition cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
              Public Portal & Legal
            </span>
            <span className="text-[10px] text-slate-500">v1.2</span>
          </button>
        </div>
      </aside>
    </>
  );
};
