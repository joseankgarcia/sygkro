import React, { useState, useEffect, useId, useRef } from 'react';
import {
  ArrowLeft,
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
  });

  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const focusInvalidField = useRef(false);
  const fieldIdPrefix = useId();
  const fieldId = (field: keyof ProductFormData) => `${fieldIdPrefix}-${field}`;

  const fieldProps = (field: keyof ProductFormData) => ({
    id: fieldId(field),
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `${fieldId(field)}-error` : undefined,
  });

  const renderFieldError = (field: keyof ProductFormData) => errors[field] && (
    <p id={`${fieldId(field)}-error`} className="mt-1 text-xs text-danger">{errors[field]}</p>
  );

  useEffect(() => {
    if (!focusInvalidField.current) return;
    focusInvalidField.current = false;
    const firstInvalidField = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (firstInvalidField ?? errorSummaryRef.current)?.focus();
  }, [errors]);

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
      });
    }
  }, [existingProduct]);

  const handleChange = (field: keyof ProductFormData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear error for that field
    if (errors[field]) {
      if (Object.keys(errors).length === 1) setGlobalError(null);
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
    if (isSaving) return;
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
      focusInvalidField.current = true;
      setErrors(fieldErrors);
      setGlobalError(fieldErrors.image_url
        ? `The saved product image URL is invalid. ${fieldErrors.image_url}`
        : 'Please resolve the validation issues highlighted below.');
      return;
    }

    setIsSaving(true);
    try {
      if (isEditing && editProductId) {
        const res = await updateProduct(editProductId, result.data);
        if (res.success) {
          if (res.warning) alert(res.warning);
          onNavigate(res.product ? `/dashboard/inventory/${positionKey(res.product)}` : '/dashboard/inventory');
        } else {
          setGlobalError(res.error || 'Failed to update product');
        }
      } else {
        const res = await addProduct(result.data);
        if (res.success) {
          if (res.warning) alert(res.warning);
          onNavigate(res.product ? `/dashboard/inventory/${positionKey(res.product)}` : '/dashboard/inventory');
        } else {
          setGlobalError(res.error || 'Failed to save product');
        }
      }
    } finally { setIsSaving(false); }
  };

  return (
    <div className="min-w-0 space-y-4">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <button
          onClick={() => onNavigate('/dashboard/inventory')}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-sm text-sm text-muted hover:text-primary transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Cancel and return to inventory</span>
        </button>
        <span className="text-xs text-muted">
          Author: {currentUser.first_name} ({currentUser.role})
        </span>
      </div>

      <div className="flex items-end justify-between gap-3 pb-1">
        <div>
          <h1 className="app-page-title">
            {isEditing ? `Edit Product: ${existingProduct?.sku}` : 'Add New Inventory Product'}
          </h1>
          <p className="app-page-description">
            Fields marked with an asterisk are required.
          </p>
        </div>
      </div>

      <div ref={errorSummaryRef} role="alert" tabIndex={-1} className="empty:absolute">
        {globalError && (
          <div className="flex items-start gap-2.5 rounded-md border border-danger-border-subtle bg-danger-surface p-3 text-sm text-danger-muted">
            <AlertCircle aria-hidden="true" className="w-5 h-5 text-danger shrink-0" />
            <span>{globalError}</span>
          </div>
        )}
      </div>

      <form ref={formRef} onSubmit={handleSubmit} className="app-panel divide-y divide-border text-sm">
        {/* Section 1: General Product Information */}
        <section className="space-y-4 p-3 sm:p-5">
          <h2 className="app-section-title">General Information</h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Product Name */}
            <div className="md:col-span-2">
              <label htmlFor={fieldId('name')} className="block font-medium text-secondary mb-1">
                Product Title / Model Name <span aria-hidden="true" className="text-muted">*</span>
              </label>
              <input
                {...fieldProps('name')}
                aria-required="true"
                type="text"
                placeholder="e.g. Dell XPS 15 9530 (i9/32GB/1TB)"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                className="app-field w-full"
              />
              {renderFieldError('name')}
            </div>

            {/* SKU */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-1">
                <label htmlFor={fieldId('sku')} className="font-medium text-secondary">
                  Stock Keeping Unit (SKU) <span aria-hidden="true" className="text-muted">*</span>
                </label>
                <button
                  type="button"
                  onClick={generateRandomSKU}
                  className="inline-flex min-h-6 items-center gap-1 rounded-sm text-xs font-medium text-accent-muted hover:text-accent-hover cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  Auto Generate
                </button>
              </div>
              <input
                {...fieldProps('sku')}
                aria-required="true"
                type="text"
                placeholder="e.g. LAP-DELL-XPS15"
                value={formData.sku}
                onChange={(e) => handleChange('sku', e.target.value)}
                className="app-field w-full"
              />
              {renderFieldError('sku')}
            </div>

            {/* Barcode */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-1">
                <label htmlFor={fieldId('barcode')} className="font-medium text-secondary">
                  Barcode (EAN-13 / UPC / Code-128)
                </label>
                <button
                  type="button"
                  onClick={generateRandomBarcode}
                  className="inline-flex min-h-6 items-center gap-1 rounded-sm text-xs font-medium text-accent-muted hover:text-accent-hover cursor-pointer"
                >
                  <ScanBarcode className="w-3 h-3" />
                  Generate Mock Code
                </button>
              </div>
              <input
                {...fieldProps('barcode')}
                type="text"
                placeholder="e.g. 0884116418892"
                value={formData.barcode}
                onChange={(e) => handleChange('barcode', e.target.value)}
                className="app-field w-full"
              />
              {renderFieldError('barcode')}
            </div>

            {/* Category */}
            <div>
              <label htmlFor={fieldId('category_id')} className="block font-medium text-secondary mb-1">Product Category</label>
              <select
                {...fieldProps('category_id')}
                value={formData.category_id}
                onChange={(e) => handleChange('category_id', e.target.value)}
                className="app-field w-full"
              >
                <option value="">Select Category...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              {renderFieldError('category_id')}
            </div>

            {/* Status */}
            <div>
              <label htmlFor={fieldId('status')} className="block font-medium text-secondary mb-1">Product Lifecycle Status</label>
              <select
                {...fieldProps('status')}
                value={formData.status}
                onChange={(e) => handleChange('status', e.target.value as ProductStatus)}
                className="app-field w-full"
              >
                <option value="active">Active (Available for transactions)</option>
                <option value="archived">Archived (Historical preservation)</option>
                <option value="discontinued">Discontinued by manufacturer</option>
              </select>
              {renderFieldError('status')}
            </div>

            {/* Description */}
            <div className="md:col-span-2">
              <label htmlFor={fieldId('description')} className="block font-medium text-secondary mb-1">Detailed Technical Specifications</label>
              <textarea
                {...fieldProps('description')}
                rows={3}
                placeholder="Key technical specs, memory configuration, warranty terms..."
                value={formData.description}
                onChange={(e) => handleChange('description', e.target.value)}
                className="app-field w-full"
              />
              {renderFieldError('description')}
            </div>
          </div>
        </section>

        {/* Section 2: Inventory & Warehouse Location */}
        <section className="space-y-4 p-3 sm:p-5">
          <h2 className="app-section-title">Stock Quantities & Storage Location</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {/* Quantity */}
            <div className="lg:col-span-2">
              <label htmlFor={fieldId('quantity')} className="block font-medium text-secondary mb-1">
                Initial Stock <span aria-hidden="true" className="text-muted">*</span>
              </label>
              <input
                {...fieldProps('quantity')}
                aria-required="true"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.5"
                value={formData.quantity}
                onChange={(e) => handleChange('quantity', e.target.value)}
                className="app-field w-full tabular-nums"
              />
              {renderFieldError('quantity')}
            </div>

            {/* Unit */}
            <div className="lg:col-span-2">
              <label htmlFor={fieldId('unit')} className="block font-medium text-secondary mb-1">Unit of Measure <span aria-hidden="true" className="text-muted">*</span></label>
              <input
                {...fieldProps('unit')}
                aria-required="true"
                type="text"
                placeholder="units, pcs, boxes, sets"
                value={formData.unit}
                onChange={(e) => handleChange('unit', e.target.value)}
                className="app-field w-full"
              />
              {renderFieldError('unit')}
            </div>

            {/* Location */}
            <div className="sm:col-span-2 lg:col-span-2">
              <label htmlFor={fieldId('location_id')} className="block font-medium text-secondary mb-1">Warehouse Location</label>
              <select
                {...fieldProps('location_id')}
                value={formData.location_id}
                onChange={(e) => handleChange('location_id', e.target.value)}
                className="app-field w-full"
              >
                <option value="">Select Warehouse...</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.code} - {l.name}</option>
                ))}
              </select>
              {renderFieldError('location_id')}
            </div>

            {/* Reorder Level */}
            <div className="lg:col-span-3">
              <label htmlFor={fieldId('reorder_level')} className="block font-medium text-secondary mb-1">
                Reorder Alert Level
              </label>
              <input
                {...fieldProps('reorder_level')}
                type="number"
                inputMode="numeric"
                min={0}
                value={formData.reorder_level}
                onChange={(e) => handleChange('reorder_level', e.target.value)}
                className="app-field w-full tabular-nums"
              />
              {renderFieldError('reorder_level')}
            </div>

            {/* Reorder Quantity */}
            <div className="lg:col-span-3">
              <label htmlFor={fieldId('reorder_quantity')} className="block font-medium text-secondary mb-1">
                Batch Reorder Qty
              </label>
              <input
                {...fieldProps('reorder_quantity')}
                type="number"
                inputMode="numeric"
                min={1}
                value={formData.reorder_quantity}
                onChange={(e) => handleChange('reorder_quantity', e.target.value)}
                className="app-field w-full tabular-nums"
              />
              {renderFieldError('reorder_quantity')}
            </div>
          </div>
        </section>

        {/* Section 3: Pricing & Supplier */}
        <section className="space-y-4 p-3 sm:p-5">
          <h2 className="app-section-title">Cost, Pricing & Vendor Procurement</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Cost */}
            <div>
              <label htmlFor={fieldId('cost')} className="block font-medium text-secondary mb-1">
                Landed Unit Cost ($) <span aria-hidden="true" className="text-muted">*</span>
              </label>
              <input
                {...fieldProps('cost')}
                aria-required="true"
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                value={formData.cost}
                onChange={(e) => handleChange('cost', e.target.value)}
                className="app-field w-full tabular-nums"
              />
              {renderFieldError('cost')}
            </div>

            {/* Selling Price */}
            <div>
              <label htmlFor={fieldId('selling_price')} className="block font-medium text-secondary mb-1">
                Selling / MSRP Price ($) <span aria-hidden="true" className="text-muted">*</span>
              </label>
              <input
                {...fieldProps('selling_price')}
                aria-required="true"
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                value={formData.selling_price}
                onChange={(e) => handleChange('selling_price', e.target.value)}
                className="app-field w-full tabular-nums"
              />
              {renderFieldError('selling_price')}
            </div>

            {/* Supplier */}
            <div className="sm:col-span-2 lg:col-span-1">
              <label htmlFor={fieldId('supplier_id')} className="block font-medium text-secondary mb-1">Primary Supplier</label>
              <select
                {...fieldProps('supplier_id')}
                value={formData.supplier_id}
                onChange={(e) => handleChange('supplier_id', e.target.value)}
                className="app-field w-full"
              >
                <option value="">Select Primary Supplier...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              {renderFieldError('supplier_id')}
            </div>
          </div>
        </section>

        {/* Section 4: Additional Notes */}
        <div className="space-y-2 p-3 sm:p-5">
          <label htmlFor={fieldId('notes')} className="block font-semibold text-primary">Internal Operations Notes (Optional)</label>
          <input
            {...fieldProps('notes')}
            type="text"
            placeholder="Special handling instructions, rack shelf tags, RMA terms..."
            value={formData.notes}
            onChange={(e) => handleChange('notes', e.target.value)}
            className="app-field w-full"
          />
          {renderFieldError('notes')}
        </div>

        {/* Submit Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 p-3 sm:p-5">
          <button
            type="button"
            onClick={() => onNavigate('/dashboard/inventory')}
            className="app-button-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="app-button-primary"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Saving product...' : isEditing ? 'Save Product Changes' : 'Create Product Record'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
