export type Role = 'admin' | 'manager' | 'server' | 'staff' | 'viewer' | 'guest';

export type ProductStatus = 'active' | 'archived' | 'discontinued';

export type MovementType =
  | 'initial'
  | 'stock_in'
  | 'stock_out'
  | 'adjustment'
  | 'transfer'
  | 'return'
  | 'damaged'
  | 'lost';

export type TransferStatus = 'pending' | 'in_transit' | 'completed' | 'cancelled';

export type InventoryReasonCode =
  | 'physical_count'
  | 'receiving'
  | 'issue'
  | 'damage'
  | 'loss'
  | 'return'
  | 'correction'
  | 'transfer'
  | 'initial_stock'
  | 'other';

export type InventoryEventSource = 'manual_ui' | 'import' | 'integration' | 'system' | 'legacy';

export const INVENTORY_REASON_LABELS: Record<InventoryReasonCode, string> = {
  physical_count: 'Physical count',
  receiving: 'Receiving',
  issue: 'Issue / dispatch',
  damage: 'Damaged stock',
  loss: 'Lost stock',
  return: 'Return',
  correction: 'Correction',
  transfer: 'Transfer',
  initial_stock: 'Initial stock',
  other: 'Other',
};

export const INVENTORY_REASON_CODES_BY_MOVEMENT: Record<MovementType, InventoryReasonCode[]> = {
  initial: ['initial_stock'],
  stock_in: ['receiving', 'other'],
  stock_out: ['issue', 'other'],
  adjustment: ['physical_count', 'correction', 'other'],
  transfer: ['transfer'],
  return: ['return', 'other'],
  damaged: ['damage', 'other'],
  lost: ['loss', 'other'],
};

export const DEFAULT_INVENTORY_REASON_BY_MOVEMENT: Record<MovementType, InventoryReasonCode> = {
  initial: 'initial_stock',
  stock_in: 'receiving',
  stock_out: 'issue',
  adjustment: 'physical_count',
  transfer: 'transfer',
  return: 'return',
  damaged: 'damage',
  lost: 'loss',
};

export interface Organization {
  id: string;
  name: string;
  slug: string;
  logo_url?: string;
  currency: string;
  default_reorder_level: number;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  organization_id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  avatar_url?: string;
  status: 'active' | 'suspended' | 'invited';
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  organization_id: string;
  name: string;
  description?: string;
  created_at: string;
  updated_at: string;
  product_count?: number;
}

export interface Supplier {
  id: string;
  organization_id: string;
  name: string;
  contact_name?: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface Location {
  id: string;
  organization_id: string;
  name: string;
  code: string;
  address?: string;
  description?: string;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  organization_id: string;
  sku: string;
  barcode?: string;
  name: string;
  description?: string;
  category_id?: string;
  supplier_id?: string;
  location_id?: string;
  uom_id?: number;
  unit: string;
  cost: number;
  selling_price: number;
  quantity: number;
  reorder_level: number;
  reorder_quantity: number;
  status: ProductStatus;
  image_url?: string;
  notes?: string;
  created_by?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;

  // Joined relation fields for ease of display
  category?: Category;
  supplier?: Supplier;
  location?: Location;
}

export type InventoryReferenceType = 'initial' | 'adjustment' | 'purchase_order' | 'transfer' | 'other';

export interface InventoryMovement {
  id: string;
  organization_id: string;
  product_id: string;
  product_name?: string;
  uom_id?: number;
  quantity_delta?: number;
  product_name_is_current?: boolean;
  product_sku?: string;
  initials?: string;
  reference_type?: InventoryReferenceType;
  location_id?: string;
  movement_type: MovementType;
  quantity: number;
  counted_quantity?: number;
  quantity_before: number;
  quantity_after: number;
  reason: string;
  reason_code?: InventoryReasonCode;
  source?: InventoryEventSource;
  inventory_date?: string;
  counted_by_name?: string;
  reverses_event_id?: string;
  reference?: string;
  recorded_by_initials?: string;
  performed_by?: string;
  performer_name?: string;
  created_at: string;

  // Joined
  product?: Product;
  location?: Location;
}

export interface InventoryTransfer {
  id: string;
  organization_id: string;
  product_id: string;
  uom_id?: number;
  source_location_id: string;
  destination_location_id: string;
  quantity: number;
  status: TransferStatus;
  initiated_by?: string;
  performer_name?: string;
  completed_by?: string;
  created_at: string;
  completed_at?: string;

  // Joined
  product?: Product;
  source_location?: Location;
  destination_location?: Location;
}

export interface AuditLog {
  id: string;
  organization_id: string;
  user_id?: string;
  user_name?: string;
  user_role?: Role;
  action: string;
  entity_type: string;
  entity_id?: string;
  previous_values?: Record<string, any>;
  new_values?: Record<string, any>;
  changes_old?: Record<string, any>;
  changes_new?: Record<string, any>;
  ip_address?: string;
  created_at: string;
}

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface InventoryFilters {
  search?: string;
  categoryId?: string;
  supplierId?: string;
  locationId?: string;
  stockStatus?: StockStatus | 'all';
  productStatus?: ProductStatus | 'all';
  sortBy?: 'name' | 'sku' | 'quantity' | 'cost' | 'selling_price' | 'updated_at';
  sortOrder?: 'asc' | 'desc';
}
