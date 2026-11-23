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

interface DashboardOverviewPageProps {
  onNavigate: (route: string) => void;
}

export const DashboardOverviewPage: React.FC<DashboardOverviewPageProps> = ({ onNavigate }) => {
  const { products, categories, suppliers, locations, movements, organization } = useInventoryStore();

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

  return (
    <div className="space-y-6">
      {/* Top Banner / Welcome */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="app-page-title">
            Inventory Operations Dashboard
          </h1>
          <p className="app-page-description">
            Real-time stock valuation, SKU health metrics, and ledger activity for {organization.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => onNavigate('/dashboard/inventory/new')}
            className="app-button-primary"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>Add Product</span>
          </button>
          <button
            onClick={() => onNavigate('/dashboard/reports')}
            className="app-button-secondary"
          >
            Reports
          </button>
        </div>
      </div>

      {/* Inventory metrics */}
      <div className="app-panel grid grid-cols-1 min-[380px]:grid-cols-2 xl:grid-cols-4 gap-px overflow-hidden bg-border">
        {/* Total Products */}
        <div className="min-w-0 bg-card p-4">
          <div className="flex items-center justify-between gap-2 text-muted">
            <span className="text-xs font-medium text-metric-label">Active Products</span>
            <Package className="w-4 h-4 text-accent" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-2xl font-semibold tabular-nums text-primary">{metrics.activeCount}</span>
            <span className="text-xs text-muted font-mono">SKUs</span>
          </div>
          <p className="text-[11px] text-metric-detail mt-1">Across {categories.length} categories</p>
        </div>

        {/* Total Inventory Units */}
        <div className="min-w-0 bg-card p-4">
          <div className="flex items-center justify-between gap-2 text-muted">
            <span className="text-xs font-medium text-metric-label">Total On-Hand Units</span>
            <Boxes className="h-4 w-4 shrink-0 text-muted-subtle" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-2xl font-semibold tabular-nums text-primary">{metrics.totalUnits.toLocaleString()}</span>
            <span className="text-xs text-muted font-mono">units</span>
          </div>
          <p className="text-[11px] text-metric-detail mt-1">Stored in {locations.length} warehouse locations</p>
        </div>

        {/* Total Inventory Valuation */}
        <div className="min-w-0 bg-card p-4">
          <div className="flex items-center justify-between gap-2 text-muted">
            <span className="text-xs font-medium text-metric-label">Asset Valuation (Cost)</span>
            <DollarSign className="h-4 w-4 shrink-0 text-muted-subtle" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-2xl font-semibold tabular-nums text-primary">
              ${metrics.totalValuation.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </span>
            <span className="text-xs text-muted font-medium tabular-nums">
              ${metrics.totalSalesPotential.toLocaleString('en-US', { maximumFractionDigits: 0 })} MSRP
            </span>
          </div>
          <p className="text-[11px] text-metric-detail mt-1">Calculated based on landed unit cost</p>
        </div>

        {/* Critical Stock Alerts */}
        <button
          type="button"
          onClick={() => onNavigate('/dashboard/inventory?filter=low_stock')}
          className="min-w-0 bg-card p-4 text-left cursor-pointer transition-colors hover:bg-card-hover focus-visible:-outline-offset-2"
        >
          <span className="flex items-center justify-between gap-2 text-muted">
            <span className="text-xs font-medium text-metric-label">Requires Reorder</span>
            <AlertTriangle className="w-4 h-4 text-warning" />
          </span>
          <span className="mt-2 flex items-baseline gap-3">
            <span className="flex items-center gap-1">
              <span className="text-2xl font-semibold tabular-nums text-warning">{metrics.lowStock.length}</span>
              <span className="text-[10px] text-metric-label uppercase font-mono">Low</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="text-2xl font-semibold tabular-nums text-danger">{metrics.outOfStock.length}</span>
              <span className="text-[10px] text-metric-label uppercase font-mono">Empty</span>
            </span>
          </span>
          <span className="text-[11px] text-metric-detail mt-1 flex items-center justify-between">
            <span>Critical stock thresholds</span>
            <ArrowRight className="w-3 h-3 text-accent" />
          </span>
        </button>
      </div>

      {/* Main Grid: Category Valuation Chart & Critical Items */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Category Breakdown (2 Cols) */}
        <div className="lg:col-span-2 p-5 app-panel">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-accent" />
              <h2 className="app-section-title">Inventory Value by Category</h2>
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

        {/* Low Stock Watchlist (1 Col) */}
        <div className="p-5 app-panel flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-warning" />
              <h2 className="app-section-title">Attention Needed</h2>
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded bg-warning-fill/10 text-warning border border-warning-border/20 font-medium">
              {metrics.lowStock.length + metrics.outOfStock.length} items
            </span>
          </div>

          <div className="flex-1 divide-y divide-border overflow-y-auto max-h-80">
            {metrics.outOfStock.map((p) => (
              <button
                type="button"
                key={positionKey(p)}
                onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
                className="w-full rounded-md px-2.5 py-3 text-left text-xs transition-colors hover:bg-card-hover cursor-pointer focus-visible:-outline-offset-2"
              >
                <span className="flex items-center justify-between">
                  <span className="font-mono text-accent-muted font-semibold">{p.sku}</span>
                  <span className="text-xs px-1.5 py-0.5 rounded bg-danger-fill/20 text-danger-muted font-medium">
                    0 units
                  </span>
                </span>
                <span className="block text-secondary-strong font-medium break-words mt-1">{p.name}</span>
                <span className="block text-[11px] text-danger mt-0.5">
                  Out of Stock • Suggested Reorder: {p.reorder_quantity} {p.unit}
                </span>
              </button>
            ))}

            {metrics.lowStock.map((p) => (
              <button
                type="button"
                key={positionKey(p)}
                onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
                className="w-full rounded-md px-2.5 py-3 text-left text-xs transition-colors hover:bg-card-hover cursor-pointer focus-visible:-outline-offset-2"
              >
                <span className="flex items-center justify-between">
                  <span className="font-mono text-accent-muted font-semibold">{p.sku}</span>
                  <span className="text-xs px-1.5 py-0.5 rounded bg-warning-fill/20 text-warning-muted font-medium">
                    {p.quantity} {p.unit} left
                  </span>
                </span>
                <span className="block text-secondary-strong font-medium break-words mt-1">{p.name}</span>
                <span className="block text-[11px] text-metric-detail mt-0.5">
                  Threshold: {p.reorder_level} • Order: +{p.reorder_quantity} {p.unit}
                </span>
              </button>
            ))}

            {metrics.lowStock.length === 0 && metrics.outOfStock.length === 0 && (
              <div className="text-center py-12 text-muted-subtle text-xs">
                All inventory levels exceed minimum reorder safety limits.
              </div>
            )}
          </div>

          <button
            onClick={() => onNavigate('/dashboard/inventory?filter=low_stock')}
            className="app-button-secondary mt-3 w-full"
          >
            Review Low Stock Reorder List
          </button>
        </div>
      </div>

      {/* Recent Inventory Activity Ledger Preview */}
      <div className="p-5 app-panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-accent" />
            <h2 className="app-section-title">Recent Stock Activity Ledger</h2>
          </div>
          <button
            onClick={() => onNavigate('/dashboard/movements')}
            className="text-xs text-accent hover:text-accent-hover font-medium"
          >
            Full Transaction History
          </button>
        </div>

        <div className="divide-y divide-border/80">
          {movements.length === 0 && <p className="py-2 text-sm text-muted">No recent stock activity.</p>}
          {movements.slice(0, 5).map((m) => {
            const product = products.find((p) => p.id === m.product_id && p.location_id === m.location_id && p.uom_id === m.uom_id);
            const isPositive = m.movement_type === 'stock_in' || m.movement_type === 'return';
            return (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isPositive
                        ? 'bg-success-fill/15 text-success'
                        : 'bg-warning-fill/15 text-warning'
                    }`}
                  >
                    {isPositive ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-secondary-strong">
                        {product ? product.sku : 'Product'}
                      </span>
                      <span className="wrap-anywhere text-muted">
                        {product?.name || m.reason}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted">
                      <span className="capitalize">{m.movement_type.replace('_', ' ')}</span>
                      <span>•</span>
                      <span className="wrap-anywhere">{m.reason}</span>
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
                      isPositive ? 'text-success' : 'text-warning'
                    }`}
                  >
                    {isPositive ? `+${m.quantity}` : `-${m.quantity}`}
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
    </div>
  );
};
