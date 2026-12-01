import { accountInitials, InventoryAuditFields, referenceLimit, submissionId } from './inventoryAuditFields';
import React, { useRef, useState, useEffect } from 'react';
import {
  ArrowLeft,
  Package,
  Layers,
  Truck,
  MapPin,
  DollarSign,
  AlertCircle,
  Save,
  ScanBarcode,
  Sparkles,
} from 'lucide-react';
import { positionKey, resolveProduct } from '@/lib/supabase/inventoryPersistence';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { productSchema, ProductFormData } from '@/lib/validation/schemas';
import { ProductStatus } from '@/types/inventory';

interface ProductFormPageProps {
  editProductId?: string;
  onNavigate: (route: string) => void;
}

export const ProductFormPage: React.FC<ProductFormPageProps> = ({
  editProductId,
  onNavigate,
}) => {
  const { products, categories, suppliers, locations, addProduct, updateProduct, currentUser } =
    useInventoryStore();

  const isEditing = Boolean(editProductId);
  const existingProduct = resolveProduct(products, editProductId || '');

  const [formData, setFormData] = useState<ProductFormData>({
    name: '',
    sku: '',
    barcode: '',
    description: '',
    category_id: categories[0]?.id || '',
    supplier_id: suppliers[0]?.id || '',
    location_id: locations[0]?.id || '',
    unit: 'units',
    cost: 0,
    selling_price: 0,
    quantity: 0,
    reorder_level: 10,
    reorder_quantity: 20,
    status: 'active',
    image_url: '',
    notes: '',
    initial_stock_reference: '',
    inventory_change_reason: '',
  });

  const [auditAttempted, setAuditAttempted] = useState(false);
  const pendingSave = useRef<{ payload: string; id: string } | null>(null);
  const saving = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);

  useEffect(() => {
    if (existingProduct) {
      setFormData({
        name: existingProduct.name,
        sku: existingProduct.sku,
        barcode: existingProduct.barcode || '',
        description: existingProduct.description || '',
        category_id: existingProduct.category_id || '',
        supplier_id: existingProduct.supplier_id || '',
        location_id: existingProduct.location_id || '',
        unit: existingProduct.unit || 'units',
        cost: existingProduct.cost,
        selling_price: existingProduct.selling_price,
        quantity: existingProduct.quantity,
        reorder_level: existingProduct.reorder_level,
        reorder_quantity: existingProduct.reorder_quantity,
        status: existingProduct.status,
        image_url: existingProduct.image_url || '',
        notes: existingProduct.notes || '',
        initial_stock_reference: '',
        inventory_change_reason: '',
      });
    }
  }, [existingProduct]);

  const hasInventoryChange = Boolean(existingProduct) && (
    Number(formData.quantity) !== existingProduct?.quantity ||
    formData.location_id !== (existingProduct?.location_id || '') ||
    formData.unit.trim().toLowerCase() !== existingProduct?.unit.trim().toLowerCase()
  );
  const needsOpeningStockAudit = !isEditing && Number(formData.quantity) > 0;
  const needsOpeningStockReference = Number(formData.quantity) > 0
    && (!isEditing || !existingProduct?.location_id);

  const handleChange = (field: keyof ProductFormData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear error for that field
    if (errors[field]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
  };

  const generateRandomSKU = () => {
    const prefix = categories.find((c) => c.id === formData.category_id)?.name.slice(0, 3).toUpperCase() || 'ITM';
    const rand = Math.floor(1000 + Math.random() * 9000);
    handleChange('sku', `${prefix}-${rand}`);
  };

  const generateRandomBarcode = () => {
    // Generate valid 13-digit EAN style number
    const random12 = '0' + Math.floor(100000000000 + Math.random() * 900000000000).toString();
    handleChange('barcode', random12);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    if (isEditing && !existingProduct) { setGlobalError('Select an exact inventory position from the inventory list before editing.'); return; }
    setErrors({});
    setGlobalError(null);

    // Validate with Zod
    const result = productSchema.safeParse(formData);
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.issues.forEach((issue) => {
        const fieldName = issue.path[0] as string;
        if (!fieldErrors[fieldName]) {
          fieldErrors[fieldName] = issue.message;
        }
      });
      setErrors(fieldErrors);
      setGlobalError('Please resolve the validation issues highlighted below.');
      return;
    }

    const auditErrors: Record<string, string> = {};
    const hasOpeningStock = !isEditing && result.data.quantity > 0;
    const needsOpeningReference = result.data.quantity > 0
      && (!isEditing || !existingProduct?.location_id);
    const hasInventoryMutation = isEditing && Boolean(existingProduct) && (
      result.data.quantity !== existingProduct?.quantity ||
      result.data.location_id !== (existingProduct?.location_id || '') ||
      result.data.unit.trim().toLowerCase() !== existingProduct?.unit.trim().toLowerCase()
    );
    if (needsOpeningReference && !result.data.initial_stock_reference?.trim()) {
      auditErrors.initial_stock_reference = 'Enter the PO or reference number for opening stock.';
    }
    if ((hasOpeningStock || hasInventoryMutation) && !result.data.inventory_change_reason?.trim()) {
      auditErrors.inventory_change_reason = 'Explain why inventory is being added or changed.';
    }
    if (Object.keys(auditErrors).length > 0) {
      setErrors(auditErrors);
      setGlobalError('Please provide the required inventory audit details.');
      return;
    }

    setAuditAttempted(true);
    const signedInitials = accountInitials(currentUser.first_name, currentUser.last_name);
    const reason = result.data.inventory_change_reason?.trim() || '';
    if ((!isEditing || hasInventoryChange) && !signedInitials) return;
    if ((hasOpeningStock || hasInventoryMutation) && !reason) return;

    saving.current = true;
    setIsSaving(true);
    try {
      const audit = { initials: signedInitials, reason: hasOpeningStock || hasInventoryMutation ? reason : undefined };
      const requestId = submissionId(pendingSave, { editProductId, data: result.data, audit });
      if (isEditing && editProductId) {
        const res = await updateProduct(editProductId, result.data, { ...audit, requestId });
        if (res.success) {
          if (res.warning) alert(res.warning);
          onNavigate(res.product ? `/dashboard/inventory/${positionKey(res.product)}` : '/dashboard/inventory');
        } else {
          setGlobalError(res.error || 'Failed to update product');
        }
      } else {
        const res = await addProduct(result.data, { initials: signedInitials, requestId });
        if (res.success) {
          if (res.warning) alert(res.warning);
          onNavigate(res.product ? `/dashboard/inventory/${positionKey(res.product)}` : '/dashboard/inventory');
        } else {
          setGlobalError(res.error || 'Failed to save product');
        }
      }
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top bar */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => onNavigate('/dashboard/inventory')}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-primary transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Cancel and return to inventory</span>
        </button>
        <span className="text-xs text-muted-subtle font-mono">
          Author: {currentUser.first_name} ({currentUser.role})
        </span>
      </div>

      <div className="flex items-center justify-between pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
            {isEditing ? `Edit Product: ${existingProduct?.sku}` : 'Add New Inventory Product'}
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            Define SKU codes, warehouse storage bins, reorder limits, and financial margins
          </p>
        </div>
      </div>

      {globalError && (
        <div className="p-4 rounded-xl bg-danger-surface/50 border border-danger-border-subtle/80 text-danger-muted text-xs flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 text-danger shrink-0" />
          <span>{globalError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6 text-xs">
        {/* Section 1: General Product Information */}
        <div className="p-5 rounded-xl bg-card border border-border space-y-4">
          <div className="flex items-center gap-2 border-b border-border pb-3">
            <Package className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-primary">General Information</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Product Name */}
            <div className="md:col-span-2">
              <label className="block font-medium text-secondary mb-1">
                Product Title / Model Name <span className="text-accent">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Dell XPS 15 9530 (i9/32GB/1TB)"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                className={`w-full rounded-lg bg-control-inset border px-3 py-2 text-sm text-on-control focus:outline-hidden ${
                  errors.name ? 'border-danger-border' : 'border-border focus:border-focus'
                }`}
              />
              {errors.name && <p className="text-[11px] text-danger mt-1">{errors.name}</p>}
            </div>

            {/* SKU */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-medium text-secondary">
                  Stock Keeping Unit (SKU) <span className="text-accent">*</span>
                </label>
                <button
                  type="button"
                  onClick={generateRandomSKU}
                  className="text-[11px] text-accent hover:text-accent-hover flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  Auto Generate
                </button>
              </div>
              <input
                type="text"
                placeholder="e.g. LAP-DELL-XPS15"
                value={formData.sku}
                onChange={(e) => handleChange('sku', e.target.value)}
                className={`w-full rounded-lg bg-control-inset border px-3 py-2 text-sm font-mono text-accent-muted focus:outline-hidden ${
                  errors.sku ? 'border-danger-border' : 'border-border focus:border-focus'
                }`}
              />
              {errors.sku && <p className="text-[11px] text-danger mt-1">{errors.sku}</p>}
            </div>

            {/* Barcode */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-medium text-secondary">
                  Barcode (EAN-13 / UPC / Code-128)
                </label>
                <button
                  type="button"
                  onClick={generateRandomBarcode}
                  className="text-[11px] text-accent hover:text-accent-hover flex items-center gap-1 cursor-pointer"
                >
                  <ScanBarcode className="w-3 h-3" />
                  Generate Mock Code
                </button>
              </div>
              <input
                type="text"
                placeholder="e.g. 0884116418892"
                value={formData.barcode}
                onChange={(e) => handleChange('barcode', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm font-mono text-on-control focus:outline-hidden focus:border-focus"
              />
            </div>

            {/* Category */}
            <div>
              <label className="block font-medium text-secondary mb-1">Product Category</label>
              <select
                value={formData.category_id}
                onChange={(e) => handleChange('category_id', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-secondary-strong focus:outline-hidden"
              >
                <option value="">Select Category...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {/* Status */}
            <div>
              <label className="block font-medium text-secondary mb-1">Product Lifecycle Status</label>
              <select
                value={formData.status}
                onChange={(e) => handleChange('status', e.target.value as ProductStatus)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-secondary-strong focus:outline-hidden"
              >
                <option value="active">Active (Available for transactions)</option>
                <option value="archived">Archived (Historical preservation)</option>
                <option value="discontinued">Discontinued by manufacturer</option>
              </select>
            </div>

            {/* Description */}
            <div className="md:col-span-2">
              <label className="block font-medium text-secondary mb-1">Detailed Technical Specifications</label>
              <textarea
                rows={3}
                placeholder="Key technical specs, memory configuration, warranty terms..."
                value={formData.description}
                onChange={(e) => handleChange('description', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-on-control focus:outline-hidden focus:border-focus"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Inventory & Warehouse Location */}
        <div className="p-5 rounded-xl bg-card border border-border space-y-4">
          <div className="flex items-center gap-2 border-b border-border pb-3">
            <MapPin className="w-4 h-4 text-location" />
            <h2 className="text-sm font-semibold text-primary">Stock Quantities & Storage Location</h2>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {/* Quantity */}
            <div>
              <label className="block font-medium text-secondary mb-1">
                {isEditing ? 'Stock Quantity' : 'Initial Stock'} <span className="text-accent">*</span>
              </label>
              <input
                type="number"
                min={0}
                step="0.001"
                value={formData.quantity}
                onChange={(e) => handleChange('quantity', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm font-mono text-on-control"
              />
              {errors.quantity && <p className="text-[11px] text-danger mt-1">{errors.quantity}</p>}
            </div>

            {(!isEditing || hasInventoryChange) && (
              <div className="col-span-2 md:col-span-5 grid gap-3 sm:grid-cols-2">
                <InventoryAuditFields prefix="product-audit" initials={accountInitials(currentUser.first_name, currentUser.last_name)} attempted={auditAttempted} />
              </div>
            )}

            {/* Unit */}
            <div>
              <label className="block font-medium text-secondary mb-1">Unit of Measure</label>
              <input
                type="text"
                placeholder="units, pcs, boxes, sets"
                value={formData.unit}
                onChange={(e) => handleChange('unit', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm text-on-control"
              />
            </div>

            {/* Location */}
            <div>
              <label className="block font-medium text-secondary mb-1">Warehouse Location</label>
              <select
                value={formData.location_id}
                onChange={(e) => handleChange('location_id', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-2.5 py-2 text-secondary-strong"
              >
                <option value="">Select Warehouse...</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.code} - {l.name}</option>
                ))}
              </select>
            </div>

            {/* Reorder Level */}
            <div>
              <label className="block font-medium text-secondary mb-1">
                Reorder Alert Level
              </label>
              <input
                type="number"
                min={0}
                value={formData.reorder_level}
                onChange={(e) => handleChange('reorder_level', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm font-mono text-on-control"
              />
            </div>

            {/* Reorder Quantity */}
            <div>
              <label className="block font-medium text-secondary mb-1">
                Batch Reorder Qty
              </label>
              <input
                type="number"
                min={1}
                value={formData.reorder_quantity}
                onChange={(e) => handleChange('reorder_quantity', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm font-mono text-on-control"
              />
            </div>
          </div>

          {needsOpeningStockReference && (
            <div className={`grid grid-cols-1 ${needsOpeningStockAudit ? 'md:grid-cols-2' : ''} gap-4 border-t border-border pt-4`}>
              <div>
                <label className="block font-medium text-secondary mb-1">
                  Opening Stock PO (Purchase Order) / Reference # <span className="text-accent">*</span>
                </label>
                <input
                  type="text"
                  maxLength={referenceLimit}
                  value={formData.initial_stock_reference}
                  onChange={(e) => handleChange('initial_stock_reference', e.target.value)}
                  placeholder="e.g. PO-1042"
                  required
                  className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm text-on-control"
                />
                {errors.initial_stock_reference && <p className="text-[11px] text-danger mt-1">{errors.initial_stock_reference}</p>}
              </div>
              {needsOpeningStockAudit && (
                <div>
                  <label className="block font-medium text-secondary mb-1">
                    Reason for Opening Stock <span className="text-accent">*</span>
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={formData.inventory_change_reason}
                    onChange={(e) => handleChange('inventory_change_reason', e.target.value)}
                    placeholder="Explain why this stock is being entered."
                    required
                    className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm text-on-control"
                  />
                  {errors.inventory_change_reason && <p className="text-[11px] text-danger mt-1">{errors.inventory_change_reason}</p>}
                </div>
              )}
            </div>
          )}

          {isEditing && hasInventoryChange && (
            <div className="border-t border-border pt-4">
              <label className="block font-medium text-secondary mb-1">
                Reason for Inventory Change <span className="text-accent">*</span>
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={formData.inventory_change_reason}
                onChange={(e) => handleChange('inventory_change_reason', e.target.value)}
                placeholder="Explain why the stock quantity, location, or unit is changing."
                required
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm text-on-control"
              />
              {errors.inventory_change_reason && <p className="text-[11px] text-danger mt-1">{errors.inventory_change_reason}</p>}
            </div>
          )}
        </div>

        {/* Section 3: Pricing & Supplier */}
        <div className="p-5 rounded-xl bg-card border border-border space-y-4">
          <div className="flex items-center gap-2 border-b border-border pb-3">
            <DollarSign className="w-4 h-4 text-success" />
            <h2 className="text-sm font-semibold text-primary">Cost, Pricing & Vendor Procurement</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Cost */}
            <div>
              <label className="block font-medium text-secondary mb-1">
                Landed Unit Cost ($) <span className="text-accent">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={formData.cost}
                onChange={(e) => handleChange('cost', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm font-mono text-on-control"
              />
              {errors.cost && <p className="text-[11px] text-danger mt-1">{errors.cost}</p>}
            </div>

            {/* Selling Price */}
            <div>
              <label className="block font-medium text-secondary mb-1">
                Selling / MSRP Price ($) <span className="text-accent">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={formData.selling_price}
                onChange={(e) => handleChange('selling_price', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-sm font-mono text-on-control"
              />
              {errors.selling_price && <p className="text-[11px] text-danger mt-1">{errors.selling_price}</p>}
            </div>

            {/* Supplier */}
            <div>
              <label className="block font-medium text-secondary mb-1">Primary Supplier</label>
              <select
                value={formData.supplier_id}
                onChange={(e) => handleChange('supplier_id', e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-secondary-strong"
              >
                <option value="">Select Primary Supplier...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Section 4: Additional Notes */}
        <div className="p-5 rounded-xl bg-card border border-border space-y-3">
          <label className="block font-semibold text-primary">Internal Operations Notes (Optional)</label>
          <input
            type="text"
            placeholder="Special handling instructions, rack shelf tags, RMA terms..."
            value={formData.notes}
            onChange={(e) => handleChange('notes', e.target.value)}
            className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-on-control"
          />
        </div>

        {/* Submit Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
          <button
            type="button"
            onClick={() => onNavigate('/dashboard/inventory')}
            className="px-4 py-2 rounded-lg bg-control hover:bg-control-hover text-secondary font-medium transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-accent-action hover:bg-accent-action-hover font-semibold text-on-accent transition shadow-sm cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{isEditing ? 'Save Product Changes' : 'Create Product Record'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
