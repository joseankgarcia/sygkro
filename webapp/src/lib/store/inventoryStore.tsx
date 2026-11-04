import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  Organization,
  Profile,
  Category,
  Supplier,
  Location,
  Product,
  InventoryMovement,
  InventoryTransfer,
  AuditLog,
  MovementType,
  Role,
} from '@/types/inventory';
import { getSupabaseClient, isSupabaseConfigured, supabaseConfigurationError } from '@/lib/supabase/client';

interface InventoryStoreContextType {
  // State
  organization: Organization;
  users: Profile[];
  currentUser: Profile;
  categories: Category[];
  suppliers: Supplier[];
  locations: Location[];
  products: Product[];
  movements: InventoryMovement[];
  transfers: InventoryTransfer[];
  auditLogs: AuditLog[];
  isLoaded: boolean;
  isSupabaseActive: boolean;
  inventoryError: string | null;
  reloadInventory: () => Promise<void>;

  // Actions
  permissions: string[];
  hasPermission: (permission: string) => boolean;
  signOut: () => Promise<void>;
  addProduct: (
    product: Omit<Product, 'id' | 'created_at' | 'updated_at' | 'organization_id'>
  ) => { success: boolean; error?: string; product?: Product };
  updateProduct: (id: string, product: Partial<Product>) => { success: boolean; error?: string };
  archiveProduct: (id: string) => { success: boolean; error?: string };
  deleteProduct: (id: string) => { success: boolean; error?: string };

  recordMovement: (data: {
    product_id: string;
    movement_type: MovementType;
    quantity: number;
    reason: string;
    reference?: string;
    location_id?: string;
  }) => Promise<{ success: boolean; error?: string }>;

  initiateTransfer: (data: {
    product_id: string;
    source_location_id: string;
    destination_location_id: string;
    quantity: number;
  }) => Promise<{ success: boolean; error?: string }>;

  completeTransfer: (id: string) => { success: boolean; error?: string };
  cancelTransfer: (id: string) => { success: boolean; error?: string };

  addCategory: (cat: { name: string; description?: string }) => { success: boolean; error?: string };
  updateCategory: (
    id: string,
    cat: { name: string; description?: string }
  ) => { success: boolean; error?: string };
  deleteCategory: (id: string) => { success: boolean; error?: string };

  addSupplier: (
    sup: Omit<Supplier, 'id' | 'created_at' | 'updated_at' | 'organization_id'>
  ) => { success: boolean; error?: string };
  updateSupplier: (id: string, sup: Partial<Supplier>) => { success: boolean; error?: string };
  deleteSupplier: (id: string) => { success: boolean; error?: string };

  addLocation: (
    loc: Omit<Location, 'id' | 'created_at' | 'updated_at' | 'organization_id'>
  ) => { success: boolean; error?: string };
  updateLocation: (id: string, loc: Partial<Location>) => { success: boolean; error?: string };
  deleteLocation: (id: string) => { success: boolean; error?: string };

  updateOrganization: (data: Partial<Organization>) => void;

  exportToCSV: (filteredProducts?: Product[]) => void;
  importFromCSV: (csvContent: string) => {
    success: boolean;
    importedCount: number;
    errors: string[];
  };
  resetToDemoData: () => void;
  resetToSeedData: () => void;
}

const InventoryStoreContext = createContext<InventoryStoreContextType | undefined>(undefined);

const EMPTY_ORGANIZATION = {
  id: '',
  name: 'Inventory Management & Catering System',
  slug: 'catering-inventory',
  currency: 'USD',
  default_reorder_level: 0,
  created_at: '',
  updated_at: '',
} as Organization;

const EMPTY_USER = {
  id: '',
  organization_id: '',
  email: '',
  first_name: '',
  last_name: '',
  role: 'viewer',
  is_active: true,
  status: 'active',
  created_at: '',
  updated_at: '',
} as Profile;

const normalizeRole = (role: string | null | undefined): Role => {
  if (role === 'admin') return 'admin' as Role;
  if (role === 'manager') return 'manager' as Role;
  if (role === 'guest') return 'guest' as Role;
  if (role === 'staff') return 'staff' as Role;
  return 'viewer' as Role;
};

const splitDisplayName = (displayName: string | null | undefined) => {
  const parts = (displayName ?? '').trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] ?? '',
    lastName: parts.slice(1).join(' '),
  };
};

export const InventoryStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const supabase = getSupabaseClient();

  const [organization, setOrganization] = useState<Organization>(EMPTY_ORGANIZATION);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [currentUser, setCurrentUser] = useState<Profile>(EMPTY_USER);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [transfers, setTransfers] = useState<InventoryTransfer[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSupabaseActive, setIsSupabaseActive] = useState(Boolean(isSupabaseConfigured));
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [authRevision, setAuthRevision] = useState(0);
  const loadSequence = useRef(0);

  const clearAccountState = useCallback(() => {
    ++loadSequence.current;
    setPermissions([]);
    setOrganization(EMPTY_ORGANIZATION);
    setUsers([]);
    setCurrentUser(EMPTY_USER);
    setProducts([]);
    setCategories([]);
    setLocations([]);
    setSuppliers([]);
    setMovements([]);
    setTransfers([]);
    setAuditLogs([]);
    setInventoryError(null);
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) throw new Error(supabaseConfigurationError);
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    clearAccountState();
    setIsLoaded(true);
  }, [supabase, clearAccountState]);

  const hasPermission = (permission: string) => Boolean(currentUser.id) && currentUser.status === 'active' && permissions.includes(permission);

  /*
   * IMPORTANT:
   * This store no longer reads INITIAL_* demo data and no longer uses StockFlow
   * localStorage as the source of truth.
   *
   * The read-side now comes from the new Supabase catering schema.
   *
   * Existing write actions are temporarily kept as in-memory operations so the
   * current UI continues to compile while the write-side is migrated to the new
   * RPC/event-ledger model. A page refresh will restore the authoritative state
   * from Supabase.
   */

  const loadSupabaseData = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setIsLoaded(false);
    setInventoryError(null);

    // Remove any stale StockFlow browser data left by the old application.
    try {
      Object.keys(localStorage)
        .filter((key) => key.startsWith('stockflow_v1_'))
        .forEach((key) => localStorage.removeItem(key));
    } catch {
      // localStorage may be unavailable in some environments; safe to ignore.
    }

    if (!supabase || !isSupabaseConfigured) {
      console.error('Supabase is not configured. Check the Vercel environment variables.');
      setInventoryError(supabaseConfigurationError);
      setPermissions([]);
      setSuppliers([]);
      setMovements([]);
      setTransfers([]);
      setAuditLogs([]);
      setIsSupabaseActive(false);
      setProducts([]);
      setCategories([]);
      setLocations([]);
      setUsers([]);
      setCurrentUser(EMPTY_USER);
      setIsLoaded(true);
      return;
    }

    try {
      setIsSupabaseActive(true);

      // The shared client attaches this session's access token to all reads.
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sequence !== loadSequence.current) return;
      if (sessionError) throw sessionError;
      if (!session) throw new Error('Sign in with Supabase to load inventory. No authenticated session is available.');
      const currentAccessResult = await supabase.from('current_user_access').select('*').maybeSingle();
      if (sequence !== loadSequence.current) return;
      if (currentAccessResult.error) throw currentAccessResult.error;
      if (!currentAccessResult.data || currentAccessResult.data.user_id !== session.user.id || currentAccessResult.data.is_active !== true) {
        throw new Error('Your application account is disabled or unavailable. Contact an administrator.');
      }

      const [
        categoriesResult,
        locationsResult,
        inventoryResult,
        eventsResult,
        usersResult,
      ] = await Promise.all([
        supabase.from('categories').select('*'),
        supabase.from('location_paths').select('*'),
        supabase.schema('public').from('inventory_current').select('*'),
        supabase.from('inventory_events').select('*'),
        supabase.from('app_users').select('*').eq('user_id', session.user.id),
      ]);

      if (sequence !== loadSequence.current) return;

      if (categoriesResult.error) {
        console.error('Failed to load categories:', categoriesResult.error);
      }

      if (locationsResult.error) {
        console.error('Failed to load locations:', locationsResult.error);
      }

      if (inventoryResult.error) {
        console.error('Failed to load inventory:', inventoryResult.error);
        setInventoryError(`Unable to load inventory (${inventoryResult.error.code}): ${inventoryResult.error.message}`);
      }

      if (usersResult.error) {
        console.error('Failed to load users:', usersResult.error);
      }

      if (eventsResult.error) {
        console.error('Failed to load inventory movements:', eventsResult.error);
        setInventoryError(`Unable to load inventory movements (${eventsResult.error.code}): ${eventsResult.error.message}`);
      }

      const mappedCategories: Category[] = (categoriesResult.data ?? [])
        .filter((row: any) => row.is_active !== false)
        .map((row: any) => ({
          id: String(row.category_id ?? row.id ?? ''),
          organization_id: '',
          name: String(row.category_name ?? row.name ?? ''),
          description: row.description ?? '',
          created_at: row.created_at ?? '',
          updated_at: row.updated_at ?? row.created_at ?? '',
        })) as Category[];

      const mappedLocations: Location[] = (locationsResult.data ?? [])
        .filter((row: any) => row.is_active !== false)
        .map((row: any) => ({
          id: String(row.location_id ?? row.id ?? ''),
          organization_id: '',
          name: String(row.location_name ?? row.name ?? row.full_path ?? ''),
          code: String(row.location_code ?? row.code ?? ''),
          address: '',
          description: String(row.full_path ?? row.description ?? ''),
          created_at: row.created_at ?? '',
          updated_at: row.updated_at ?? row.created_at ?? '',
        })) as Location[];

      const mappedProducts: Product[] = (inventoryResult.data ?? []).map((row: any) => {
        const productId = String(row.product_id ?? row.id ?? '');
        const itemNumber = row.item_no ?? row.item_number ?? '';
        const code =
          row.product_code ??
          row.item_code ??
          row.sku ??
          (itemNumber ? `PG-${String(itemNumber).padStart(6, '0')}` : productId.slice(0, 8));

        return {
          id: productId,
          organization_id: '',
          sku: String(code ?? ''),
          barcode: row.barcode ?? '',
          name: String(row.product_name ?? row.name ?? 'Unnamed Product'),
          description: row.description ?? '',
          category_id: row.category_id ?? undefined,
          supplier_id: '',
          location_id: row.location_id ?? undefined,
          uom_id: row.uom_id == null ? undefined : Number(row.uom_id),
          location: {
            id: String(row.location_id),
            organization_id: '',
            name: String(row.location_name ?? ''),
            code: String(row.location_code ?? ''),
            description: String(row.location_path ?? ''),
            created_at: '',
            updated_at: '',
          },
          unit: String(
            row.uom_code ??
              row.uom_name ??
              row.unit_code ??
              row.unit_name ??
              row.unit ??
              'unit'
          ),
          cost: Number(row.cost ?? 0),
          selling_price: Number(row.selling_price ?? 0),
          quantity: Number(row.quantity_on_hand ?? row.quantity ?? 0),
          reorder_level: Number(row.reorder_level ?? row.low_stock_threshold ?? 0),
          reorder_quantity: Number(row.reorder_quantity ?? 0),
          status:
            row.product_active === false || row.is_active === false
              ? 'archived'
              : 'active',
          image_url: row.image_url ?? '',
          notes: row.notes ?? '',
          created_by: row.created_by ?? undefined,
          updated_by: row.updated_by ?? undefined,
          created_at: row.created_at ?? '',
          updated_at:
            row.updated_at ??
            row.last_counted_at ??
            row.recorded_at ??
            row.created_at ??
            '',
        } as Product;
      });

      const mappedUsers: Profile[] = (usersResult.data ?? []).map((row: any) => {
        const name = splitDisplayName(row.display_name ?? row.full_name);
        return {
          id: String(row.user_id ?? row.id ?? ''),
          organization_id: '',
          email: String(row.email ?? ''),
          first_name: String(row.first_name ?? name.firstName),
          last_name: String(row.last_name ?? name.lastName),
          role: normalizeRole(row.role_code ?? row.role),
          is_active: row.is_active !== false,
          status: row.is_active === false ? 'suspended' : 'active',
          created_at: row.created_at ?? '',
          updated_at: row.updated_at ?? row.created_at ?? '',
        } as Profile;
      });

      const row = currentAccessResult.data;
      const name = splitDisplayName(row.display_name);
      const mappedCurrentUser: Profile = {
        ...EMPTY_USER,
        id: row.user_id,
        email: row.email ?? session.user.email ?? '',
        first_name: name.firstName,
        last_name: name.lastName,
        role: normalizeRole(row.role_code),
        status: 'active',
      };
      setPermissions(Array.isArray(row.permissions) ? row.permissions : []);

      setCategories(mappedCategories);
      setLocations(mappedLocations);
      setProducts(mappedProducts);
      setUsers(mappedUsers);
      setCurrentUser(mappedCurrentUser);
      const mappedMovements: InventoryMovement[] = ([...(eventsResult.data ?? [])] as any[])
        .sort((a, b) => String(b.recorded_at ?? '').localeCompare(String(a.recorded_at ?? '')))
        .map((row: any) => {
        const eventType = String(row.event_type ?? '').toUpperCase();
        let movementType: MovementType;
        switch (eventType) {
          case 'RECEIVE':
            movementType = 'stock_in';
            break;
          case 'ISSUE':
            movementType = 'stock_out';
            break;
          case 'COUNT':
            movementType = 'adjustment';
            break;
          case 'TRANSFER_IN':
          case 'TRANSFER_OUT':
            movementType = 'transfer';
            break;
          default:
            movementType = 'adjustment';
        }
        const quantityDelta = Number(row.quantity_delta ?? 0);
        return {
          id: String(row.event_id),
          organization_id: '',
          product_id: String(row.product_id),
          location_id: String(row.location_id),
          movement_type: movementType,
          quantity: eventType === 'COUNT' ? Math.abs(quantityDelta) : Math.abs(quantityDelta),
          quantity_before: Number(row.quantity_before ?? 0),
          quantity_after: Number(row.quantity_after ?? 0),
          reason: String(row.notes ?? row.reference ?? eventType.toLowerCase().replace('_', ' ')),
          reference: row.reference ?? undefined,
          performed_by: row.recorded_by ?? undefined,
          created_at: String(row.recorded_at ?? row.inventory_date ?? ''),
        } as InventoryMovement;
      });
      setMovements(mappedMovements);
      const groupedTransfers = new Map<string, InventoryTransfer>();
      for (const row of [...(eventsResult.data ?? [])] as any[]) {
        if (!row.transfer_group_id) continue;
        const groupId = String(row.transfer_group_id);
        const transfer = groupedTransfers.get(groupId) ?? {
          id: groupId,
          organization_id: '',
          product_id: String(row.product_id),
          source_location_id: '',
          destination_location_id: '',
          quantity: 0,
          status: 'completed' as const,
          initiated_by: row.recorded_by ?? undefined,
          created_at: String(row.recorded_at ?? row.inventory_date ?? ''),
        };
        if (String(row.event_type).toUpperCase() === 'TRANSFER_OUT') {
          transfer.source_location_id = String(row.location_id);
          transfer.quantity = Math.abs(Number(row.quantity_delta ?? 0));
        } else if (String(row.event_type).toUpperCase() === 'TRANSFER_IN') {
          transfer.destination_location_id = String(row.location_id);
        }
        groupedTransfers.set(groupId, transfer);
      }
      setTransfers([...groupedTransfers.values()]);

      // The normalized catering schema does not use the old StockFlow suppliers,
      // transfers, or movement tables directly.
      setSuppliers([]);
      setAuditLogs([]);
    } catch (error) {
      if (sequence !== loadSequence.current) return;
      console.error('Failed to load Supabase catering data:', error);
      setPermissions([]);
      setOrganization(EMPTY_ORGANIZATION);
      setSuppliers([]);
      setMovements([]);
      setTransfers([]);
      setAuditLogs([]);
      setInventoryError(error instanceof Error ? error.message : 'Unable to load inventory. Check your connection and try again.');
      setIsSupabaseActive(false);
      setProducts([]);
      setCategories([]);
      setLocations([]);
      setUsers([]);
      setCurrentUser(EMPTY_USER);
    } finally {
      if (sequence === loadSequence.current) setIsLoaded(true);
    }
  }, [supabase]);

  useEffect(() => {
    void loadSupabaseData();
    return () => { ++loadSequence.current; };
  }, [loadSupabaseData, authRevision]);

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      // Defer reads to the effect: never await Supabase calls in this callback.
      clearAccountState();
      setIsLoaded(false);
      setAuthRevision((revision) => revision + 1);
    });
    return () => subscription.unsubscribe();
  }, [supabase, clearAccountState]);

  // Temporary in-memory audit helper while the UI write-side is migrated.
  const logAudit = useCallback(
    (
      action: string,
      entityType: string,
      entityId?: string,
      previousValues?: any,
      newValues?: any
    ) => {
      const newLog: AuditLog = {
        id: 'aud-' + Math.random().toString(36).substring(2, 9),
        organization_id: organization.id,
        user_id: currentUser.id,
        user_name: `${currentUser.first_name} ${currentUser.last_name}`.trim(),
        user_role: currentUser.role,
        action,
        entity_type: entityType,
        entity_id: entityId,
        previous_values: previousValues || {},
        new_values: newValues || {},
        ip_address: '',
        created_at: new Date().toISOString(),
      } as AuditLog;

      setAuditLogs((prev) => [newLog, ...prev]);
    },
    [organization.id, currentUser]
  );

  const enrichProduct = useCallback(
    (p: Product): Product => {
      return {
        ...p,
        category: categories.find((c) => c.id === p.category_id),
        supplier: suppliers.find((s) => s.id === p.supplier_id),
        location: locations.find((l) => l.id === p.location_id) ?? p.location,
      };
    },
    [categories, suppliers, locations]
  );

  const enrichedProducts = products.map(enrichProduct);

  /*
   * --------------------------------------------------------------------------
   * TEMPORARY WRITE-SIDE COMPATIBILITY
   * --------------------------------------------------------------------------
   * These functions preserve the existing page contracts while the write-side
   * is migrated to the new Supabase schema. They modify React state only.
   *
   * The database remains authoritative. Refreshing the page reloads Supabase.
   * --------------------------------------------------------------------------
   */

  const addProduct = useCallback(
    (productData: Omit<Product, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => {
      if ((currentUser.role === 'viewer' || currentUser.role === 'guest')) {
        return {
          success: false,
          error: 'Viewer role does not have permission to add products.',
        };
      }

      const existingSku = products.find(
        (p) => p.sku.toLowerCase() === productData.sku.trim().toLowerCase()
      );

      if (existingSku) {
        return {
          success: false,
          error: `SKU "${productData.sku}" is already in use by another product.`,
        };
      }

      const now = new Date().toISOString();

      const newProduct: Product = {
        ...productData,
        id: crypto.randomUUID(),
        organization_id: organization.id,
        sku: productData.sku.trim().toUpperCase(),
        created_by: currentUser.id,
        updated_by: currentUser.id,
        created_at: now,
        updated_at: now,
      } as Product;

      setProducts((prev) => [newProduct, ...prev]);

      if (newProduct.quantity > 0) {
        const initialMovement: InventoryMovement = {
          id: crypto.randomUUID(),
          organization_id: organization.id,
          product_id: newProduct.id,
          location_id: newProduct.location_id,
          movement_type: 'stock_in',
          quantity: newProduct.quantity,
          quantity_before: 0,
          quantity_after: newProduct.quantity,
          reason: 'Initial stock on product creation',
          reference: 'INIT-' + newProduct.sku,
          performed_by: currentUser.id,
          performer_name: `${currentUser.first_name} ${currentUser.last_name}`.trim(),
          created_at: now,
        } as InventoryMovement;

        setMovements((prev) => [initialMovement, ...prev]);
      }

      logAudit(
        'PRODUCT_CREATED_LOCAL_ONLY',
        'product',
        newProduct.id,
        {},
        {
          sku: newProduct.sku,
          name: newProduct.name,
          quantity: newProduct.quantity,
        }
      );

      return {
        success: true,
        product: enrichProduct(newProduct),
      };
    },
    [currentUser, products, organization.id, logAudit, enrichProduct]
  );

  const updateProduct = useCallback(
    (id: string, updates: Partial<Product>) => {
      if ((currentUser.role === 'viewer' || currentUser.role === 'guest')) {
        return {
          success: false,
          error: 'Viewer role does not have permission to edit products.',
        };
      }

      const target = products.find((p) => p.id === id);

      if (!target) {
        return {
          success: false,
          error: 'Product not found.',
        };
      }

      if (updates.sku && updates.sku.toLowerCase() !== target.sku.toLowerCase()) {
        const existing = products.find(
          (p) =>
            p.id !== id &&
            p.sku.toLowerCase() === updates.sku!.trim().toLowerCase()
        );

        if (existing) {
          return {
            success: false,
            error: `SKU "${updates.sku}" is already assigned to another product.`,
          };
        }
      }

      const now = new Date().toISOString();

      const updatedProduct: Product = {
        ...target,
        ...updates,
        sku: updates.sku ? updates.sku.trim().toUpperCase() : target.sku,
        updated_by: currentUser.id,
        updated_at: now,
      };

      setProducts((prev) =>
        prev.map((p) => (p.id === id ? updatedProduct : p))
      );

      logAudit('PRODUCT_UPDATED_LOCAL_ONLY', 'product', id, target, updates);

      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  const archiveProduct = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        return {
          success: false,
          error: 'Only Administrators and Managers can archive products.',
        };
      }

      const target = products.find((p) => p.id === id);

      if (!target) {
        return {
          success: false,
          error: 'Product not found.',
        };
      }

      const now = new Date().toISOString();

      setProducts((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                status: 'archived',
                updated_at: now,
              }
            : p
        )
      );

      logAudit(
        'PRODUCT_ARCHIVED_LOCAL_ONLY',
        'product',
        id,
        { status: target.status },
        { status: 'archived' }
      );

      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  const deleteProduct = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin') {
        return {
          success: false,
          error: 'Only Administrators can permanently delete products.',
        };
      }

      const target = products.find((p) => p.id === id);

      if (!target) {
        return {
          success: false,
          error: 'Product not found.',
        };
      }

      setProducts((prev) => prev.filter((p) => p.id !== id));

      logAudit(
        'PRODUCT_DELETED_LOCAL_ONLY',
        'product',
        id,
        {
          sku: target.sku,
          name: target.name,
        },
        {}
      );

      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  const recordMovement = useCallback(
    async (data: {
      product_id: string;
      movement_type: MovementType;
      quantity: number;
      reason: string;
      reference?: string;
      location_id?: string;
    }) => {
      if ((currentUser.role === 'viewer' || currentUser.role === 'guest')) {
        return {
          success: false,
          error: 'Viewer role cannot record inventory movements.',
        };
      }

      const product = products.find((p) => p.id === data.product_id);

      if (!product) {
        return {
          success: false,
          error: 'Product not found.',
        };
      }

      const qty = Math.max(0, Number(data.quantity));
      if (!Number.isFinite(qty)) {
        return { success: false, error: 'Quantity must be a valid number.' };
      }
      const currentQty = Number(product.quantity ?? 0);
      if (!supabase) return { success: false, error: 'Supabase is not available.' };
      const locationId = data.location_id || product.location_id;
      const uomId = product.uom_id;
      if (!locationId || uomId == null) {
        return { success: false, error: 'This inventory position has no location or unit of measure.' };
      }
      if (qty === 0 && data.movement_type !== 'adjustment') {
        return { success: false, error: 'Quantity must be greater than zero.' };
      }

      let error: { code?: string; message: string } | null = null;
      if (data.movement_type === 'adjustment') {
        const result = await supabase.rpc('record_inventory_count', {
          p_product_id: product.id,
          p_location_id: locationId,
          p_uom_id: uomId,
          p_counted_quantity: qty,
          p_notes: data.reason.trim() || null,
        });
        error = result.error;
      } else {
        const eventType = ['stock_in', 'return'].includes(data.movement_type)
          ? 'RECEIVE'
          : 'ISSUE';
        const quantityDelta = eventType === 'RECEIVE' ? qty : -qty;
        if (eventType === 'ISSUE' && currentQty - qty < 0) {
          return {
            success: false,
            error: `Insufficient stock. Current quantity is ${currentQty} ${product.unit}.`,
          };
        }
        const result = await supabase.from('inventory_events').insert({
          product_id: product.id,
          location_id: locationId,
          uom_id: uomId,
          event_type: eventType,
          quantity_delta: quantityDelta,
          notes: data.reason.trim() || null,
          reference: data.reference?.trim() || null,
        }).select('event_id').single();
        error = result.error;
      }

      if (error) {
        return {
          success: false,
          error: `${error.code ? `${error.code}: ` : ''}${error.message}`,
        };
      }
      await loadSupabaseData();
      return { success: true };
    },
    [currentUser, products, supabase, loadSupabaseData]
  );

  const initiateTransfer = useCallback(
    async (data: {
      product_id: string;
      source_location_id: string;
      destination_location_id: string;
      quantity: number;
    }) => {
      if ((currentUser.role === 'viewer' || currentUser.role === 'guest')) {
        return {
          success: false,
          error: 'Viewer role cannot initiate transfers.',
        };
      }

      if (data.source_location_id === data.destination_location_id) {
        return {
          success: false,
          error: 'Source and destination locations must be different.',
        };
      }

      const product = products.find((p) => p.id === data.product_id);

      if (!product) {
        return {
          success: false,
          error: 'Product not found.',
        };
      }

      if (Number(product.quantity ?? 0) < data.quantity) {
        return {
          success: false,
          error: `Available stock (${product.quantity}) is less than transfer quantity (${data.quantity}).`,
        };
      }

      const uomId = product.uom_id;
      if (!supabase || uomId == null) {
        return { success: false, error: 'Supabase inventory position is unavailable.' };
      }
      const result = await supabase.rpc('transfer_inventory', {
        p_product_id: data.product_id,
        p_uom_id: uomId,
        p_from_location_id: data.source_location_id,
        p_to_location_id: data.destination_location_id,
        p_quantity: data.quantity,
        p_notes: null,
      });
      if (result.error) {
        return {
          success: false,
          error: `${result.error.code ? `${result.error.code}: ` : ''}${result.error.message}`,
        };
      }
      await loadSupabaseData();
      return { success: true };
    },
    [currentUser, products, supabase, loadSupabaseData]
  );

  const completeTransfer = useCallback(
    (id: string) => {
      if ((currentUser.role === 'viewer' || currentUser.role === 'guest')) {
        return {
          success: false,
          error: 'Permission denied.',
        };
      }

      const transfer = transfers.find((t) => t.id === id);

      if (!transfer || transfer.status === 'completed') {
        return {
          success: false,
          error: 'Transfer not eligible for completion.',
        };
      }

      const product = products.find((p) => p.id === transfer.product_id);
      const now = new Date().toISOString();

      if (product) {
        setProducts((prev) =>
          prev.map((p) =>
            p.id === product.id
              ? {
                  ...p,
                  location_id: transfer.destination_location_id,
                  updated_at: now,
                }
              : p
          )
        );
      }

      setTransfers((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                status: 'completed',
                completed_by: currentUser.id,
                completed_at: now,
              }
            : t
        )
      );

      const movement: InventoryMovement = {
        id: crypto.randomUUID(),
        organization_id: organization.id,
        product_id: transfer.product_id,
        location_id: transfer.destination_location_id,
        movement_type: 'transfer',
        quantity: transfer.quantity,
        quantity_before: product?.quantity || transfer.quantity,
        quantity_after: product?.quantity || transfer.quantity,
        reason: `Location transfer completed from ${
          locations.find((l) => l.id === transfer.source_location_id)?.code ?? ''
        } to ${
          locations.find((l) => l.id === transfer.destination_location_id)?.code ?? ''
        }`,
        reference: `TRF-${transfer.id}`,
        performed_by: currentUser.id,
        performer_name: `${currentUser.first_name} ${currentUser.last_name}`.trim(),
        created_at: now,
      } as InventoryMovement;

      setMovements((prev) => [movement, ...prev]);

      logAudit(
        'TRANSFER_COMPLETED_LOCAL_ONLY',
        'transfer',
        id,
        { status: transfer.status },
        { status: 'completed' }
      );

      return { success: true };
    },
    [currentUser, transfers, products, organization.id, locations, logAudit]
  );

  const cancelTransfer = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        return {
          success: false,
          error: 'Only Managers and Admins can cancel transfers.',
        };
      }

      setTransfers((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                status: 'cancelled',
              }
            : t
        )
      );

      logAudit(
        'TRANSFER_CANCELLED_LOCAL_ONLY',
        'transfer',
        id,
        {},
        { status: 'cancelled' }
      );

      return { success: true };
    },
    [currentUser, logAudit]
  );

  const addCategory = useCallback(
    (cat: { name: string; description?: string }) => {
      if ((currentUser.role === 'viewer' || currentUser.role === 'guest') || currentUser.role === 'staff') {
        return {
          success: false,
          error: 'Only Admins and Managers can add categories.',
        };
      }

      const existing = categories.find(
        (c) => c.name.toLowerCase() === cat.name.trim().toLowerCase()
      );

      if (existing) {
        return {
          success: false,
          error: 'Category with this name already exists.',
        };
      }

      const now = new Date().toISOString();

      const newCategory: Category = {
        id: crypto.randomUUID(),
        organization_id: organization.id,
        name: cat.name.trim(),
        description: cat.description?.trim(),
        created_at: now,
        updated_at: now,
      } as Category;

      setCategories((prev) => [...prev, newCategory]);

      logAudit(
        'CATEGORY_CREATED_LOCAL_ONLY',
        'category',
        newCategory.id,
        {},
        newCategory
      );

      return { success: true };
    },
    [currentUser, categories, organization.id, logAudit]
  );

  const updateCategory = useCallback(
    (id: string, cat: { name: string; description?: string }) => {
      if ((currentUser.role === 'viewer' || currentUser.role === 'guest') || currentUser.role === 'staff') {
        return {
          success: false,
          error: 'Permission denied.',
        };
      }

      const now = new Date().toISOString();

      setCategories((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                ...cat,
                updated_at: now,
              }
            : c
        )
      );

      logAudit('CATEGORY_UPDATED_LOCAL_ONLY', 'category', id, {}, cat);

      return { success: true };
    },
    [currentUser, logAudit]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        return {
          success: false,
          error: 'Permission denied.',
        };
      }

      const count = products.filter((p) => p.category_id === id).length;

      if (count > 0) {
        return {
          success: false,
          error: `Cannot delete category: ${count} product(s) are currently assigned to it.`,
        };
      }

      setCategories((prev) => prev.filter((c) => c.id !== id));

      logAudit('CATEGORY_DELETED_LOCAL_ONLY', 'category', id, {}, {});

      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  // Suppliers are not part of the new normalized catering schema.
  // These compatibility functions only preserve existing page contracts.
  const addSupplier = useCallback(
    (sup: Omit<Supplier, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => {
      if ((currentUser.role === 'viewer' || currentUser.role === 'guest') || currentUser.role === 'staff') {
        return {
          success: false,
          error: 'Only Admins and Managers can add suppliers.',
        };
      }

      const existing = suppliers.find(
        (s) => s.name.toLowerCase() === sup.name.trim().toLowerCase()
      );

      if (existing) {
        return {
          success: false,
          error: 'Supplier with this name already exists.',
        };
      }

      const now = new Date().toISOString();

      const newSupplier: Supplier = {
        ...sup,
        id: crypto.randomUUID(),
        organization_id: organization.id,
        created_at: now,
        updated_at: now,
      } as Supplier;

      setSuppliers((prev) => [...prev, newSupplier]);

      return { success: true };
    },
    [currentUser, suppliers, organization.id]
  );

  const updateSupplier = useCallback(
    (id: string, updates: Partial<Supplier>) => {
      if ((currentUser.role === 'viewer' || currentUser.role === 'guest') || currentUser.role === 'staff') {
        return {
          success: false,
          error: 'Permission denied.',
        };
      }

      const now = new Date().toISOString();

      setSuppliers((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                ...updates,
                updated_at: now,
              }
            : s
        )
      );

      return { success: true };
    },
    [currentUser]
  );

  const deleteSupplier = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        return {
          success: false,
          error: 'Permission denied.',
        };
      }

      const count = products.filter((p) => p.supplier_id === id).length;

      if (count > 0) {
        return {
          success: false,
          error: `Cannot delete supplier: ${count} product(s) are associated with it.`,
        };
      }

      setSuppliers((prev) => prev.filter((s) => s.id !== id));

      return { success: true };
    },
    [currentUser, products]
  );

  const addLocation = useCallback(
    (loc: Omit<Location, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => {
      if (currentUser.role !== 'admin') {
        return {
          success: false,
          error: 'Only Administrators can configure locations.',
        };
      }

      const existing = locations.find(
        (l) => l.code.toLowerCase() === loc.code.trim().toLowerCase()
      );

      if (existing) {
        return {
          success: false,
          error: 'Location code already exists.',
        };
      }

      const now = new Date().toISOString();

      const newLocation: Location = {
        ...loc,
        id: crypto.randomUUID(),
        organization_id: organization.id,
        created_at: now,
        updated_at: now,
      } as Location;

      setLocations((prev) => [...prev, newLocation]);

      logAudit(
        'LOCATION_CREATED_LOCAL_ONLY',
        'location',
        newLocation.id,
        {},
        newLocation
      );

      return { success: true };
    },
    [currentUser, locations, organization.id, logAudit]
  );

  const updateLocation = useCallback(
    (id: string, updates: Partial<Location>) => {
      if (currentUser.role !== 'admin') {
        return {
          success: false,
          error: 'Only Administrators can edit locations.',
        };
      }

      const now = new Date().toISOString();

      setLocations((prev) =>
        prev.map((l) =>
          l.id === id
            ? {
                ...l,
                ...updates,
                updated_at: now,
              }
            : l
        )
      );

      logAudit('LOCATION_UPDATED_LOCAL_ONLY', 'location', id, {}, updates);

      return { success: true };
    },
    [currentUser, logAudit]
  );

  const deleteLocation = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin') {
        return {
          success: false,
          error: 'Only Administrators can delete locations.',
        };
      }

      const count = products.filter((p) => p.location_id === id).length;

      if (count > 0) {
        return {
          success: false,
          error: `Cannot delete location: ${count} product(s) are stored here.`,
        };
      }

      setLocations((prev) => prev.filter((l) => l.id !== id));

      logAudit('LOCATION_DELETED_LOCAL_ONLY', 'location', id, {}, {});

      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  const updateOrganization = useCallback(
    (data: Partial<Organization>) => {
      if (currentUser.role !== 'admin') return;

      setOrganization((prev) => ({
        ...prev,
        ...data,
        updated_at: new Date().toISOString(),
      }));

      logAudit(
        'ORGANIZATION_UPDATED_LOCAL_ONLY',
        'organization',
        organization.id,
        {},
        data
      );
    },
    [currentUser, organization.id, logAudit]
  );

  const exportToCSV = useCallback(
    (filteredList?: Product[]) => {
      const itemsToExport = filteredList || enrichedProducts;

      const headers = [
        'SKU',
        'Barcode',
        'Product Name',
        'Category',
        'Location',
        'Quantity',
        'Unit',
        'Status',
        'Last Updated',
      ];

      const rows = itemsToExport.map((p) => {
        const categoryName =
          categories.find((c) => c.id === p.category_id)?.name || '';

        const locationName =
          locations.find((l) => l.id === p.location_id)?.code || '';

        return [
          `"${p.sku}"`,
          `"${p.barcode || ''}"`,
          `"${p.name.replace(/"/g, '""')}"`,
          `"${categoryName.replace(/"/g, '""')}"`,
          `"${locationName.replace(/"/g, '""')}"`,
          p.quantity,
          `"${p.unit}"`,
          `"${p.status}"`,
          `"${p.updated_at || ''}"`,
        ].join(',');
      });

      const csvContent = [headers.join(','), ...rows].join('\n');
      const blob = new Blob([csvContent], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.setAttribute('href', url);
      link.setAttribute(
        'download',
        `Catering_Inventory_${new Date().toISOString().split('T')[0]}.csv`
      );

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    },
    [enrichedProducts, categories, locations]
  );

  /*
   * Keep the current function signature so existing pages compile, but do not
   * silently import inventory into browser-only state. Real imports must go
   * through the Supabase product + inventory event workflow.
   */
  const importFromCSV = useCallback(
    (_csvContent: string) => {
      return {
        success: false,
        importedCount: 0,
        errors: [
          'CSV import is disabled until it is connected to the Supabase product and inventory event workflow.',
        ],
      };
    },
    []
  );

  /*
   * Demo resets are intentionally disabled. This prevents INITIAL_PRODUCTS,
   * INITIAL_USERS, and other StockFlow demo records from ever returning.
   */
  const resetToDemoData = useCallback(() => {
    console.warn('Demo reset is disabled in the production catering application.');
  }, []);

  return (
    <InventoryStoreContext.Provider
      value={{
        organization,
        users,
        currentUser,
        categories,
        suppliers,
        locations,
        products: enrichedProducts,
        movements,
        transfers,
        auditLogs,
        isLoaded,
        isSupabaseActive,
        inventoryError,
        reloadInventory: loadSupabaseData,
        permissions,
        hasPermission,
        signOut,
        addProduct,
        updateProduct,
        archiveProduct,
        deleteProduct,
        recordMovement,
        initiateTransfer,
        completeTransfer,
        cancelTransfer,
        addCategory,
        updateCategory,
        deleteCategory,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        addLocation,
        updateLocation,
        deleteLocation,
        updateOrganization,
        exportToCSV,
        importFromCSV,
        resetToDemoData,
        resetToSeedData: resetToDemoData,
      }}
    >
      {children}
    </InventoryStoreContext.Provider>
  );
};

export const useInventoryStore = () => {
  const context = useContext(InventoryStoreContext);

  if (!context) {
    throw new Error(
      'useInventoryStore must be used within an InventoryStoreProvider'
    );
  }

  return context;
};
