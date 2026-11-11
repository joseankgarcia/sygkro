import { positionKey } from '@/lib/supabase/inventoryPersistence';
import React, { useState, useMemo } from 'react';
import {
  ArrowDownUp,
  ArrowUpRight,
  ArrowDownRight,
  Filter,
  Search,
  Calendar,
  Layers,
  FileSpreadsheet,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { MovementType } from '@/types/inventory';

interface StockMovementsPageProps {
  onNavigate: (route: string) => void;
}

export const StockMovementsPage: React.FC<StockMovementsPageProps> = ({ onNavigate }) => {
  const { movements, products, locations } = useInventoryStore();
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState<MovementType | 'all'>('all');

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      if (selectedType !== 'all' && m.movement_type !== selectedType) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const p = products.find((prod) => prod.id === m.product_id);
        const match =
          (p && (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))) ||
          m.reason.toLowerCase().includes(q) ||
          (m.reference && m.reference.toLowerCase().includes(q)) ||
          (m.performer_name && m.performer_name.toLowerCase().includes(q));
        if (!match) return false;
      }

      return true;
    });
  }, [movements, search, selectedType, products]);

  const exportMovementsCSV = () => {
    const headers = ['Timestamp', 'Product SKU', 'Movement Type', 'Quantity', 'Before', 'After', 'Reason', 'Reference', 'User'];
    const rows = filteredMovements.map((m) => {
      const p = products.find((prod) => prod.id === m.product_id);
      return [
        `"${m.created_at}"`,
        `"${p?.sku || ''}"`,
        `"${m.movement_type}"`,
        m.quantity,
        m.quantity_before,
        m.quantity_after,
        `"${m.reason.replace(/"/g, '""')}"`,
        `"${m.reference || ''}"`,
        `"${m.performer_name || ''}"`,
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Sygkro_Ledger_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
            Inventory Movements Ledger
          </h1>
          <p className="text-muted mt-0.5">
            Immutable transaction history of every stock-in, dispatch, transfer, and cycle adjustment
          </p>
        </div>

        <button
          onClick={exportMovementsCSV}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-control hover:bg-control-hover text-secondary-strong font-medium border border-border-strong transition cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-accent" />
          <span>Export Ledger CSV</span>
        </button>
      </div>

      {/* Filter row */}
      <div className="p-4 rounded-xl bg-card border border-border flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by SKU, product name, reason, PO #, or user..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-control-inset border border-border text-on-control placeholder-muted-subtle focus:outline-hidden focus:border-focus"
          />
        </div>

        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value as any)}
          className="rounded-lg bg-control-inset border border-border px-3 py-2 text-secondary focus:outline-hidden"
        >
          <option value="all">All Movement Types ({movements.length})</option>
          <option value="stock_in">Stock In</option>
          <option value="stock_out">Stock Out</option>
          <option value="adjustment">Cycle Adjustment</option>
          <option value="transfer">Warehouse Transfer</option>
          <option value="return">Return</option>
          <option value="damaged">Damaged</option>
          <option value="lost">Lost</option>
        </select>
      </div>

      {/* Ledger Table */}
      <div className="rounded-xl bg-card border border-border overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-panel-inset/70 text-muted font-medium">
                <th className="p-3">Type</th>
                <th className="p-3">Product / SKU</th>
                <th className="p-3">Location</th>
                <th className="p-3 text-right">Delta</th>
                <th className="p-3 text-right">Balance</th>
                <th className="p-3">Reason / Reference</th>
                <th className="p-3">Recorded By</th>
                <th className="p-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-subtle">
                    No movement records matching filter criteria.
                  </td>
                </tr>
              ) : (
                filteredMovements.map((m) => {
                  const p = products.find((prod) => prod.id === m.product_id);
                  const loc = locations.find((l) => l.id === m.location_id);
                  const isPositive = m.quantity_delta != null ? m.quantity_delta >= 0 : m.quantity_after >= m.quantity_before;

                  return (
                    <tr key={m.id} className="hover:bg-card-hover/40 transition">
                      <td className="p-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium capitalize ${
                            isPositive
                              ? 'bg-success-fill/15 text-success-muted'
                              : m.movement_type === 'adjustment'
                              ? 'bg-info-fill/15 text-info-muted'
                              : 'bg-warning-fill/15 text-warning-muted'
                          }`}
                        >
                          {isPositive ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3" />
                          )}
                          {m.movement_type.replace('_', ' ')}
                        </span>
                      </td>

                      <td className="p-3 font-mono">
                        {p ? (
                          <button
                            onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
                            className="text-left font-bold text-accent-muted hover:underline cursor-pointer"
                          >
                            {p.sku}
                            <span className="block text-[10px] text-secondary font-sans font-normal truncate max-w-[200px]">
                              {p.name}
                            </span>
                          </button>
                        ) : (
                          <span className="text-muted-subtle">Product #{m.product_id}</span>
                        )}
                      </td>

                      <td className="p-3">
                        {loc ? (
                          <span className="font-mono text-location">{loc.code}</span>
                        ) : (
                          <span className="text-muted-subtle">—</span>
                        )}
                      </td>

                      <td className="p-3 text-right font-mono font-bold">
                        <span className={isPositive ? 'text-success' : 'text-warning'}>
                          {isPositive ? `+${m.quantity}` : `-${m.quantity}`}
                        </span>
                      </td>

                      <td className="p-3 text-right font-mono text-muted">
                        {m.quantity_before} → <strong className="text-primary">{m.quantity_after}</strong>
                      </td>

                      <td className="p-3 max-w-xs">
                        <p className="text-secondary-strong truncate">{m.reason}</p>
                        {m.reference && (
                          <p className="text-[10px] font-mono text-accent">Ref: {m.reference}</p>
                        )}
                      </td>

                      <td className="p-3 text-secondary whitespace-nowrap">
                        {m.performer_name || 'System Operator'}
                      </td>

                      <td className="p-3 text-right font-mono text-muted whitespace-nowrap">
                        {new Date(m.created_at).toLocaleDateString()} {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
