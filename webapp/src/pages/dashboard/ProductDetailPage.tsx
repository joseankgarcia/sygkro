import React, { useState } from 'react';
import {
  ArrowLeft,
  Package,
  Layers,
  Truck,
  MapPin,
  Calendar,
  DollarSign,
  AlertTriangle,
  ArrowDownUp,
  GitCompareArrows,
  Archive,
  Edit,
  ScanBarcode,
  History,
  CheckCircle2,
  AlertCircle,
  X,
  TrendingUp,
} from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { MovementType } from '@/types/inventory';

interface ProductDetailPageProps {
  productId: string;
  onNavigate: (route: string) => void;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  productId,
  onNavigate,
}) => {
  const {
    products,
    categories,
    suppliers,
    locations,
    movements,
    auditLogs,
    archiveProduct,
    recordMovement,
    initiateTransfer,
    currentUser,
  } = useInventoryStore();

  const [activeTab, setActiveTab] = useState<'overview' | 'movements' | 'supplier' | 'audit'>('overview');
  
  // Stock In / Out / Adjust Modal
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockMovementType, setStockMovementType] = useState<MovementType>('stock_in');
  const [stockQty, setStockQty] = useState<number>(10);
  const [stockReason, setStockReason] = useState('');
  const [stockRef, setStockRef] = useState('');
  const [stockError, setStockError] = useState<string | null>(null);

  // Transfer Modal
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferDestLoc, setTransferDestLoc] = useState('');
  const [transferQty, setTransferQty] = useState<number>(1);
  const [transferError, setTransferError] = useState<string | null>(null);

  const product = products.find((p) => p.id === productId);

  if (!product) {
    return (
      <div className="text-center py-16">
        <Package className="w-12 h-12 text-slate-600 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-white">Product Not Found</h2>
        <p className="text-xs text-slate-400 mt-1">This product record may have been deleted or archived.</p>
        <button
          onClick={() => onNavigate('/dashboard/inventory')}
          className="mt-4 px-4 py-2 rounded-lg bg-cyan-600 text-white text-xs font-medium"
        >
          Return to Inventory
        </button>
      </div>
    );
  }

  const category = categories.find((c) => c.id === product.category_id);
  const supplier = suppliers.find((s) => s.id === product.supplier_id);
  const location = locations.find((l) => l.id === product.location_id);
  const productMovements = movements.filter((m) => m.product_id === product.id);
  const productAudits = auditLogs.filter((a) => a.entity_id === product.id);

  const totalValue = product.quantity * product.cost;
  const marginPct = product.selling_price > 0
    ? (((product.selling_price - product.cost) / product.selling_price) * 100).toFixed(1)
    : '0.0';

  const isLowStock = product.quantity > 0 && product.quantity <= product.reorder_level;
  const isOutOfStock = product.quantity <= 0;

  const handleStockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStockError(null);
    const res = recordMovement({
      product_id: product.id,
      movement_type: stockMovementType,
      quantity: stockQty,
      reason: stockReason.trim() || `${stockMovementType.replace('_', ' ')} manual adjustment`,
      reference: stockRef.trim() || undefined,
    });

    if (res.success) {
      setStockModalOpen(false);
      setStockReason('');
      setStockRef('');
    } else {
      setStockError(res.error || 'Failed to update stock');
    }
  };

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError(null);
    if (!location) {
      setTransferError('Product has no initial location set.');
      return;
    }
    const res = initiateTransfer({
      product_id: product.id,
      source_location_id: location.id,
      destination_location_id: transferDestLoc,
      quantity: transferQty,
    });

    if (res.success) {
      setTransferModalOpen(false);
      onNavigate('/dashboard/transfers');
    } else {
      setTransferError(res.error || 'Transfer initiation failed');
    }
  };

  const handleArchive = () => {
    if (confirm(`Archive ${product.name} (${product.sku})? Inventory history will remain preserved.`)) {
      archiveProduct(product.id);
      onNavigate('/dashboard/inventory');
    }
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => onNavigate('/dashboard/inventory')}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Inventory List</span>
        </button>

        <div className="flex items-center gap-2">
          {currentUser.role !== 'viewer' && (
            <>
              <button
                onClick={() => {
                  setStockMovementType('stock_in');
                  setStockQty(product.reorder_quantity || 10);
                  setStockModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-semibold transition cursor-pointer"
              >
                Stock In / Restock
              </button>
              <button
                onClick={() => {
                  setStockMovementType('stock_out');
                  setStockQty(1);
                  setStockModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition cursor-pointer"
              >
                Stock Out / Issue
              </button>
              <button
                onClick={() => {
                  setTransferQty(1);
                  setTransferDestLoc(locations.find((l) => l.id !== product.location_id)?.id || '');
                  setTransferModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition cursor-pointer"
              >
                <GitCompareArrows className="w-3.5 h-3.5 text-cyan-400" />
                <span>Transfer</span>
              </button>
              <button
                onClick={() => onNavigate(`/dashboard/inventory/edit/${product.id}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition cursor-pointer"
              >
                <Edit className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              {(currentUser.role === 'admin' || currentUser.role === 'manager') && (
                <button
                  onClick={handleArchive}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-950/40 text-slate-400 hover:text-red-300 border border-slate-700 transition cursor-pointer"
                  title="Archive Product"
                >
                  <Archive className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Main Product Card Header */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-16 h-16 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
              <Package className="w-8 h-8 text-cyan-400" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-sm font-bold text-cyan-300 bg-cyan-950/70 border border-cyan-800/80 px-2 py-0.5 rounded">
                  {product.sku}
                </span>
                {isOutOfStock ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-500/15 text-red-300 border border-red-500/30">
                    Out of Stock
                  </span>
                ) : isLowStock ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    Low Stock Alert
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    In Stock
                  </span>
                )}
                {product.status === 'archived' && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-700 text-slate-300">
                    Archived
                  </span>
                )}
              </div>

              <h1 className="text-xl sm:text-2xl font-bold text-white mt-1.5">{product.name}</h1>
              {product.description && (
                <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">{product.description}</p>
              )}
            </div>
          </div>

          {/* Large Quantity Counter */}
          <div className="text-left md:text-right p-3 md:p-0 bg-slate-950/50 md:bg-transparent rounded-lg md:rounded-none border md:border-0 border-slate-800">
            <span className="text-xs text-slate-400 uppercase font-mono block">Available Quantity</span>
            <div className="flex items-baseline md:justify-end gap-1.5 mt-0.5">
              <span className="text-3xl font-extrabold text-white font-mono">{product.quantity}</span>
              <span className="text-xs text-slate-400 font-medium uppercase">{product.unit}</span>
            </div>
            <span className="text-[11px] text-slate-400 block mt-1">
              Safety threshold: {product.reorder_level} {product.unit}
            </span>
          </div>
        </div>

        {/* Quick specs banner */}
        <div className="mt-6 pt-5 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-slate-400 block mb-0.5">Category</span>
            <span className="font-semibold text-white flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              {category?.name || 'Uncategorized'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">Primary Warehouse</span>
            <span className="font-semibold text-white flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              {location?.code} - {location?.name.split(' ')[0]}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">Supplier Partner</span>
            <span className="font-semibold text-white flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-purple-400" />
              {supplier?.name || 'Direct Procurement'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">Barcode / EAN</span>
            <span className="font-mono text-cyan-300 font-semibold flex items-center gap-1.5">
              <ScanBarcode className="w-3.5 h-3.5" />
              {product.barcode || 'N/A'}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-800 text-xs font-medium space-x-4">
        <button
          onClick={() => setActiveTab('overview')}
          className={`pb-3 border-b-2 transition cursor-pointer ${
            activeTab === 'overview'
              ? 'border-cyan-400 text-cyan-300 font-semibold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Financial & Reorder Specs
        </button>
        <button
          onClick={() => setActiveTab('movements')}
          className={`pb-3 border-b-2 transition cursor-pointer ${
            activeTab === 'movements'
              ? 'border-cyan-400 text-cyan-300 font-semibold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Stock Ledger ({productMovements.length})
        </button>
        <button
          onClick={() => setActiveTab('supplier')}
          className={`pb-3 border-b-2 transition cursor-pointer ${
            activeTab === 'supplier'
              ? 'border-cyan-400 text-cyan-300 font-semibold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Supplier Details
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={`pb-3 border-b-2 transition cursor-pointer ${
            activeTab === 'audit'
              ? 'border-cyan-400 text-cyan-300 font-semibold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Audit History ({productAudits.length})
        </button>
      </div>

      {/* Tab 1: Financial & Reorder Specs */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          {/* Financial Breakdown */}
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              Financial & Valuation Metrics
            </h3>

            <div className="grid grid-cols-2 gap-4">
              <div className="p-3 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-slate-400 text-[11px] block">Landed Unit Cost</span>
                <span className="text-lg font-bold text-white font-mono mt-0.5 block">
                  ${product.cost.toFixed(2)}
                </span>
                <span className="text-[10px] text-slate-500">Per {product.unit}</span>
              </div>
              <div className="p-3 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-slate-400 text-[11px] block">Selling / MSRP Price</span>
                <span className="text-lg font-bold text-emerald-400 font-mono mt-0.5 block">
                  ${product.selling_price.toFixed(2)}
                </span>
                <span className="text-[10px] text-emerald-500 font-medium">+{marginPct}% Gross Margin</span>
              </div>
            </div>

            <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-slate-400 text-[11px] block">Total Asset Valuation</span>
                <span className="text-xl font-bold text-white font-mono mt-0.5">
                  ${totalValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-400 text-[11px] block">Potential Revenue</span>
                <span className="text-base font-semibold text-emerald-400 font-mono mt-0.5">
                  ${(product.quantity * product.selling_price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          {/* Reorder Strategy */}
          <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
              Reorder Logistics Strategy
            </h3>

            <div className="space-y-3">
              <div className="flex items-center justify-between p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-slate-300">Reorder Trigger Level:</span>
                <span className="font-mono font-bold text-white">{product.reorder_level} {product.unit}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-slate-300">Standard Reorder Batch:</span>
                <span className="font-mono font-bold text-cyan-400">+{product.reorder_quantity} {product.unit}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-slate-300">Created At:</span>
                <span className="text-slate-400 font-mono">{new Date(product.created_at).toLocaleDateString()}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-slate-300">Last System Update:</span>
                <span className="text-slate-400 font-mono">{new Date(product.updated_at).toLocaleString()}</span>
              </div>
            </div>

            {product.notes && (
              <div className="p-3 bg-slate-950/70 rounded-lg border border-slate-800">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                  Operational Notes:
                </span>
                <p className="text-slate-300">{product.notes}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Inventory Movements Ledger */}
      {activeTab === 'movements' && (
        <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden text-xs">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-medium">
                <th className="p-3">Type</th>
                <th className="p-3">Qty Change</th>
                <th className="p-3">Balance</th>
                <th className="p-3">Reason / Description</th>
                <th className="p-3">Reference</th>
                <th className="p-3">Recorded By</th>
                <th className="p-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {productMovements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">
                    No movements recorded yet for this product.
                  </td>
                </tr>
              ) : (
                productMovements.map((m) => {
                  const isPositive = m.movement_type === 'stock_in' || m.movement_type === 'return';
                  return (
                    <tr key={m.id} className="hover:bg-slate-800/40 transition">
                      <td className="p-3 capitalize font-medium text-slate-200">
                        {m.movement_type.replace('_', ' ')}
                      </td>
                      <td className="p-3 font-mono font-bold">
                        <span className={isPositive ? 'text-emerald-400' : 'text-amber-400'}>
                          {isPositive ? `+${m.quantity}` : `-${m.quantity}`}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-slate-400">
                        {m.quantity_before} → <strong className="text-white">{m.quantity_after}</strong>
                      </td>
                      <td className="p-3 text-slate-300 max-w-xs truncate">{m.reason}</td>
                      <td className="p-3 font-mono text-slate-400">{m.reference || '—'}</td>
                      <td className="p-3 text-slate-300">{m.performer_name || 'System'}</td>
                      <td className="p-3 text-right text-slate-400 font-mono">
                        {new Date(m.created_at).toLocaleDateString()} {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: Supplier Details */}
      {activeTab === 'supplier' && (
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4 text-xs">
          {supplier ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-white">{supplier.name}</h3>
                <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 space-y-2">
                  <p className="text-slate-400">Primary Contact: <strong className="text-white">{supplier.contact_name || 'Accounts Representative'}</strong></p>
                  <p className="text-slate-400">Email: <span className="text-cyan-400">{supplier.email || 'N/A'}</span></p>
                  <p className="text-slate-400">Phone: <span className="text-slate-200">{supplier.phone || 'N/A'}</span></p>
                  <p className="text-slate-400">Website: <a href={supplier.website} target="_blank" rel="noreferrer" className="text-cyan-400 underline">{supplier.website}</a></p>
                </div>
              </div>
              <div className="space-y-3">
                <span className="font-semibold text-white block">Procurement & Warehouse Address</span>
                <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 space-y-2">
                  <p className="text-slate-300">{supplier.address || 'Address on file with procurement'}</p>
                  {supplier.notes && (
                    <p className="text-slate-400 border-t border-slate-800 pt-2">{supplier.notes}</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-slate-400">No primary supplier currently attached to this SKU.</p>
          )}
        </div>
      )}

      {/* Tab 4: Audit Logs */}
      {activeTab === 'audit' && (
        <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden text-xs">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-medium">
                <th className="p-3">Action</th>
                <th className="p-3">User</th>
                <th className="p-3">IP Address</th>
                <th className="p-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {productAudits.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-6 text-center text-slate-500">
                    No administrative audit events recorded for this SKU.
                  </td>
                </tr>
              ) : (
                productAudits.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-800/40">
                    <td className="p-3 font-mono text-cyan-300 font-semibold">{a.action}</td>
                    <td className="p-3 text-slate-300">{a.user_name} ({a.user_role})</td>
                    <td className="p-3 font-mono text-slate-500">{a.ip_address}</td>
                    <td className="p-3 text-right font-mono text-slate-400">
                      {new Date(a.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Stock In / Out / Adjust Modal */}
      {stockModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-2xl text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white">Record Stock Change</h3>
              <button onClick={() => setStockModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleStockSubmit} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-300 mb-1">Movement Type</label>
                <select
                  value={stockMovementType}
                  onChange={(e) => setStockMovementType(e.target.value as MovementType)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                >
                  <option value="stock_in">Stock In (Receive Delivery / Restock)</option>
                  <option value="stock_out">Stock Out (Issue / Dispatch)</option>
                  <option value="adjustment">Physical Count Adjustment (Set Exact Balance)</option>
                  <option value="return">Department / RMA Return</option>
                  <option value="damaged">Scrap Damaged Item</option>
                </select>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="font-medium text-slate-300">
                    {stockMovementType === 'adjustment' ? 'Exact New Total Count' : 'Quantity Units'}
                  </label>
                  <span className="text-slate-400">Current: {product.quantity} {product.unit}</span>
                </div>
                <input
                  type="number"
                  min={1}
                  value={stockQty}
                  onChange={(e) => setStockQty(parseInt(e.target.value, 10) || 0)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">Reason / Description</label>
                <input
                  type="text"
                  placeholder="e.g. PO delivery, project deployment, cycle count"
                  value={stockReason}
                  onChange={(e) => setStockReason(e.target.value)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">Reference (PO/Ticket #)</label>
                <input
                  type="text"
                  placeholder="e.g. PO-9912 or REQ-241"
                  value={stockRef}
                  onChange={(e) => setStockRef(e.target.value)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                />
              </div>

              {stockError && (
                <div className="p-2.5 rounded-lg bg-red-950/40 border border-red-900/60 text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{stockError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setStockModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 font-semibold text-white"
                >
                  Confirm Movement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {transferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-2xl text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white">Transfer Stock to Location</h3>
              <button onClick={() => setTransferModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleTransferSubmit} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-300 mb-1">Source Location</label>
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 text-slate-300 font-mono">
                  {location ? `${location.code} - ${location.name}` : 'Unassigned location'}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">Destination Location</label>
                <select
                  value={transferDestLoc}
                  onChange={(e) => setTransferDestLoc(e.target.value)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  required
                >
                  <option value="">Select Destination Warehouse...</option>
                  {locations.filter((l) => l.id !== product.location_id).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} - {l.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">Quantity to Transfer</label>
                <input
                  type="number"
                  min={1}
                  max={product.quantity}
                  value={transferQty}
                  onChange={(e) => setTransferQty(parseInt(e.target.value, 10) || 1)}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
                  required
                />
              </div>

              {transferError && (
                <div className="p-2.5 rounded-lg bg-red-950/40 border border-red-900/60 text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{transferError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 font-semibold text-white"
                >
                  Initiate Transfer Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
