import type { SupabaseClient } from '@supabase/supabase-js';
import type { Product, Location, MovementType, InventoryReasonCode, InventoryEventSource } from '@/types/inventory';

export interface ProductAuditInput {
  initials?: string;
  reason?: string;
  requestId?: string;
  source?: InventoryWriteSource;
}

export type InventoryWriteSource = Exclude<InventoryEventSource, 'system' | 'legacy'>;

export interface InventoryMovementInput {
  product_id: string;
  location_id: string;
  uom_id: number;
  movement_type: MovementType;
  quantity: number;
  reason: string;
  reference?: string;
  reference_type?: 'purchase_order' | 'other' | 'adjustment';
  reason_code: InventoryReasonCode;
  counted_by_name?: string;
  reverses_event_id?: string;
  inventory_date?: string;
  initials?: string;
  request_id?: string;
  source?: InventoryWriteSource;
}

export interface SaveResult {
  success: boolean;
  error?: string;
  warning?: string;
  product?: Product;
  productId?: string;
  position?: { product_id: string; location_id: string | null; uom_id: number };
}

export interface ProductWriteData extends Partial<Product> {
  initial_stock_reference?: string;
  inventory_change_reason?: string;
}

export const positionKey = (p: Pick<Product, 'id' | 'location_id' | 'uom_id'>) =>
  p.location_id && p.uom_id != null ? `${p.id}~${p.location_id}~${p.uom_id}` : p.id;

export function resolveProduct(products: Product[], key: string) {
  const matches = products.filter(p => positionKey(p) === key || p.id === key);
  return matches.length === 1 ? matches[0] : undefined;
}

export function validateQuantity(value: number, allowZero = false) {
  if (!Number.isFinite(value) || value < 0 || (!allowZero && value === 0) ||
      value > 999999999.999 || Number(value.toFixed(3)) !== value) {
    throw new Error(`Quantity must be ${allowZero ? 'zero or positive' : 'positive'}, with at most three decimal places (maximum 999999999.999).`);
  }
  return value;
}

export function databaseMessage(error: unknown) {
  const e = error as { code?: string; message?: string };
  const message = `${e?.code ? `${e.code}: ` : ''}${e?.message || 'Database request failed.'}`;
  return e?.code === 'PGRST202' || e?.code === 'PGRST204'
    ? `${message} Apply the Phase 1, WBS 3.6, and inventory-ledger migrations, including 20261130115500_inventory_ledger_signature_reference.sql and 20261130123000_inventory_ledger_rpc_reconciliation.sql, then reload this Supabase project's API schema cache; no local fallback was used.` : message;
}

export async function saveAndRefresh(write: () => PromiseLike<{ error: unknown; data?: any }>, refresh: () => Promise<void>): Promise<SaveResult> {
  let result;
  try {
    result = await write();
    if (result.error) throw result.error;
  } catch (error) { return { success: false, error: databaseMessage(error) }; }
  const position = result.data && typeof result.data === 'object' && result.data.product_id ? result.data : undefined;
  const productId = position?.product_id;
  const saved = { productId, position };
  try { await refresh(); return { success: true, ...saved }; }
  catch (error) {
    // A committed mutation must not be retried because a following read failed.
    return { success: true, ...saved, warning: `Saved to Supabase, but refreshing failed. Reload inventory before making more changes. ${databaseMessage(error)}` };
  }
}

export const productPayload = (p: ProductWriteData) => ({
  name: p.name, sku: p.sku, barcode: p.barcode || null, description: p.description || null,
  category_id: p.category_id || null, supplier_id: p.supplier_id || null,
  unit: p.unit, quantity: validateQuantity(Number(p.quantity), true), location_id: p.location_id || null,
  cost: p.cost, selling_price: p.selling_price, status: p.status,
  image_url: p.image_url || null, notes: p.notes || null,
  initial_stock_reference: p.initial_stock_reference?.trim() || null,
  inventory_change_reason: p.inventory_change_reason?.trim() || null,
  // Passive persistence of existing fields only; no new threshold/notification behavior.
  reorder_level: p.reorder_level, reorder_quantity: p.reorder_quantity,
});

export function locationPayload(p: Partial<Location>) {
  const fields: Record<string, unknown> = {};
  if (p.name !== undefined) fields.location_name = p.name.trim();
  if (p.code !== undefined) fields.location_code = p.code.trim().toUpperCase();
  if (p.address !== undefined) fields.address = p.address.trim() || null;
  if (p.description !== undefined) fields.description = p.description.trim() || null;
  return fields;
}

export function inventoryWriter(client: SupabaseClient, refresh: () => Promise<void>) {
  return {
    saveProduct: (product: ProductWriteData, original?: Product, audit?: ProductAuditInput, refreshAfterWrite = true) => saveAndRefresh(() => client.rpc('save_product_with_inventory', {
      p_product: productPayload(product),
      p_product_id: original?.id ?? null,
      p_original_position: original ? { location_id: original.location_id || null, uom_id: original.uom_id, quantity: original.quantity } : null,
      p_initials: audit?.initials?.trim() || null,
      p_reason: audit?.reason?.trim() || null,
      p_request_id: audit?.requestId ?? crypto.randomUUID(),
      p_source: audit?.source ?? 'manual_ui',
    }), refreshAfterWrite ? refresh : async () => {}),
    archive: (id: string) => saveAndRefresh(() => client.from('products').update({ is_active: false, lifecycle_status: 'archived' })
      .eq('product_id', id).select('product_id').single(), refresh),
    addLocation: (p: Partial<Location>) => saveAndRefresh(() => client.from('locations').insert({ ...locationPayload(p), location_type: 'storage' })
      .select('location_id').single(), refresh),
    updateLocation: (id: string, p: Partial<Location>) => saveAndRefresh(() => client.from('locations').update(locationPayload(p))
      .eq('location_id', id).select('location_id').single(), refresh),
    deactivateLocation: (id: string) => saveAndRefresh(() => client.from('locations').update({ is_active: false })
      .eq('location_id', id).select('location_id').single(), refresh),
    addCategory: (p: { name: string; description?: string }) => saveAndRefresh(() => client.from('categories').insert({
      category_code: `CAT-${crypto.randomUUID()}`, category_name: p.name.trim(), description: p.description?.trim() || null,
    }).select('category_id').single(), refresh),
    updateCategory: (id: string, p: { name: string; description?: string }) => saveAndRefresh(() => client.from('categories')
      .update({ category_name: p.name.trim(), description: p.description?.trim() || null }).eq('category_id', id).select('category_id').single(), refresh),
    deactivateCategory: (id: string) => saveAndRefresh(() => client.from('categories').update({ is_active: false })
      .eq('category_id', id).select('category_id').single(), refresh),
    movement: (data: InventoryMovementInput) => {
      const isAdjustment = data.movement_type === 'adjustment';
      const quantity = validateQuantity(data.quantity, isAdjustment);
      if (!['stock_in', 'stock_out', 'return', 'damaged', 'lost', 'adjustment'].includes(data.movement_type)) {
        throw new Error('Use the transfer operation for transfers; this movement type is unsupported.');
      }
      const reason = data.reason.trim();
      const initials = data.initials?.trim();
      const reference = data.reference?.trim();
      if (!reason || reason.length > 500) throw new Error('Enter a reason of 1 to 500 characters.');
      if ((isAdjustment && !initials) || (initials && initials.length > 12)) throw new Error('Enter initials of 1 to 12 characters.');
      if (data.reference_type === 'purchase_order' && (data.movement_type !== 'stock_in' || !reference)) {
        throw new Error('Enter a PO (Purchase Order) reference for stock received against a purchase order.');
      }
      if (!['physical_count', 'receiving', 'issue', 'damage', 'loss', 'return', 'correction', 'other'].includes(data.reason_code)) {
        throw new Error('Choose a valid reason code for this inventory entry.');
      }
      if (data.reason_code === 'correction' && (!isAdjustment || !data.reverses_event_id)) {
        throw new Error('Corrections must be physical counts linked to an original ledger event.');
      }
      if (data.reason_code !== 'correction' && data.reverses_event_id) {
        throw new Error('Only correction entries can link to an earlier ledger event.');
      }
      if (data.counted_by_name && !isAdjustment) {
        throw new Error('Counted-by information only applies to physical counts.');
      }
      return saveAndRefresh(() => client.rpc('record_inventory_movement', {
        p_product_id: data.product_id, p_location_id: data.location_id, p_uom_id: data.uom_id,
        p_movement_type: data.movement_type, p_quantity: quantity, p_reason: reason,
        p_reason_code: data.reason_code,
        p_reference: reference || null, p_reference_type: data.reference_type ?? null,
        p_initials: initials || null, p_counted_by_name: data.counted_by_name?.trim() || null,
        p_reverses_event_id: data.reverses_event_id ?? null,
        p_inventory_date: data.inventory_date ?? null,
        p_request_id: data.request_id ?? crypto.randomUUID(),
        p_source: data.source ?? 'manual_ui',
      }), refresh);
    },
    transfer: (data: { product_id: string; uom_id: number; source_location_id: string; destination_location_id: string; quantity: number; reason: string; request_id?: string }) => {
      validateQuantity(data.quantity);
      if (data.source_location_id === data.destination_location_id) throw new Error('Choose a different destination location.');
      if (typeof data.reason !== 'string' || !data.reason.trim() || data.reason.trim().length > 500) throw new Error('Provide a reason of 1 to 500 characters for this transfer.');
      return saveAndRefresh(() => client.rpc('transfer_inventory', {
        p_product_id: data.product_id, p_uom_id: data.uom_id,
        p_from_location_id: data.source_location_id, p_to_location_id: data.destination_location_id,
        p_quantity: data.quantity, p_notes: data.reason.trim(), p_request_id: data.request_id ?? crypto.randomUUID(),
      }), refresh);
    },
  };
}
