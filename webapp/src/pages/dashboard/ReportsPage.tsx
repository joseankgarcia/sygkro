import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  Layers,
  MapPin,
  Truck,
  AlertTriangle,
  DollarSign,
  TrendingUp,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface ReportsPageProps {
  onNavigate: (route: string) => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ onNavigate }) => {
  const { products, categories, suppliers, locations } = useInventoryStore();
  const [activeReport, setActiveReport] = useState<'valuation' | 'low_stock' | 'location' | 'category' | 'supplier'>('valuation');

  const activeProducts = products.filter((p) => p.status === 'active');

  const valuationMetrics = useMemo(() => {
    const totalCost = activeProducts.reduce((sum, p) => sum + p.quantity * p.cost, 0);
    const totalRetail = activeProducts.reduce((sum, p) => sum + p.quantity * p.selling_price, 0);
    const potentialProfit = totalRetail - totalCost;
    const margin = totalRetail > 0 ? ((potentialProfit / totalRetail) * 100).toFixed(1) : '0.0';

    return { totalCost, totalRetail, potentialProfit, margin };
  }, [activeProducts]);

  const downloadCSVReport = (reportType: string) => {
    let headers: string[] = [];
    let rows: string[][] = [];
    let filename = `Sygkro_${reportType}_Report.csv`;

    if (reportType === 'valuation') {
      headers = ['SKU', 'Product Name', 'Quantity', 'Unit Cost ($)', 'Selling Price ($)', 'Total Asset Cost ($)', 'Total MSRP Value ($)'];
      rows = activeProducts.map((p) => [
        `"${p.sku}"`,
        `"${p.name.replace(/"/g, '""')}"`,
        p.quantity.toString(),
        p.cost.toFixed(2),
        p.selling_price.toFixed(2),
        (p.quantity * p.cost).toFixed(2),
        (p.quantity * p.selling_price).toFixed(2),
      ]);
    } else if (reportType === 'low_stock') {
      headers = ['SKU', 'Product Name', 'Current Stock', 'Safety Level', 'Reorder Qty', 'Supplier', 'Status'];
      rows = activeProducts
        .filter((p) => p.quantity <= p.reorder_level)
        .map((p) => {
          const s = suppliers.find((sup) => sup.id === p.supplier_id);
          return [
            `"${p.sku}"`,
            `"${p.name.replace(/"/g, '""')}"`,
            p.quantity.toString(),
            p.reorder_level.toString(),
            p.reorder_quantity.toString(),
            `"${s?.name || 'Direct Procurement'}"`,
            p.quantity <= 0 ? 'Out of Stock' : 'Low Stock',
          ];
        });
    } else if (reportType === 'category') {
      headers = ['Category Name', 'Total SKUs', 'On-Hand Units', 'Asset Valuation ($)'];
      rows = categories.map((c) => {
        const catProds = activeProducts.filter((p) => p.category_id === c.id);
        const units = catProds.reduce((sum, p) => sum + p.quantity, 0);
        const val = catProds.reduce((sum, p) => sum + p.quantity * p.cost, 0);
        return [`"${c.name}"`, catProds.length.toString(), units.toString(), val.toFixed(2)];
      });
    } else if (reportType === 'location') {
      headers = ['Warehouse Code', 'Warehouse Name', 'Total SKUs', 'On-Hand Units', 'Valuation ($)'];
      rows = locations.map((l) => {
        const locProds = activeProducts.filter((p) => p.location_id === l.id);
        const units = locProds.reduce((sum, p) => sum + p.quantity, 0);
        const val = locProds.reduce((sum, p) => sum + p.quantity * p.cost, 0);
        return [`"${l.code}"`, `"${l.name}"`, locProds.length.toString(), units.toString(), val.toFixed(2)];
      });
    }

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
            Operational Inventory Reports
          </h1>
          <p className="text-muted mt-0.5">
            Audit-grade accounting reports, capital valuation, stock distribution & CSV exports
          </p>
        </div>

        <button
          onClick={() => downloadCSVReport(activeReport)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-action hover:bg-accent-action-hover text-on-accent font-medium transition cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Export Active Report (.CSV)</span>
        </button>
      </div>

      {/* Report tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setActiveReport('valuation')}
          className={`px-3 py-2 rounded-lg font-medium transition cursor-pointer ${
            activeReport === 'valuation'
              ? 'bg-accent-action text-on-accent shadow-xs'
              : 'bg-control-muted border border-border text-secondary hover:text-primary'
          }`}
        >
          Inventory Valuation & Margins
        </button>
        <button
          onClick={() => setActiveReport('low_stock')}
          className={`px-3 py-2 rounded-lg font-medium transition cursor-pointer ${
            activeReport === 'low_stock'
              ? 'bg-accent-action text-on-accent shadow-xs'
              : 'bg-control-muted border border-border text-secondary hover:text-primary'
          }`}
        >
          Critical Replenishment Watchlist
        </button>
        <button
          onClick={() => setActiveReport('category')}
          className={`px-3 py-2 rounded-lg font-medium transition cursor-pointer ${
            activeReport === 'category'
              ? 'bg-accent-action text-on-accent shadow-xs'
              : 'bg-control-muted border border-border text-secondary hover:text-primary'
          }`}
        >
          Category Distribution
        </button>
        <button
          onClick={() => setActiveReport('location')}
          className={`px-3 py-2 rounded-lg font-medium transition cursor-pointer ${
            activeReport === 'location'
              ? 'bg-accent-action text-on-accent shadow-xs'
              : 'bg-control-muted border border-border text-secondary hover:text-primary'
          }`}
        >
          Warehouse Facilities Balance
        </button>
      </div>

      {/* Report 1: Valuation */}
      {activeReport === 'valuation' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-card border border-border">
              <span className="text-metric-label">Total Asset Landed Cost</span>
              <p className="text-xl font-bold text-primary font-mono mt-1">
                ${valuationMetrics.totalCost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-card border border-border">
              <span className="text-metric-label">Total Retail / MSRP Value</span>
              <p className="text-xl font-bold text-success font-mono mt-1">
                ${valuationMetrics.totalRetail.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-card border border-border">
              <span className="text-metric-label">Unrealized Gross Margin</span>
              <p className="text-xl font-bold text-accent font-mono mt-1">
                ${valuationMetrics.potentialProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-card border border-border">
              <span className="text-metric-label">Blended Portfolio Margin</span>
              <p className="text-xl font-bold text-primary font-mono mt-1">
                {valuationMetrics.margin}%
              </p>
            </div>
          </div>

          {/* Top 10 High Value SKUs Table */}
          <div className="rounded-xl bg-card border border-border overflow-hidden">
            <div className="p-3 bg-panel-inset border-b border-border font-semibold text-primary">
              Highest Capital Value SKUs
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border text-muted">
                  <th className="p-3">SKU</th>
                  <th className="p-3">Product Name</th>
                  <th className="p-3 text-right">Units</th>
                  <th className="p-3 text-right">Landed Cost</th>
                  <th className="p-3 text-right">Selling Price</th>
                  <th className="p-3 text-right">Asset Valuation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {[...activeProducts]
                  .sort((a, b) => b.quantity * b.cost - a.quantity * a.cost)
                  .slice(0, 8)
                  .map((p) => (
                    <tr key={p.id} className="hover:bg-card-hover/40">
                      <td className="p-3 font-mono font-bold text-accent-muted">{p.sku}</td>
                      <td className="p-3 text-primary">{p.name}</td>
                      <td className="p-3 text-right font-mono">{p.quantity} {p.unit}</td>
                      <td className="p-3 text-right font-mono">${p.cost.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono text-success">${p.selling_price.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-bold text-primary">
                        ${(p.quantity * p.cost).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Report 2: Low Stock */}
      {activeReport === 'low_stock' && (
        <div className="rounded-xl bg-card border border-border overflow-hidden">
          <div className="p-3 bg-panel-inset border-b border-border font-semibold text-primary flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-warning" />
            <span>Replenishment Priority Table</span>
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="p-3">SKU</th>
                <th className="p-3">Product Name</th>
                <th className="p-3 text-right">Stock Level</th>
                <th className="p-3 text-right">Min Threshold</th>
                <th className="p-3 text-right">Recommended Order</th>
                <th className="p-3">Supplier</th>
                <th className="p-3 text-right">Est. Restock Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {activeProducts
                .filter((p) => p.quantity <= p.reorder_level)
                .map((p) => {
                  const s = suppliers.find((sup) => sup.id === p.supplier_id);
                  const restockCost = p.reorder_quantity * p.cost;
                  return (
                    <tr key={p.id} className="hover:bg-card-hover/40">
                      <td className="p-3 font-mono font-bold text-accent-muted">{p.sku}</td>
                      <td className="p-3 text-primary">{p.name}</td>
                      <td className="p-3 text-right font-mono font-bold text-warning">{p.quantity} {p.unit}</td>
                      <td className="p-3 text-right font-mono text-muted">{p.reorder_level}</td>
                      <td className="p-3 text-right font-mono font-bold text-accent-muted">+{p.reorder_quantity}</td>
                      <td className="p-3 text-secondary">{s?.name || 'Direct'}</td>
                      <td className="p-3 text-right font-mono text-primary">
                        ${restockCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}

      {/* Report 3: Category Breakdown */}
      {activeReport === 'category' && (
        <div className="rounded-xl bg-card border border-border overflow-hidden">
          <div className="p-3 bg-panel-inset border-b border-border font-semibold text-primary">
            Category Asset Distribution
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="p-3">Category</th>
                <th className="p-3 text-right">SKU Count</th>
                <th className="p-3 text-right">On-Hand Units</th>
                <th className="p-3 text-right">Inventory Valuation</th>
                <th className="p-3 text-right">Portfolio Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {categories.map((c) => {
                const catProds = activeProducts.filter((p) => p.category_id === c.id);
                const units = catProds.reduce((sum, p) => sum + p.quantity, 0);
                const val = catProds.reduce((sum, p) => sum + p.quantity * p.cost, 0);
                const share = valuationMetrics.totalCost > 0 ? (val / valuationMetrics.totalCost) * 100 : 0;

                return (
                  <tr key={c.id} className="hover:bg-card-hover/40">
                    <td className="p-3 font-semibold text-primary">{c.name}</td>
                    <td className="p-3 text-right font-mono">{catProds.length}</td>
                    <td className="p-3 text-right font-mono">{units.toLocaleString()}</td>
                    <td className="p-3 text-right font-mono font-bold text-primary">
                      ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="p-3 text-right font-mono text-accent">{share.toFixed(1)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Report 4: Location Facilities */}
      {activeReport === 'location' && (
        <div className="rounded-xl bg-card border border-border overflow-hidden">
          <div className="p-3 bg-panel-inset border-b border-border font-semibold text-primary">
            Facility Inventory Balance
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="p-3">Warehouse Code</th>
                <th className="p-3">Facility Name</th>
                <th className="p-3 text-right">Assigned SKUs</th>
                <th className="p-3 text-right">Total Units</th>
                <th className="p-3 text-right">Facility Asset Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {locations.map((l) => {
                const locProds = activeProducts.filter((p) => p.location_id === l.id);
                const units = locProds.reduce((sum, p) => sum + p.quantity, 0);
                const val = locProds.reduce((sum, p) => sum + p.quantity * p.cost, 0);

                return (
                  <tr key={l.id} className="hover:bg-card-hover/40">
                    <td className="p-3 font-mono font-bold text-location">{l.code}</td>
                    <td className="p-3 font-medium text-primary">{l.name}</td>
                    <td className="p-3 text-right font-mono">{locProds.length}</td>
                    <td className="p-3 text-right font-mono">{units.toLocaleString()}</td>
                    <td className="p-3 text-right font-mono font-bold text-primary">
                      ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
