import React, { useState } from 'react';
import { WorkspaceDialog } from '@/components/layout/WorkspaceDialog';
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
import { positionKey, resolveProduct } from '@/lib/supabase/inventoryPersistence';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { MovementType } from '@/types/inventory';

interface ProductDetailPageProps {
  productId: string;
  onNavigate: (route: string) => void;
}

interface AdjustmentDialogProps {
  children: React.ReactNode;
  title: string;
  titleId: string;
  onClose: () => void;
}

function AdjustmentDialog({ children, title, titleId, onClose }: AdjustmentDialogProps) {
  return (
    <WorkspaceDialog titleId={titleId} onClose={onClose} className="max-w-md p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <h2 id={titleId} className="app-section-title">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close dialog" className="app-button-secondary px-2">
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      {children}
    </WorkspaceDialog>
  );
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
    hasPermission,
  } = useInventoryStore();

  const [activeTab, setActiveTab] = useState<'overview' | 'movements' | 'supplier' | 'audit'>('overview');
  
  // Stock In / Out / Adjust Modal
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockMovementType, setStockMovementType] = useState<MovementType>('stock_in');
  const [stockQty, setStockQty] = useState<number>(10);
  const [stockReason, setStockReason] = useState('');
  const [stockRef, setStockRef] = useState('');
  const [stockError, setStockError] = useState<string | null>(null);
  const [isSavingStock, setIsSavingStock] = useState(false);

  // Transfer Modal
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferDestLoc, setTransferDestLoc] = useState('');
  const [transferQty, setTransferQty] = useState<number>(1);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [isSavingTransfer, setIsSavingTransfer] = useState(false);

  const product = resolveProduct(products, productId);

  if (!product) {
    return (
      <div className="text-center py-16">
        <Package className="w-12 h-12 text-disabled mx-auto mb-3" />
        <h2 className="text-lg font-bold text-primary">Product Not Found</h2>
        <p className="text-xs text-muted mt-1">This product record may have been deleted or archived.</p>
        <button
          onClick={() => onNavigate('/dashboard/inventory')}
          className="mt-4 px-4 py-2 rounded-lg bg-accent-action text-on-accent text-xs font-medium"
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

  const handleStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStockError(null);
    setIsSavingStock(true);
    const res = await recordMovement({
      product_id: product.id,
      location_id: product.location_id!,
      uom_id: product.uom_id!,
      movement_type: stockMovementType,
      quantity: stockQty,
      reason: stockReason.trim() || `${stockMovementType.replace('_', ' ')} manual adjustment`,
      reference: stockRef.trim() || undefined,
    });

    if (res.success) {
      if (res.warning) alert(res.warning);
      setStockModalOpen(false);
      setStockReason('');
      setStockRef('');
    } else {
      setStockError(res.error || 'Failed to update stock');
    }
    setIsSavingStock(false);
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError(null);
    if (!location) {
      setTransferError('Product has no initial location set.');
      return;
    }
    setIsSavingTransfer(true);
    const res = await initiateTransfer({
      product_id: product.id,
      uom_id: product.uom_id!,
      source_location_id: location.id,
      destination_location_id: transferDestLoc,
      quantity: transferQty,
    });

    if (res.success) {
      if (res.warning) alert(res.warning);
      setTransferModalOpen(false);
      onNavigate('/dashboard/transfers');
    } else {
      setTransferError(res.error || 'Transfer initiation failed');
    }
    setIsSavingTransfer(false);
  };

  const handleArchive = async () => {
    if (confirm(`Archive ${product.name} (${product.sku})? Inventory history will remain preserved.`)) {
      const result = await archiveProduct(product.id);
      if (!result.success) { alert(result.error); return; }
      if (result.warning) alert(result.warning);
      onNavigate('/dashboard/inventory');
    }
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => onNavigate('/dashboard/inventory')}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-primary transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Inventory List</span>
        </button>

        <div className="flex items-center gap-2">
          {(hasPermission('products.write') || hasPermission('inventory.receive') || hasPermission('inventory.issue') || hasPermission('inventory.count') || hasPermission('inventory.transfer')) && (
            <>
              <button
                onClick={(event) => {
                  event.currentTarget.focus();
                  setStockMovementType('stock_in');
                  setStockQty(product.reorder_quantity || 10);
                  setStockModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-success-action/20 hover:bg-success-action/30 text-success-muted border border-success-border/40 text-xs font-semibold transition cursor-pointer"
              >
                Stock In / Restock
              </button>
              <button
                onClick={(event) => {
                  event.currentTarget.focus();
                  setStockMovementType('stock_out');
                  setStockQty(1);
                  setStockModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-control hover:bg-control-hover text-secondary-strong text-xs font-medium border border-border-strong transition cursor-pointer"
              >
                Stock Out / Issue
              </button>
              <button
                onClick={(event) => {
                  event.currentTarget.focus();
                  setTransferQty(1);
                  setTransferDestLoc(locations.find((l) => l.id !== product.location_id)?.id || '');
                  setTransferModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-control hover:bg-control-hover text-secondary-strong text-xs font-medium border border-border-strong transition cursor-pointer"
              >
                <GitCompareArrows className="w-3.5 h-3.5 text-accent" />
                <span>Transfer</span>
              </button>
              <button
                disabled={!hasPermission('products.write')}
                onClick={() => onNavigate(`/dashboard/inventory/edit/${positionKey(product)}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-action hover:bg-accent-action-hover text-on-accent text-xs font-semibold transition cursor-pointer"
              >
                <Edit className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              {hasPermission('products.archive') && (
                <button
                  onClick={handleArchive}
                  className="p-1.5 rounded-lg bg-control hover:bg-danger-surface/40 text-muted hover:text-danger-hover border border-border-strong transition cursor-pointer"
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
      <div className="p-6 rounded-2xl bg-card border border-border shadow-xs">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-16 h-16 rounded-xl bg-card-hover border border-border-strong flex items-center justify-center shrink-0">
              <Package className="w-8 h-8 text-accent" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-sm font-bold text-accent-muted bg-accent-surface/70 border border-accent-border-muted/80 px-2 py-0.5 rounded">
                  {product.sku}
                </span>
                {isOutOfStock ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-danger-fill/15 text-danger-muted border border-danger-border/30">
                    Out of Stock
                  </span>
                ) : isLowStock ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning-fill/15 text-warning-muted border border-warning-border/30">
                    Low Stock Alert
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-success-fill/15 text-success-muted border border-success-border/30">
                    In Stock
                  </span>
                )}
                {product.status === 'archived' && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-control-hover text-secondary">
                    Archived
                  </span>
                )}
              </div>

              <h1 className="app-page-title mt-1.5">{product.name}</h1>
              {product.description && (
                <p className="text-xs sm:text-sm text-secondary mt-1 max-w-2xl">{product.description}</p>
              )}
            </div>
          </div>

          {/* Large Quantity Counter */}
          <div className="text-left md:text-right p-3 md:p-0 bg-panel-inset/50 md:bg-transparent rounded-lg md:rounded-none border md:border-0 border-border">
            <span className="text-xs text-metric-label uppercase font-mono block">Available Quantity</span>
            <div className="flex items-baseline md:justify-end gap-1.5 mt-0.5">
              <span className="text-3xl font-extrabold text-primary font-mono">{product.quantity}</span>
              <span className="text-xs text-muted font-medium uppercase">{product.unit}</span>
            </div>
            <span className="text-[11px] text-metric-detail block mt-1">
              Safety threshold: {product.reorder_level} {product.unit}
            </span>
          </div>
        </div>

        {/* Quick specs banner */}
        <div className="mt-6 pt-5 border-t border-border grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-muted block mb-0.5">Category</span>
            <span className="font-semibold text-primary flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-accent" />
              {category?.name || 'Uncategorized'}
            </span>
          </div>
          <div>
            <span className="text-muted block mb-0.5">Primary Warehouse</span>
            <span className="font-semibold text-primary flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-location" />
              {location?.code} - {location?.name.split(' ')[0]}
            </span>
          </div>
          <div>
            <span className="text-muted block mb-0.5">Supplier Partner</span>
            <span className="font-semibold text-primary flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-supplier" />
              {supplier?.name || 'Direct Procurement'}
            </span>
          </div>
          <div>
            <span className="text-muted block mb-0.5">Barcode / EAN</span>
            <span className="font-mono text-accent-muted font-semibold flex items-center gap-1.5">
              <ScanBarcode className="w-3.5 h-3.5" />
              {product.barcode || 'N/A'}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border text-xs font-medium space-x-4">
        <button
          onClick={() => setActiveTab('overview')}
          aria-pressed={activeTab === 'overview'}
          className={`pb-3 border-b-2 transition cursor-pointer ${
            activeTab === 'overview'
              ? 'border-accent-border-bright text-accent-muted font-semibold'
              : 'border-transparent text-muted hover:text-secondary-strong'
          }`}
        >
          Financial & Reorder Specs
        </button>
        <button
          onClick={() => setActiveTab('movements')}
          aria-pressed={activeTab === 'movements'}
          className={`pb-3 border-b-2 transition cursor-pointer ${
            activeTab === 'movements'
              ? 'border-accent-border-bright text-accent-muted font-semibold'
              : 'border-transparent text-muted hover:text-secondary-strong'
          }`}
        >
          Stock Ledger ({productMovements.length})
        </button>
        <button
          onClick={() => setActiveTab('supplier')}
          aria-pressed={activeTab === 'supplier'}
          className={`pb-3 border-b-2 transition cursor-pointer ${
            activeTab === 'supplier'
              ? 'border-accent-border-bright text-accent-muted font-semibold'
              : 'border-transparent text-muted hover:text-secondary-strong'
          }`}
        >
          Supplier Details
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          aria-pressed={activeTab === 'audit'}
          className={`pb-3 border-b-2 transition cursor-pointer ${
            activeTab === 'audit'
              ? 'border-accent-border-bright text-accent-muted font-semibold'
              : 'border-transparent text-muted hover:text-secondary-strong'
          }`}
        >
          Audit History ({productAudits.length})
        </button>
      </div>

      {/* Tab 1: Financial & Reorder Specs */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          {/* Financial Breakdown */}
          <div className="p-5 app-panel space-y-4">
            <h3 className="text-sm font-semibold text-primary flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-success" />
              Financial & Valuation Metrics
            </h3>

            <div className="grid grid-cols-2 gap-4">
              <div className="p-3 bg-panel-inset rounded-lg border border-border">
                <span className="text-metric-label text-[11px] block">Landed Unit Cost</span>
                <span className="text-lg font-bold text-primary font-mono mt-0.5 block">
                  ${product.cost.toFixed(2)}
                </span>
                <span className="text-[10px] text-muted-subtle">Per {product.unit}</span>
              </div>
              <div className="p-3 bg-panel-inset rounded-lg border border-border">
                <span className="text-metric-label text-[11px] block">Selling / MSRP Price</span>
                <span className="text-lg font-bold text-success font-mono mt-0.5 block">
                  ${product.selling_price.toFixed(2)}
                </span>
                <span className="text-[10px] text-success-strong font-medium">+{marginPct}% Gross Margin</span>
              </div>
            </div>

            <div className="p-3 bg-panel-inset rounded-lg border border-border flex items-center justify-between">
              <div>
                <span className="text-metric-label text-[11px] block">Total Asset Valuation</span>
                <span className="text-xl font-bold text-primary font-mono mt-0.5">
                  ${totalValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="text-right">
                <span className="text-metric-label text-[11px] block">Potential Revenue</span>
                <span className="text-base font-semibold text-success font-mono mt-0.5">
                  ${(product.quantity * product.selling_price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          {/* Reorder Strategy */}
          <div className="p-5 app-panel space-y-4">
            <h3 className="text-sm font-semibold text-primary flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-accent" />
              Reorder Logistics Strategy
            </h3>

            <div className="space-y-3">
              <div className="flex items-center justify-between p-2.5 bg-panel-inset rounded-lg border border-border">
                <span className="text-secondary">Reorder Trigger Level:</span>
                <span className="font-mono font-bold text-primary">{product.reorder_level} {product.unit}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 bg-panel-inset rounded-lg border border-border">
                <span className="text-secondary">Standard Reorder Batch:</span>
                <span className="font-mono font-bold text-accent">+{product.reorder_quantity} {product.unit}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 bg-panel-inset rounded-lg border border-border">
                <span className="text-secondary">Created At:</span>
                <span className="text-muted font-mono">{new Date(product.created_at).toLocaleDateString()}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 bg-panel-inset rounded-lg border border-border">
                <span className="text-secondary">Last System Update:</span>
                <span className="text-muted font-mono">{new Date(product.updated_at).toLocaleString()}</span>
              </div>
            </div>

            {product.notes && (
              <div className="p-3 bg-panel-inset/70 rounded-lg border border-border">
                <span className="text-[11px] font-semibold text-muted uppercase tracking-wider block mb-1">
                  Operational Notes:
                </span>
                <p className="text-secondary">{product.notes}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Inventory Movements Ledger */}
      {activeTab === 'movements' && (
        <div className="app-panel overflow-hidden text-xs">
          <div className="app-scroll-region overflow-x-auto" role="region" aria-label="Product stock movements table" tabIndex={0}>
            <table className="app-table min-w-max w-full">
              <thead>
                <tr className="border-b border-border bg-panel-inset/70 text-muted font-medium">
                  <th className="p-3">Type</th>
                  <th className="p-3">Qty Change</th>
                  <th className="p-3">Balance</th>
                  <th className="p-3">Reason / Description</th>
                  <th className="p-3">Reference</th>
                  <th className="p-3">Recorded By</th>
                  <th className="p-3 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {productMovements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-muted-subtle">
                      No movements recorded yet for this product.
                    </td>
                  </tr>
                ) : (
                  productMovements.map((m) => {
                    const isPositive = m.quantity_delta != null ? m.quantity_delta >= 0 : m.quantity_after >= m.quantity_before;
                    return (
                      <tr key={m.id} className="hover:bg-card-hover/40 transition">
                        <td className="p-3 capitalize font-medium text-secondary-strong">
                          {m.movement_type.replace('_', ' ')}
                        </td>
                        <td className="p-3 font-mono font-bold">
                          <span className={isPositive ? 'text-success' : 'text-warning'}>
                            {isPositive ? `+${m.quantity}` : `-${m.quantity}`}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-muted">
                          {m.quantity_before} → <strong className="text-primary">{m.quantity_after}</strong>
                        </td>
                        <td className="p-3 text-secondary max-w-xs truncate">{m.reason}</td>
                        <td className="p-3 font-mono text-muted">{m.reference || '—'}</td>
                        <td className="p-3 text-secondary">{m.performer_name || 'System'}</td>
                        <td className="p-3 text-right text-muted font-mono">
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
      )}

      {/* Tab 3: Supplier Details */}
      {activeTab === 'supplier' && (
        <div className="p-5 app-panel space-y-4 text-xs">
          {supplier ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-primary">{supplier.name}</h3>
                <div className="p-3 bg-panel-inset rounded-lg border border-border space-y-2">
                  <p className="text-muted">Primary Contact: <strong className="text-primary">{supplier.contact_name || 'Accounts Representative'}</strong></p>
                  <p className="text-muted">Email: <span className="text-accent">{supplier.email || 'N/A'}</span></p>
                  <p className="text-muted">Phone: <span className="text-secondary-strong">{supplier.phone || 'N/A'}</span></p>
                  <p className="text-muted">Website: <a href={supplier.website} target="_blank" rel="noreferrer" className="text-accent underline">{supplier.website}</a></p>
                </div>
              </div>
              <div className="space-y-3">
                <span className="font-semibold text-primary block">Procurement & Warehouse Address</span>
                <div className="p-3 bg-panel-inset rounded-lg border border-border space-y-2">
                  <p className="text-secondary">{supplier.address || 'Address on file with procurement'}</p>
                  {supplier.notes && (
                    <p className="text-muted border-t border-border pt-2">{supplier.notes}</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-muted">No primary supplier currently attached to this SKU.</p>
          )}
        </div>
      )}

      {/* Tab 4: Audit Logs */}
      {activeTab === 'audit' && (
        <div className="app-panel overflow-hidden text-xs">
          <div className="app-scroll-region overflow-x-auto" role="region" aria-label="Product audit history table" tabIndex={0}>
            <table className="app-table min-w-max w-full">
              <thead>
                <tr className="border-b border-border bg-panel-inset/70 text-muted font-medium">
                  <th className="p-3">Action</th>
                  <th className="p-3">User</th>
                  <th className="p-3">IP Address</th>
                  <th className="p-3 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {productAudits.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-muted-subtle">
                      No administrative audit events recorded for this SKU.
                    </td>
                  </tr>
                ) : (
                  productAudits.map((a) => (
                    <tr key={a.id} className="hover:bg-card-hover/40">
                      <td className="p-3 font-mono text-accent-muted font-semibold">{a.action}</td>
                      <td className="p-3 text-secondary">{a.user_name} ({a.user_role})</td>
                      <td className="p-3 font-mono text-muted-subtle">{a.ip_address}</td>
                      <td className="p-3 text-right font-mono text-muted">
                        {new Date(a.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

            </table>
          </div>
        </div>
      )}

      {/* Stock In / Out / Adjust Modal */}
      {stockModalOpen && (
        <AdjustmentDialog title="Record Stock Change" titleId="product-stock-dialog-title" onClose={() => setStockModalOpen(false)}>
          <form onSubmit={handleStockSubmit} className="mt-4 space-y-4 text-xs">
            <div>
              <label htmlFor="product-movement-type" className="block font-medium text-secondary mb-1">Movement Type</label>
              <select
                id="product-movement-type"
                value={stockMovementType}
                onChange={(e) => setStockMovementType(e.target.value as MovementType)}
                className="app-field w-full text-on-control"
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
                <label htmlFor="product-stock-quantity" className="font-medium text-secondary">
                  {stockMovementType === 'adjustment' ? 'Exact New Total Count' : 'Quantity Units'}
                </label>
                <span className="text-muted">Current: {product.quantity} {product.unit}</span>
              </div>
              <input
                type="number"
                min={stockMovementType === 'adjustment' ? 0 : 0.5}
                step="0.5"
                id="product-stock-quantity"
                value={stockQty}
                onChange={(e) => setStockQty(Number(e.target.value))}
                className="app-field w-full text-sm text-on-control font-mono"
                required
              />
            </div>

            <div>
              <label htmlFor="product-stock-reason" className="block font-medium text-secondary mb-1">Reason / Description</label>
              <input
                type="text"
                placeholder="e.g. PO delivery, project deployment, cycle count"
                id="product-stock-reason"
                value={stockReason}
                onChange={(e) => setStockReason(e.target.value)}
                className="app-field w-full text-on-control"
                required
              />
            </div>

            <div>
              <label htmlFor="product-stock-reference" className="block font-medium text-secondary mb-1">Reference (PO/Ticket #)</label>
              <input
                type="text"
                placeholder="e.g. PO-9912 or REQ-241"
                id="product-stock-reference"
                value={stockRef}
                onChange={(e) => setStockRef(e.target.value)}
                className="app-field w-full text-on-control"
              />
            </div>

            {stockError && (
              <div role="alert" className="p-2.5 rounded-lg bg-danger-surface/40 border border-danger-border-subtle/60 text-danger-muted flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                <span>{stockError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setStockModalOpen(false)}
                className="app-button-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingStock}
                className="app-button-primary"
              >
                {isSavingStock ? 'Saving...' : 'Confirm Movement'}
              </button>
            </div>
          </form>
        </AdjustmentDialog>
      )}

      {/* Transfer Modal */}
      {transferModalOpen && (
        <AdjustmentDialog title="Transfer Stock to Location" titleId="product-transfer-dialog-title" onClose={() => setTransferModalOpen(false)}>
          <form onSubmit={handleTransferSubmit} className="mt-4 space-y-4 text-xs">
            <div>
              <p className="font-medium text-secondary mb-1">Source Location</p>
              <div className="p-2.5 bg-panel-inset rounded-lg border border-border text-secondary font-mono">
                {location ? `${location.code} - ${location.name}` : 'Unassigned location'}
              </div>
            </div>

            <div>
              <label htmlFor="product-transfer-destination" className="block font-medium text-secondary mb-1">Destination Location</label>
              <select
                id="product-transfer-destination"
                value={transferDestLoc}
                onChange={(e) => setTransferDestLoc(e.target.value)}
                className="app-field w-full text-on-control"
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
              <label htmlFor="product-transfer-quantity" className="block font-medium text-secondary mb-1">Quantity to Transfer</label>
              <input
                type="number"
                min={0.001}
                step="0.5"
                max={product.quantity}
                id="product-transfer-quantity"
                value={transferQty}
                onChange={(e) => setTransferQty(Number(e.target.value))}
                className="app-field w-full text-sm text-on-control font-mono"
                required
              />
            </div>

            {transferError && (
              <div role="alert" className="p-2.5 rounded-lg bg-danger-surface/40 border border-danger-border-subtle/60 text-danger-muted flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                <span>{transferError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setTransferModalOpen(false)}
                className="app-button-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingTransfer}
                className="app-button-primary"
              >
                {isSavingTransfer ? 'Saving...' : 'Initiate Transfer Order'}
              </button>
            </div>
          </form>
        </AdjustmentDialog>
      )}
    </div>
  );
};
