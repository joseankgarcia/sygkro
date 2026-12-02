import { inventoryMovementLabel } from './inventoryAuditFields';
import { positionKey } from '@/lib/supabase/inventoryPersistence';
import React, { useMemo } from 'react';
import {
  Package,
  Boxes,
  DollarSign,
  AlertTriangle,
  XCircle,
  Truck,
  MapPin,
  ArrowUpRight,
  ArrowDownRight,
  TrendingUp,
  Clock,
  ArrowRight,
  PlusCircle,
  Layers,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import type { InventoryMovement, Product } from '@/types/inventory';

interface DashboardOverviewPageProps {
  onNavigate: (route: string) => void;
}

interface AttentionNeededPanelProps {
  lowStock: Product[];
  outOfStock: Product[];
  onNavigate: (route: string) => void;
}

const AttentionNeededPanel: React.FC<AttentionNeededPanelProps> = ({ lowStock, outOfStock, onNavigate }) => (
  <div className="p-5 rounded-xl bg-card border border-border flex flex-col">
    <div className="flex items-center justify-between mb-3">
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-warning" />
        <h2 className="text-sm font-semibold text-primary">Attention Needed</h2>
      </div>
      <span className="text-[11px] px-2 py-0.5 rounded bg-warning-fill/10 text-warning border border-warning-border/20 font-medium">
        {lowStock.length + outOfStock.length} items
      </span>
    </div>

    <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[320px] pr-1">
      {outOfStock.map((p) => (
        <div
          key={positionKey(p)}
          onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
          className="p-2.5 rounded-lg bg-danger-surface/20 border border-danger-border-subtle/40 hover:border-danger-border-hover/60 cursor-pointer transition text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-accent-muted font-semibold">{p.sku}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-danger-fill/20 text-danger-muted font-medium">
              0 units
            </span>
          </div>
          <p className="text-secondary-strong font-medium truncate mt-1">{p.name}</p>
          <p className="text-[11px] text-danger mt-0.5">
            Out of Stock • Suggested Reorder: {p.reorder_quantity} {p.unit}
          </p>
        </div>
      ))}

      {lowStock.map((p) => (
        <div
          key={positionKey(p)}
          onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
          className="p-2.5 rounded-lg bg-warning-surface/20 border border-warning-border-subtle/40 hover:border-warning-border-hover/60 cursor-pointer transition text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono text-accent-muted font-semibold">{p.sku}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded bg-warning-fill/20 text-warning-muted font-medium">
              {p.quantity} {p.unit} left
            </span>
          </div>
          <p className="text-secondary-strong font-medium truncate mt-1">{p.name}</p>
          <p className="text-[11px] text-metric-detail mt-0.5">
            Threshold: {p.reorder_level} • Order: +{p.reorder_quantity} {p.unit}
          </p>
        </div>
      ))}

      {lowStock.length === 0 && outOfStock.length === 0 && (
        <div className="text-center py-12 text-muted-subtle text-xs">
          All inventory levels exceed minimum reorder safety limits.
        </div>
      )}
    </div>

    <button
      onClick={() => onNavigate('/dashboard/inventory?filter=low_stock')}
      className="mt-3 w-full text-center py-2 rounded-lg bg-card-hover hover:bg-control-hover text-xs text-accent font-medium transition"
    >
      Review Low Stock Reorder List
    </button>
  </div>
);

interface RecentActivityLedgerPanelProps {
  movements: InventoryMovement[];
  products: Product[];
  onNavigate: (route: string) => void;
}

const RecentActivityLedgerPanel: React.FC<RecentActivityLedgerPanelProps> = ({
  movements,
  products,
  onNavigate,
}) => (
  <div className="p-5 rounded-xl bg-card border border-border">
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-center gap-2">
        <Clock className="w-4 h-4 text-accent" />
        <h2 className="text-sm font-semibold text-primary">Recent Stock Activity Ledger</h2>
      </div>
      <button
        onClick={() => onNavigate('/dashboard/movements')}
        className="text-xs text-accent hover:text-accent-hover font-medium"
      >
        Full Transaction History
      </button>
    </div>

    <div className="divide-y divide-border/80">
      {movements.slice(0, 5).map((m) => {
        const product = products.find((p) => p.id === m.product_id && p.location_id === m.location_id && p.uom_id === m.uom_id);
        const delta = m.quantity_delta ?? m.quantity_after - m.quantity_before;
        const isPositive = delta > 0;
        return (
          <div key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  isPositive
                    ? 'bg-success-fill/15 text-success'
                    : 'bg-warning-fill/15 text-warning'
                }`}
              >
                {delta === 0 ? null : isPositive ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-secondary-strong">
                    {m.product_sku ?? product?.sku ?? 'Product'}
                  </span>
                  <span className="text-muted truncate max-w-xs sm:max-w-md">
                    {m.product_name ?? product?.name ?? 'Unavailable product'}
                  </span>
                </div>
                <div className="text-[11px] text-muted flex items-center gap-2 mt-0.5">
                  <span className="capitalize">{inventoryMovementLabel(m)}</span>
                  <span>•</span>
                  <span>{m.reason}</span>
                  {m.performer_name && (
                    <>
                      <span>•</span>
                      <span>by {m.performer_name}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="text-right shrink-0">
              <span
                className={`font-mono font-bold text-xs ${
                  delta === 0 ? 'text-muted' : isPositive ? 'text-success' : 'text-warning'
                }`}
              >
                {isPositive ? '+' + delta : delta}
              </span>
              <div className="text-[10px] text-muted">
                {m.quantity_before} → {m.quantity_after}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

export const DashboardOverviewPage: React.FC<DashboardOverviewPageProps> = ({ onNavigate }) => {
  const { products, categories, suppliers, locations, movements, organization, currentUser } = useInventoryStore();

  const metrics = useMemo(() => {
    const active = products.filter((p) => p.status === 'active');
    const totalUnits = active.reduce((sum, p) => sum + p.quantity, 0);
    const totalValuation = active.reduce((sum, p) => sum + p.quantity * p.cost, 0);
    const totalSalesPotential = active.reduce((sum, p) => sum + p.quantity * p.selling_price, 0);
    
    const lowStock = active.filter((p) => p.quantity > 0 && p.quantity <= p.reorder_level);
    const outOfStock = active.filter((p) => p.quantity <= 0);

    // Category breakdown
    const categoryStats = categories.map((cat) => {
      const catProducts = active.filter((p) => p.category_id === cat.id);
      const units = catProducts.reduce((sum, p) => sum + p.quantity, 0);
      const value = catProducts.reduce((sum, p) => sum + p.quantity * p.cost, 0);
      return {
        name: cat.name,
        count: catProducts.length,
        units,
        value,
        percentage: totalValuation > 0 ? (value / totalValuation) * 100 : 0,
      };
    }).sort((a, b) => b.value - a.value);

    return {
      activeCount: active.length,
      totalUnits,
      totalValuation,
      totalSalesPotential,
      lowStock,
      outOfStock,
      categoryStats,
    };
  }, [products, categories]);

  if (currentUser.role === 'server') {
    return (
      <div className="space-y-6">
        <div className="mx-auto max-w-2xl space-y-6 py-8 text-center">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">Server Dashboard</h1>
            <p className="mt-2 text-sm text-muted">
              Update stock levels for items that need attention or view the full current inventory.
            </p>
          </div>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <button
              onClick={() => onNavigate('/dashboard/inventory?filter=low_stock')}
              className="inline-flex h-11 items-center justify-center rounded-lg bg-accent-action px-5 text-sm font-medium text-on-accent transition hover:bg-accent-action-hover"
            >
              Update Inventory
            </button>
            <button
              onClick={() => onNavigate('/dashboard/inventory')}
              className="inline-flex h-11 items-center justify-center rounded-lg border border-border-strong bg-card-hover px-5 text-sm font-medium text-secondary-strong transition hover:bg-control-hover"
            >
              View Current Inventory
            </button>
          </div>
        </div>
        <AttentionNeededPanel
          lowStock={metrics.lowStock}
          outOfStock={metrics.outOfStock}
          onNavigate={onNavigate}
        />
        <RecentActivityLedgerPanel movements={movements} products={products} onNavigate={onNavigate} />
      </div>
    );
  }

  if (currentUser.role === 'guest') {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-8 text-center">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">Current Inventory</h1>
          <p className="mt-2 text-sm text-muted">View the current on-hand inventory.</p>
        </div>
        <button
          onClick={() => onNavigate('/dashboard/inventory')}
          className="inline-flex h-11 items-center justify-center rounded-lg bg-accent-action px-5 text-sm font-medium text-on-accent transition hover:bg-accent-action-hover"
        >
          View Current Inventory
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner / Welcome */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
            Inventory Operations Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            Real-time stock valuation, SKU health metrics, and ledger activity for {organization.name}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => onNavigate('/dashboard/inventory/new')}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap h-10 px-3 rounded-lg bg-accent-action hover:bg-accent-action-hover text-on-accent text-xs sm:text-sm font-medium transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>Add Product</span>
          </button>
          <button
            onClick={() => onNavigate('/dashboard/reports')}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap h-10 px-3 rounded-lg bg-card-hover hover:bg-control-hover text-secondary-strong text-xs sm:text-sm font-medium border border-border-strong transition cursor-pointer"
          >
            Reports
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Products */}
        <div className="p-4 rounded-xl bg-card border border-border/80 shadow-xs">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-medium text-metric-label">Active Products</span>
            <Package className="w-4 h-4 text-accent" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-primary">{metrics.activeCount}</span>
            <span className="text-xs text-muted font-mono">SKUs</span>
          </div>
          <p className="text-[11px] text-metric-detail mt-1">Across {categories.length} categories</p>
        </div>

        {/* Total Inventory Units */}
        <div className="p-4 rounded-xl bg-card border border-border/80 shadow-xs">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-medium text-metric-label">Total On-Hand Units</span>
            <Boxes className="w-4 h-4 text-success" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-primary">{metrics.totalUnits.toLocaleString()}</span>
            <span className="text-xs text-muted font-mono">units</span>
          </div>
          <p className="text-[11px] text-metric-detail mt-1">Stored in {locations.length} warehouse locations</p>
        </div>

        {/* Total Inventory Valuation */}
        <div className="p-4 rounded-xl bg-card border border-border/80 shadow-xs">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-medium text-metric-label">Asset Valuation (Cost)</span>
            <DollarSign className="w-4 h-4 text-warning" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-primary">
              ${metrics.totalValuation.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </span>
            <span className="text-[11px] text-success font-medium">
              ${metrics.totalSalesPotential.toLocaleString('en-US', { maximumFractionDigits: 0 })} MSRP
            </span>
          </div>
          <p className="text-[11px] text-metric-detail mt-1">Calculated based on landed unit cost</p>
        </div>

        {/* Critical Stock Alerts */}
        <div
          onClick={() => onNavigate('/dashboard/inventory?filter=low_stock')}
          className="p-4 rounded-xl bg-card border border-border/80 shadow-xs cursor-pointer hover:border-border-strong transition"
        >
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-medium text-metric-label">Requires Reorder</span>
            <AlertTriangle className="w-4 h-4 text-warning" />
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <div className="flex items-center gap-1">
              <span className="text-2xl font-bold text-warning">{metrics.lowStock.length}</span>
              <span className="text-[10px] text-metric-label uppercase font-mono">Low</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-2xl font-bold text-danger">{metrics.outOfStock.length}</span>
              <span className="text-[10px] text-metric-label uppercase font-mono">Empty</span>
            </div>
          </div>
          <p className="text-[11px] text-metric-detail mt-1 flex items-center justify-between">
            <span>Critical stock thresholds</span>
            <ArrowRight className="w-3 h-3 text-accent" />
          </p>
        </div>
      </div>

      {/* Main Grid: Category Valuation Chart & Critical Items */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Category Breakdown (2 Cols) */}
        <div className="lg:col-span-2 p-5 rounded-xl bg-card border border-border">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold text-primary">Inventory Value by Category</h2>
            </div>
            <button
              onClick={() => onNavigate('/dashboard/categories')}
              className="text-xs text-accent hover:text-accent-hover font-medium"
            >
              View All Categories
            </button>
          </div>

          <div className="space-y-3.5">
            {metrics.categoryStats.slice(0, 5).map((cat, idx) => (
              <div key={cat.name} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-secondary-strong">{cat.name}</span>
                    <span className="text-[11px] text-metric-detail font-mono">
                      ({cat.units} units in {cat.count} SKUs)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-primary font-mono">
                      ${cat.value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                    </span>
                    <span className="text-[11px] text-muted font-mono w-10 text-right">
                      {cat.percentage.toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="h-2 w-full bg-card-hover rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      idx === 0
                        ? 'bg-chart-primary'
                        : idx === 1
                        ? 'bg-chart-secondary'
                        : idx === 2
                        ? 'bg-chart-tertiary'
                        : 'bg-chart-quaternary'
                    }`}
                    style={{ width: `${Math.max(4, cat.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Warehouse Locations quick stats */}
          <div className="mt-6 pt-4 border-t border-border grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            {locations.slice(0, 4).map((loc) => {
              const locCount = products.filter((p) => p.location_id === loc.id).length;
              return (
                <div key={loc.id} className="p-2 bg-page/60 rounded-lg border border-border/80">
                  <span className="text-[10px] font-mono text-accent font-semibold block uppercase">
                    {loc.code}
                  </span>
                  <span className="text-xs text-secondary-strong font-medium truncate block mt-0.5" title={loc.name}>
                    {loc.name.split(' ')[0]}
                  </span>
                  <span className="text-[11px] text-muted">{locCount} SKUs</span>
                </div>
              );
            })}
          </div>
        </div>

        <AttentionNeededPanel
          lowStock={metrics.lowStock}
          outOfStock={metrics.outOfStock}
          onNavigate={onNavigate}
        />
      </div>

      {/* Recent Inventory Activity Ledger Preview */}
      <RecentActivityLedgerPanel movements={movements} products={products} onNavigate={onNavigate} />
    </div>
  );
};
