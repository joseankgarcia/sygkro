import React, { useState } from 'react';
import { WorkspaceDialog } from '@/components/layout/WorkspaceDialog';
import {
  GitCompareArrows,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  MapPin,
  Package,
  AlertCircle,
  X,
} from 'lucide-react';
import { positionKey, resolveProduct } from '@/lib/supabase/inventoryPersistence';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface TransfersPageProps {
  onNavigate: (route: string) => void;
}

export const TransfersPage: React.FC<TransfersPageProps> = ({ onNavigate }) => {
  const {
    transfers,
    products,
    locations,
    initiateTransfer,
    completeTransfer,
    cancelTransfer,
    currentUser,
    hasPermission,
  } = useInventoryStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [sourceLoc, setSourceLoc] = useState('');
  const [destLoc, setDestLoc] = useState('');
  const [qty, setQty] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSaving(true);

    const position = resolveProduct(products, selectedProduct);
    if (!position?.location_id || position.uom_id == null) { setError('Select an exact inventory position.'); setIsSaving(false); return; }
    const res = await initiateTransfer({
      product_id: position.id,
      uom_id: position.uom_id,
      source_location_id: sourceLoc,
      destination_location_id: destLoc,
      quantity: qty,
    });

    if (res.success) {
      if (res.warning) alert(res.warning);
      setModalOpen(false);
      setSelectedProduct('');
      setSourceLoc('');
      setDestLoc('');
      setQty(1);
    } else {
      setError(res.error || 'Failed to initiate transfer');
    }
    setIsSaving(false);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-success-fill/15 text-success-muted border-success-border/30';
      case 'in_transit':
        return 'bg-info-fill/15 text-info-muted border-info-border/30';
      case 'cancelled':
        return 'bg-danger-fill/15 text-danger-muted border-danger-border/30';
      default:
        return 'bg-warning-fill/15 text-warning-muted border-warning-border/30';
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="app-page-title">
            Warehouse Transfers
          </h1>
          <p className="app-page-description">
            Manage stock dispatches and receipts between distributed facilities
          </p>
        </div>

        {hasPermission('inventory.transfer') && (
          <button
            onClick={(event) => { event.currentTarget.focus(); setModalOpen(true); }}
            className="app-button-primary"
          >
            <Plus className="w-4 h-4" />
            <span>Initiate Transfer</span>
          </button>
        )}
      </div>

      {/* Transfers List */}
      <div className="app-panel overflow-hidden shadow-xs">
        <div className="app-scroll-region overflow-x-auto" role="region" aria-label="Inventory transfers table" tabIndex={0}>
          <table className="app-table min-w-max w-full">
            <thead>
              <tr className="border-b border-border bg-panel-inset/70 text-muted font-medium">
                <th className="p-3">Transfer Code</th>
                <th className="p-3">Product SKU</th>
                <th className="p-3">Route (Origin → Destination)</th>
                <th className="p-3 text-right">Quantity</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3">Initiated By</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {transfers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-subtle">
                    <GitCompareArrows className="w-8 h-8 mx-auto mb-2 text-disabled" />
                    No warehouse transfer orders in progress.
                  </td>
                </tr>
              ) : (
                transfers.map((t) => {
                  const prod = products.find((p) => p.id === t.product_id && p.uom_id === t.uom_id && p.location_id === t.source_location_id);
                  const sLoc = locations.find((l) => l.id === t.source_location_id);
                  const dLoc = locations.find((l) => l.id === t.destination_location_id);

                  return (
                    <tr key={t.id} className="hover:bg-card-hover/40 transition">
                      <td className="p-3 font-mono font-bold text-accent-muted">
                        {t.id.slice(0, 8).toUpperCase()}
                      </td>

                      <td className="p-3">
                        {prod ? (
                          <button
                            onClick={() => onNavigate(`/dashboard/inventory/${prod.id}`)}
                            className="font-mono text-primary font-semibold hover:text-accent-hover text-left"
                          >
                            {prod.sku}
                            <span className="block text-[10px] text-muted font-sans font-normal truncate max-w-xs">
                              {prod.name}
                            </span>
                          </button>
                        ) : (
                          <span className="text-muted-subtle">Product #{t.product_id}</span>
                        )}
                      </td>

                      <td className="p-3">
                        <div className="flex items-center gap-2 font-mono">
                          <span className="text-warning font-semibold">{sLoc?.code || 'Origin'}</span>
                          <span className="text-muted-subtle">→</span>
                          <span className="text-success font-semibold">{dLoc?.code || 'Destination'}</span>
                        </div>
                      </td>

                      <td className="p-3 text-right font-mono font-bold text-primary">
                        {t.quantity} {prod?.unit || 'units'}
                      </td>

                      <td className="p-3 text-center">
                        <span className={`px-2.5 py-0.5 rounded-full font-medium capitalize border ${getStatusBadge(t.status)}`}>
                          {t.status.replace('_', ' ')}
                        </span>
                      </td>

                      <td className="p-3 text-secondary">{t.performer_name || 'System Operator'}</td>

                      <td className="p-3 text-right">
                        {hasPermission('inventory.transfer') && (t.status === 'pending' || t.status === 'in_transit') && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={async () => { const result = await completeTransfer(t.id); if (!result.success) alert(result.error); }}
                              className="px-2.5 py-1 rounded bg-success-action/20 hover:bg-success-action/30 text-success-muted border border-success-border/40 text-[11px] font-semibold transition"
                            >
                              Receive
                            </button>
                            <button
                              onClick={async () => { const result = await cancelTransfer(t.id); if (!result.success) alert(result.error); }}
                              className="px-2 py-1 rounded bg-control hover:bg-danger-surface/40 text-muted hover:text-danger-hover border border-border-strong text-[11px] transition"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

          </table>
        </div>
      </div>

      {/* Modal */}
      {modalOpen && (
        <WorkspaceDialog titleId="transfer-editor-title" onClose={() => setModalOpen(false)} className="max-w-md p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 id="transfer-editor-title" className="app-section-title">Initiate Stock Transfer</h2>
            <button onClick={() => setModalOpen(false)} type="button" aria-label="Close dialog" className="app-icon-button">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div>
              <label htmlFor="order-select-product" className="block font-medium text-secondary mb-1">Select Product</label>
              <select
                id="order-select-product"
                value={selectedProduct}
                onChange={(e) => {
                  setSelectedProduct(e.target.value);
                  const prod = resolveProduct(products, e.target.value);
                  if (prod && prod.location_id) {
                    setSourceLoc(prod.location_id);
                  }
                }}
                className="app-field w-full"
                required
              >
                <option value="">Select Inventory SKU...</option>
                {products.map((p) => (
                  <option key={positionKey(p)} value={positionKey(p)}>
                    {p.sku} - {p.name} ({p.quantity} {p.unit} available)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="order-origin-location" className="block font-medium text-secondary mb-1">Origin Location</label>
                <select
                  id="order-origin-location"
                  value={sourceLoc}
                  onChange={(e) => setSourceLoc(e.target.value)}
                  className="app-field w-full"
                  required
                >
                  <option value="">Origin...</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>{l.code}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="order-destination-location" className="block font-medium text-secondary mb-1">Destination Location</label>
                <select
                  id="order-destination-location"
                  value={destLoc}
                  onChange={(e) => setDestLoc(e.target.value)}
                  className="app-field w-full"
                  required
                >
                  <option value="">Destination...</option>
                  {locations.filter((l) => l.id !== sourceLoc).map((l) => (
                    <option key={l.id} value={l.id}>{l.code}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="order-transfer-units" className="block font-medium text-secondary mb-1">Transfer Units</label>
              <input
                id="order-transfer-units"
                type="number"
                min={0.001}
                step="0.5"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="app-field w-full font-mono"
                required
              />
            </div>

            {error && (
              <div role="alert" className="p-2.5 rounded-lg bg-danger-surface/40 border border-danger-border-subtle/60 text-danger-muted flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="app-button-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="app-button-primary"
              >
                {isSaving ? 'Saving...' : 'Dispatch Transfer'}
              </button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
    </div>
  );
};
