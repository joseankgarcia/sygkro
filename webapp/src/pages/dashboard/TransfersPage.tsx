import React, { useState } from 'react';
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
  } = useInventoryStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [sourceLoc, setSourceLoc] = useState('');
  const [destLoc, setDestLoc] = useState('');
  const [qty, setQty] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const res = initiateTransfer({
      product_id: selectedProduct,
      source_location_id: sourceLoc,
      destination_location_id: destLoc,
      quantity: qty,
    });

    if (res.success) {
      setModalOpen(false);
      setSelectedProduct('');
      setSourceLoc('');
      setDestLoc('');
      setQty(1);
    } else {
      setError(res.error || 'Failed to initiate transfer');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      case 'in_transit':
        return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
      case 'cancelled':
        return 'bg-red-500/15 text-red-300 border-red-500/30';
      default:
        return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Warehouse Transfers
          </h1>
          <p className="text-slate-400 mt-0.5">
            Manage stock dispatches and receipts between distributed facilities
          </p>
        </div>

        {currentUser.role !== 'viewer' && (
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Initiate Transfer</span>
          </button>
        )}
      </div>

      {/* Transfers List */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-medium">
                <th className="p-3">Transfer Code</th>
                <th className="p-3">Product SKU</th>
                <th className="p-3">Route (Origin → Destination)</th>
                <th className="p-3 text-right">Quantity</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3">Initiated By</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {transfers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-500">
                    <GitCompareArrows className="w-8 h-8 mx-auto mb-2 text-slate-600" />
                    No warehouse transfer orders in progress.
                  </td>
                </tr>
              ) : (
                transfers.map((t) => {
                  const prod = products.find((p) => p.id === t.product_id);
                  const sLoc = locations.find((l) => l.id === t.source_location_id);
                  const dLoc = locations.find((l) => l.id === t.destination_location_id);

                  return (
                    <tr key={t.id} className="hover:bg-slate-800/40 transition">
                      <td className="p-3 font-mono font-bold text-cyan-300">
                        {t.id.slice(0, 8).toUpperCase()}
                      </td>

                      <td className="p-3">
                        {prod ? (
                          <button
                            onClick={() => onNavigate(`/dashboard/inventory/${prod.id}`)}
                            className="font-mono text-white font-semibold hover:text-cyan-300 text-left"
                          >
                            {prod.sku}
                            <span className="block text-[10px] text-slate-400 font-sans font-normal truncate max-w-xs">
                              {prod.name}
                            </span>
                          </button>
                        ) : (
                          <span className="text-slate-500">Product #{t.product_id}</span>
                        )}
                      </td>

                      <td className="p-3">
                        <div className="flex items-center gap-2 font-mono">
                          <span className="text-amber-400 font-semibold">{sLoc?.code || 'Origin'}</span>
                          <span className="text-slate-500">→</span>
                          <span className="text-emerald-400 font-semibold">{dLoc?.code || 'Destination'}</span>
                        </div>
                      </td>

                      <td className="p-3 text-right font-mono font-bold text-white">
                        {t.quantity} {prod?.unit || 'units'}
                      </td>

                      <td className="p-3 text-center">
                        <span className={`px-2.5 py-0.5 rounded-full font-medium capitalize border ${getStatusBadge(t.status)}`}>
                          {t.status.replace('_', ' ')}
                        </span>
                      </td>

                      <td className="p-3 text-slate-300">{t.performer_name || 'System Operator'}</td>

                      <td className="p-3 text-right">
                        {currentUser.role !== 'viewer' && (t.status === 'pending' || t.status === 'in_transit') && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => completeTransfer(t.id)}
                              className="px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-semibold transition"
                            >
                              Receive
                            </button>
                            <button
                              onClick={() => cancelTransfer(t.id)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-red-950/40 text-slate-400 hover:text-red-300 border border-slate-700 text-[11px] transition"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-2xl text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white">Initiate Stock Transfer</h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              <div>
                <label className="block font-medium text-slate-300 mb-1">Select Product</label>
                <select
                  value={selectedProduct}
                  onChange={(e) => {
                    setSelectedProduct(e.target.value);
                    const prod = products.find((p) => p.id === e.target.value);
                    if (prod && prod.location_id) {
                      setSourceLoc(prod.location_id);
                    }
                  }}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  required
                >
                  <option value="">Select Inventory SKU...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} - {p.name} ({p.quantity} {p.unit} available)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-300 mb-1">Origin Location</label>
                  <select
                    value={sourceLoc}
                    onChange={(e) => setSourceLoc(e.target.value)}
                    className="w-full rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-2 text-white"
                    required
                  >
                    <option value="">Origin...</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>{l.code}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-300 mb-1">Destination Location</label>
                  <select
                    value={destLoc}
                    onChange={(e) => setDestLoc(e.target.value)}
                    className="w-full rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-2 text-white"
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
                <label className="block font-medium text-slate-300 mb-1">Transfer Units</label>
                <input
                  type="number"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(parseInt(e.target.value, 10) || 1)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white font-mono"
                  required
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-red-950/40 border border-red-900/60 text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 font-semibold text-white"
                >
                  Dispatch Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
