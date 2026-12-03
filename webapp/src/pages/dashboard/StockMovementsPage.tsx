import { positionKey } from '@/lib/supabase/inventoryPersistence';
import React, { useState, useMemo } from 'react';
import {
  ArrowUpRight,
  ArrowDownRight,
  Search,
  FileSpreadsheet,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { INVENTORY_REASON_LABELS, MovementType } from '@/types/inventory';
import { inventoryMovementLabel, inventoryReferenceLabel } from './inventoryAuditFields';

const csvText = (value: string) => {
  const safe = /^[\s\x00-\x1f]*[=+\-@]/u.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
};

interface StockMovementsPageProps {
  onNavigate: (route: string) => void;
}

export const StockMovementsPage: React.FC<StockMovementsPageProps> = ({ onNavigate }) => {
  const { movements, products, locations } = useInventoryStore();
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState<MovementType | 'all'>('all');

  const productsById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const productsByPosition = useMemo(() => new Map(products.map(p => [positionKey(p), p])), [products]);
  const locationsById = useMemo(() => new Map(locations.map(location => [location.id, location])), [locations]);

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      if (selectedType !== 'all' && m.movement_type !== selectedType) return false;

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const product = productsById.get(m.product_id);
        const fields = [
          m.product_name ?? product?.name,
          m.product_sku ?? product?.sku,
          m.reason,
          m.reason_code ? INVENTORY_REASON_LABELS[m.reason_code] : undefined,
          m.source,
          m.reference,
          m.reference_type ? inventoryReferenceLabel(m.reference_type) : undefined,
          m.performer_name,
          m.performed_by,
          m.initials,
          m.recorded_by_initials,
          m.counted_by_name,
          m.reverses_event_id,
        ];
        if (!fields.some(value => value?.toLowerCase().includes(q))) return false;
      }

      return true;
    });
  }, [movements, search, selectedType, productsById]);

  const exportMovementsCSV = () => {
    const headers = [
      'Recorded At', 'Inventory Date', 'Source', 'Product Name', 'Product SKU', 'Movement Type',
      'Reason Code', 'Quantity', 'Before', 'After', 'Notes', 'Reference Type', 'PO (Purchase Order) / Reference #',
      'Counted By', 'Corrects Event', 'Initials', 'Recorded By', 'Actor ID', 'Transaction ID',
      'Location', 'Location ID', 'Product Name Source', 'Signed Quantity Change',
    ];
    const rows = filteredMovements.map(m => {
      const product = productsById.get(m.product_id);
      const location = locationsById.get(m.location_id ?? '');
      return [
        csvText(m.created_at), csvText(m.inventory_date ?? ''), csvText(m.source ?? 'system'),
        csvText(m.product_name ?? product?.name ?? ''), csvText(m.product_sku ?? product?.sku ?? ''),
        csvText(m.movement_type), csvText(m.reason_code ? INVENTORY_REASON_LABELS[m.reason_code] : 'Other'),
        m.quantity, m.quantity_before, m.quantity_after, csvText(m.reason), csvText(m.reference_type ?? ''),
        csvText(m.reference ?? ''), csvText(m.counted_by_name ?? ''), csvText(m.reverses_event_id ?? ''),
        csvText(m.recorded_by_initials ?? m.initials ?? ''), csvText(m.performer_name ?? ''),
        csvText(m.performed_by ?? ''), csvText(m.id), csvText(location?.name ?? ''),
        csvText(m.location_id ?? ''),
        csvText(m.product_name_is_current || (!m.product_name && product) ? 'Current catalog' : m.product_name ? 'Recorded at transaction' : ''),
        m.quantity_delta ?? m.quantity_after - m.quantity_before,
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Sygkro_Ledger_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
            placeholder="Search by SKU, product name, reason, PO (Purchase Order) / reference, or initials..."
            aria-label="Search inventory movements"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-control-inset border border-border text-on-control placeholder-muted-subtle focus:outline-hidden focus:border-focus"
          />
        </div>

        <select
          aria-label="Movement type"
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value as MovementType | 'all')}
          className="rounded-lg bg-control-inset border border-border px-3 py-2 text-secondary focus:outline-hidden"
        >
          <option value="all">All Movement Types ({movements.length})</option>
          <option value="initial">Product Creation</option>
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
        <div className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-focus" role="region" aria-label="Inventory ledger" tabIndex={0}>
          <table className="w-full min-w-[850px] text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-panel-inset/70 text-muted font-medium">
                <th className="p-3">Type</th>
                <th className="p-3">Product / SKU</th>
                <th className="p-3">Location</th>
                <th className="p-3 text-right">Delta</th>
                <th className="p-3 text-right">Balance</th>
                <th className="p-3">Reason / PO (Purchase Order) Reference</th>
                <th className="p-3">Recorded By</th>
                <th className="p-3">Initials (Virtual Signature)</th>
                <th className="p-3 text-right">Recorded / Effective Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-muted-subtle">
                    No movement records matching filter criteria.
                  </td>
                </tr>
              ) : (
                filteredMovements.map((m) => {
                  const product = productsById.get(m.product_id);
                  const position = productsByPosition.get(positionKey({ id: m.product_id, location_id: m.location_id, uom_id: m.uom_id }));
                  const loc = locationsById.get(m.location_id ?? '');
                  const name = m.product_name ?? product?.name ?? 'Unavailable product';
                  const sku = m.product_sku ?? product?.sku;
                  const delta = m.quantity_delta ?? m.quantity_after - m.quantity_before;
                  const isPositive = delta > 0;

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
                          {delta === 0 ? null : isPositive ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3" />
                          )}
                          {inventoryMovementLabel(m)}
                        </span>
                      </td>

                      <td className="p-3 min-w-36">
                        {position ? (
                          <button
                            onClick={() => onNavigate('/dashboard/inventory/' + positionKey(position))}
                            className="text-left font-bold text-accent-muted hover:underline cursor-pointer"
                          >
                            {name}
                          </button>
                        ) : (
                          <span className="font-semibold text-primary">{name}</span>
                        )}
                        {sku && <span className="block text-[10px] text-secondary font-mono">{sku}</span>}
                        {(m.product_name_is_current || (!m.product_name && product)) && (
                          <span className="block text-[10px] text-muted">Current catalog name</span>
                        )}
                      </td>

                      <td className="p-3">
                        {loc ? (
                          <span className="font-mono text-location">{loc.name}<span className="block text-[10px]">{loc.code}</span></span>
                        ) : (
                          <span className="text-muted-subtle">—</span>
                        )}
                      </td>

                      <td className="p-3 text-right font-mono font-bold">
                        <span className={delta === 0 ? 'text-muted' : isPositive ? 'text-success' : 'text-warning'}>
                          {isPositive ? '+' + delta : delta}
                        </span>
                      </td>

                      <td className="p-3 text-right font-mono text-muted">
                        {m.quantity_before} → <strong className="text-primary">{m.quantity_after}</strong>
                      </td>

                      <td className="p-3 max-w-xs">
                        <p className="text-accent-muted">{m.reason_code ? INVENTORY_REASON_LABELS[m.reason_code] : 'Other'}</p>
                        <p className="text-secondary-strong whitespace-normal break-words">{m.reason}</p>
                        {m.counted_quantity != null && <p className="text-[10px] text-muted">Count entered: {m.counted_quantity}</p>}
                        {m.reference && (
                          <p className="text-[10px] font-mono text-accent">{inventoryReferenceLabel(m.reference_type)}: {m.reference}</p>
                        )}
                        <p className="text-[10px] text-muted-subtle">Source: {m.source || 'system'}</p>
                        {m.counted_by_name && <p className="text-[10px] text-muted">Counted by: {m.counted_by_name}</p>}
                        {m.reverses_event_id && <p className="text-[10px] text-warning-muted font-mono">Corrects: {m.reverses_event_id}</p>}
                      </td>

                      <td className="p-3 text-secondary whitespace-nowrap">
                        {m.performer_name || (m.performed_by ? 'Unknown user' : 'System Operator')}
                      </td>

                      <td className="p-3 font-mono text-secondary" title="Account-derived initials captured as the virtual signature">
                        {m.recorded_by_initials ?? m.initials ?? '\u2014'}
                      </td>
                      <td className="p-3 text-right font-mono text-muted whitespace-nowrap">
                        <p>{new Date(m.created_at).toLocaleString()}</p>
                        <p className="text-[10px]">Effective: {m.inventory_date || '—'}</p>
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
