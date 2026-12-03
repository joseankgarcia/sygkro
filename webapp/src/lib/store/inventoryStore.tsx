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
  InventoryReasonCode,
} from '@/types/inventory';
import { inventoryWriter, resolveProduct, databaseMessage, type ProductWriteData, type SaveResult, type ProductAuditInput, type InventoryMovementInput } from '@/lib/supabase/inventoryPersistence';
import { getSupabaseClient, isSupabaseConfigured, supabaseConfigurationError } from '@/lib/supabase/client';
import { parseCSVRecords } from '@/lib/validation/csv';
import { productSchema } from '@/lib/validation/schemas';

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
  addProduct: (product: ProductWriteData, audit?: ProductAuditInput) => Promise<SaveResult>;
  updateProduct: (id: string, product: ProductWriteData, audit?: ProductAuditInput) => Promise<SaveResult>;
  archiveProduct: (id: string) => Promise<SaveResult>;
  deleteProduct: (id: string) => Promise<SaveResult>;

  recordMovement: (data: InventoryMovementInput) => Promise<SaveResult>;

  initiateTransfer: (data: {
    product_id: string;
    uom_id: number;
    source_location_id: string;
    destination_location_id: string;
    quantity: number;
    reason: string;
    request_id?: string;
  }) => Promise<SaveResult>;

  completeTransfer: (id: string) => Promise<SaveResult>;
  cancelTransfer: (id: string) => Promise<SaveResult>;

  addCategory: (cat: { name: string; description?: string }) => Promise<SaveResult>;
  updateCategory: (
    id: string,
    cat: { name: string; description?: string }
  ) => Promise<SaveResult>;
  deleteCategory: (id: string) => Promise<SaveResult>;

  addSupplier: (
    sup: Omit<Supplier, 'id' | 'created_at' | 'updated_at' | 'organization_id'>
  ) => { success: boolean; error?: string };
  updateSupplier: (id: string, sup: Partial<Supplier>) => { success: boolean; error?: string };
  deleteSupplier: (id: string) => { success: boolean; error?: string };

  addLocation: (
    loc: Omit<Location, 'id' | 'created_at' | 'updated_at' | 'organization_id'>
  ) => Promise<SaveResult>;
  updateLocation: (id: string, loc: Partial<Location>) => Promise<SaveResult>;
  deleteLocation: (id: string) => Promise<SaveResult>;

  updateOrganization: (data: Partial<Organization>) => void;

  exportToCSV: (filteredProducts?: Product[]) => void;
  importFromCSV: (csvContent: string, audit: ProductAuditInput) => Promise<{
    success: boolean;
    importedCount: number;
    updatedCount: number;
    errors: string[];
  }>;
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
  if (role === 'server') return 'server' as Role;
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
  const saving = useRef(false);
  const refreshRequired = useRef(false);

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
   * Product, location, category and inventory writes use Supabase. Legacy
   * supplier/organization compatibility actions remain outside Phase 1.
   */

  const loadSupabaseData = useCallback(async (background = false): Promise<Product[] | undefined> => {
    const sequence = ++loadSequence.current;
    if (!background) setIsLoaded(false);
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
      if (background) throw new Error(supabaseConfigurationError);
      return;
    }

    try {
      setIsSupabaseActive(true);

      // The shared client attaches this session's access token to all reads.
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sequence !== loadSequence.current) { if (background) throw new Error('Account or inventory changed during refresh. Reload inventory.'); return; }
      if (sessionError) throw sessionError;
      if (!session) throw new Error('Sign in with Supabase to load inventory. No authenticated session is available.');
      const currentAccessResult = await supabase.from('current_user_access').select('*').maybeSingle();
      if (sequence !== loadSequence.current) { if (background) throw new Error('Account or inventory changed during refresh. Reload inventory.'); return; }
      if (currentAccessResult.error) throw currentAccessResult.error;
      if (!currentAccessResult.data || currentAccessResult.data.user_id !== session.user.id || currentAccessResult.data.is_active !== true) {
        throw new Error('Your application account is disabled or unavailable. Contact an administrator.');
      }

      const readAll = async (table: string, order: string) => {
        const rows: any[] = [];
        for (let start = 0; ;) {
          const result = await supabase.from(table).select('*').order(order).range(start, start + 499);
          if (result.error) return { data: null, error: result.error };
          const page = result.data ?? [];
          if (page.length === 0) return { data: rows, error: null };
          rows.push(...page);
          // Advance by the returned size, even if the project's API row cap is
          // lower than 500. A short page alone does not prove end-of-data.
          start += page.length;
        }
      };
      const [
        categoriesResult,
        locationsResult,
        inventoryResult,
        eventsResult,
        usersResult,
        catalogueResult,
        unitsResult,
        pathsResult,
      ] = await Promise.all([
        readAll('categories', 'category_id'),
        readAll('locations', 'location_id'),
        readAll('inventory_current', 'inventory_level_id'),
        (currentAccessResult.data.permissions ?? []).includes('inventory.history') ? readAll('inventory_events', 'event_id') : Promise.resolve({ data: [], error: null }),
        supabase.from('app_users').select('*').eq('user_id', session.user.id),
        readAll('products', 'product_id'),
        readAll('units_of_measure', 'uom_id'),
        readAll('location_paths', 'location_id'),
      ]);

      if (sequence !== loadSequence.current) { if (background) throw new Error('Account or inventory changed during refresh. Reload inventory.'); return; }

      for (const result of [categoriesResult, locationsResult, inventoryResult, eventsResult, usersResult, catalogueResult, unitsResult, pathsResult]) {
        if (result.error) throw result.error;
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
          address: row.address ?? '',
          description: String((pathsResult.data ?? []).find((p: any) => p.location_id === row.location_id)?.full_path ?? row.description ?? ''),
          created_at: row.created_at ?? '',
          updated_at: row.updated_at ?? row.created_at ?? '',
        })) as Location[];

      const catalogue = new Map<string, any>((catalogueResult.data ?? []).map((p: any) => [p.product_id, p]));
      const inventoryRows = [...(inventoryResult.data ?? [])];
      const positionedIds = new Set(inventoryRows.map((row: any) => row.product_id));
      for (const p of catalogueResult.data ?? []) {
        if (!positionedIds.has(p.product_id)) inventoryRows.push({ ...p, product_active: p.is_active, uom_id: p.default_uom_id });
      }
      const mappedProducts: Product[] = inventoryRows.map((inventoryRow: any) => {
        const row = { ...catalogue.get(inventoryRow.product_id), ...inventoryRow };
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
          sku: String(row.sku || code || ''),
          barcode: row.barcode ?? '',
          name: String(row.product_name ?? row.name ?? 'Unnamed Product'),
          description: row.description ?? '',
          category_id: row.category_id ?? undefined,
          supplier_id: row.supplier_id ?? '',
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
            (unitsResult.data ?? []).find((u: any) => Number(u.uom_id) === Number(row.uom_id))?.code ?? row.uom_code ??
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
          status: row.lifecycle_status ?? (
            row.product_active === false || row.is_active === false
              ? 'archived'
              : 'active'),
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
      const actorNames = new Map([...mappedUsers, mappedCurrentUser].map(user =>
        [user.id, [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || undefined]));
      const mappedMovements: InventoryMovement[] = ([...(eventsResult.data ?? [])] as any[])
        .sort((a, b) => String(b.recorded_at ?? '').localeCompare(String(a.recorded_at ?? '')))
        .map((row: any) => {
        const eventType = String(row.event_type ?? '').toUpperCase();
        const reasonCode = row.reason_code as InventoryReasonCode | undefined;
        let movementType: MovementType;
        switch (eventType) {
          case 'INITIAL':
            movementType = 'initial';
            break;
          case 'RECEIVE':
            movementType = reasonCode === 'return' ? 'return' : 'stock_in';
            break;
          case 'ISSUE':
            movementType = reasonCode === 'damage' ? 'damaged' : reasonCode === 'loss' ? 'lost' : 'stock_out';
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
          uom_id: Number(row.uom_id),
          quantity_delta: quantityDelta,
          location_id: String(row.location_id),
          movement_type: movementType,
          quantity: Math.abs(quantityDelta),
          counted_quantity: row.counted_quantity == null ? undefined : Number(row.counted_quantity),
          quantity_before: Number(row.quantity_before ?? 0),
          quantity_after: Number(row.quantity_after ?? 0),
          reason: String(row.notes ?? row.reference ?? eventType.toLowerCase().replace('_', ' ')),
          reason_code: row.reason_code ?? 'other',
          source: row.source ?? 'system',
          inventory_date: row.inventory_date ?? undefined,
          counted_by_name: row.counted_by_name ?? undefined,
          reverses_event_id: row.reverses_event_id ?? undefined,
          product_name: row.product_name_snapshot ?? row.product_name
            ?? mappedProducts.find(product => product.id === String(row.product_id))?.name,
          product_name_is_current: !row.product_name_snapshot && !row.product_name
            && Boolean(mappedProducts.find(product => product.id === String(row.product_id))?.name),
          product_sku: row.product_sku ?? catalogue.get(row.product_id)?.sku,
          initials: row.recorded_by_initials ?? row.initials ?? undefined,
          reference_type: row.reference_type ?? undefined,
          reference: row.reference ?? undefined,
          recorded_by_initials: row.recorded_by_initials ?? undefined,
          performed_by: row.recorded_by ?? undefined,
          performer_name: row.actor_name ?? actorNames.get(row.recorded_by)
            ?? (row.recorded_by === currentAccessResult.data.user_id
              ? String(currentAccessResult.data.display_name ?? currentAccessResult.data.email ?? row.recorded_by)
              : row.recorded_by ?? 'System'),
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
          uom_id: Number(row.uom_id),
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
      refreshRequired.current = false;
      return mappedProducts;
    } catch (error) {
      if (sequence !== loadSequence.current) { if (background) throw new Error('Account or inventory changed during refresh. Reload inventory.'); return; }
      console.error('Failed to load Supabase catering data:', error);
      if (background) {
        refreshRequired.current = true;
        setInventoryError(databaseMessage(error));
        throw error;
      }
      setPermissions([]);
      setOrganization(EMPTY_ORGANIZATION);
      setSuppliers([]);
      setMovements([]);
      setTransfers([]);
      setAuditLogs([]);
      setInventoryError(databaseMessage(error));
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

  const write = async (permission: string, action: (writer: ReturnType<typeof inventoryWriter>) => Promise<SaveResult>): Promise<SaveResult> => {
    if (!hasPermission(permission)) return { success: false, error: 'Permission denied.' };
    if (!supabase) return { success: false, error: supabaseConfigurationError };
    if (saving.current) return { success: false, error: 'Another save is in progress.' };
    if (refreshRequired.current || inventoryError) return { success: false, error: 'Reload inventory successfully before making changes.' };
    saving.current = true;
    try {
      let refreshed: Product[] | undefined;
      const result = await action(inventoryWriter(supabase, async () => { refreshed = await loadSupabaseData(true); }));
      if (result.warning) { refreshRequired.current = true; setInventoryError(result.warning); }
      if (result.position) result.product = refreshed?.find(p => p.id === result.position!.product_id &&
        (p.location_id || null) === result.position!.location_id && p.uom_id === result.position!.uom_id);
      return result;
    } catch (error) { return { success: false, error: databaseMessage(error) }; }
    finally { saving.current = false; }
  };
  const addProduct = (data: ProductWriteData, audit?: ProductAuditInput) => write('products.write', writer => writer.saveProduct(data, undefined, audit));
  const updateProduct = (key: string, data: ProductWriteData, audit?: ProductAuditInput) => write('products.write', writer => {
    const original = resolveProduct(products, key);
    if (!original) throw new Error('Select an exact inventory position before editing.');
    if (data.status && data.status !== original.status && !hasPermission('products.archive')) throw new Error('Permission denied: products.archive is required.');
    return writer.saveProduct({ ...original, ...data }, original, audit);
  });
  const archiveProduct = (id: string) => write('products.archive', writer => writer.archive(id));
  // Safe soft deletion, preserving catalogue and immutable inventory history.
  const deleteProduct = archiveProduct;
  const recordMovement = (data: InventoryMovementInput) => {
    const permission = data.movement_type === 'adjustment' ? 'inventory.count'
      : ['stock_in', 'return'].includes(data.movement_type) ? 'inventory.receive' : 'inventory.issue';
    return write(permission, writer => {
      if (!data.location_id || data.uom_id == null) throw new Error('An exact inventory location and UOM are required.');
      const position = products.find(p => p.id === data.product_id && p.location_id === data.location_id && p.uom_id === data.uom_id);
      if (!position || position.status !== 'active') throw new Error('Active inventory position not found.');
      return writer.movement(data);
    });
  };
  const initiateTransfer = (data: { product_id: string; uom_id: number; source_location_id: string; destination_location_id: string; quantity: number; reason: string; request_id?: string }) => write('inventory.transfer', writer => {
    const position = products.find(p => p.id === data.product_id && p.location_id === data.source_location_id && p.uom_id === data.uom_id);
    if (!position || position.status !== 'active') throw new Error('Active source inventory position not found.');
    return writer.transfer(data);
  });
  const completeTransfer = async (_id: string): Promise<SaveResult> => ({ success: false, error: 'Transfers commit immediately; pending completion is not supported by this database.' });
  const cancelTransfer = async (_id: string): Promise<SaveResult> => ({ success: false, error: 'Committed transfers cannot be cancelled. Record a reverse transfer.' });
  const addCategory = (data: { name: string; description?: string }) => write('products.write', writer => writer.addCategory(data));
  const updateCategory = (id: string, data: { name: string; description?: string }) => write('products.write', writer => writer.updateCategory(id, data));
  const deleteCategory = (id: string) => write('products.write', writer => {
    if (products.some(p => p.category_id === id)) throw new Error('Reassign products before deleting this category.');
    return writer.deactivateCategory(id);
  });

  // Suppliers are not part of the new normalized catering schema.
  // These compatibility functions only preserve existing page contracts.
  const addSupplier = useCallback(
    (sup: Omit<Supplier, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => {
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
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
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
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

  const addLocation = (data: Partial<Location>) => write('locations.manage', writer => writer.addLocation(data));
  const updateLocation = (id: string, data: Partial<Location>) => write('locations.manage', writer => writer.updateLocation(id, data));
  const deleteLocation = (id: string) => write('locations.manage', writer => writer.deactivateLocation(id));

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

  const importFromCSV = useCallback(async (csvContent: string, audit: ProductAuditInput) => {
    const errors: string[] = [];
    if (!audit.initials?.trim() || !audit.reason?.trim()) {
      return {
        success: false,
        importedCount: 0,
        updatedCount: 0,
        errors: ['Account initials and an import reason are required to record the inventory audit.'],
      };
    }
    const parsed = parseCSVRecords(csvContent);
    if (parsed.error) return { success: false, importedCount: 0, updatedCount: 0, errors: [parsed.error] };
    if (parsed.rows.length < 2) {
      return { success: false, importedCount: 0, updatedCount: 0, errors: ['CSV must include a header row and at least one product row.'] };
    }

    const headerRow = parsed.rows[0].map((header) => header.trim().toLowerCase());
    const duplicateHeaders = headerRow.filter((header, index) => header && headerRow.indexOf(header) !== index);
    if (duplicateHeaders.length > 0) {
      return { success: false, importedCount: 0, updatedCount: 0, errors: [`Duplicate CSV header(s): ${[...new Set(duplicateHeaders)].join(', ')}.`] };
    }

    const skuIndex = headerRow.indexOf('sku');
    const nameIndex = headerRow.indexOf('product name') >= 0 ? headerRow.indexOf('product name') : headerRow.indexOf('name');
    if (skuIndex < 0 || nameIndex < 0) {
      const missing = [
        ...(skuIndex < 0 ? ['"SKU"'] : []),
        ...(nameIndex < 0 ? ['"Product Name"'] : []),
      ];
      return { success: false, importedCount: 0, updatedCount: 0, errors: [`Missing required CSV header(s): ${missing.join(' and ')}.`] };
    }

    const column = (name: string) => headerRow.indexOf(name.toLowerCase());
    const readCell = (row: string[], index: number) => index < 0 ? '' : (row[index] ?? '').trim();
    const dataRows = parsed.rows.slice(1);
    const existingSkus = new Set(products.map((product) => product.sku.trim().toUpperCase()));
    const findLocation = (value: string) => value
      ? locations.find((item) => item.code.toLowerCase() === value.toLowerCase() || item.name.toLowerCase() === value.toLowerCase())
      : undefined;
    const rowPositionKey = (row: string[]) => {
      const sku = readCell(row, skuIndex).toUpperCase();
      if (!existingSkus.has(sku)) return JSON.stringify([sku]);
      const locationValue = readCell(row, column('location'));
      const location = findLocation(locationValue);
      const locationKey = location?.id ?? locationValue.toLowerCase();
      const unitValue = readCell(row, column('unit'));
      const matchingPositions = products.filter((product) =>
        product.sku.trim().toUpperCase() === sku &&
        product.location_id === location?.id &&
        (!unitValue || product.unit.toLowerCase() === unitValue.toLowerCase())
      );
      const unitKey = matchingPositions.length === 1
        ? `uom:${matchingPositions[0].uom_id ?? matchingPositions[0].unit.toLowerCase()}`
        : `unit:${unitValue.toLowerCase()}`;
      return JSON.stringify([sku, locationKey, unitKey]);
    };
    const lastRowByPosition = new Map<string, number>();
    dataRows.forEach((row, index) => {
      const sku = readCell(row, skuIndex).toUpperCase();
      if (sku) lastRowByPosition.set(rowPositionKey(row), index);
    });
    const importedProducts: Array<{ rowNumber: number; product: Partial<Product>; original?: Product }> = [];

    const parseAmount = (value: string, label: string, decimals: number, fallback = 0) => {
      if (!value) return fallback;
      if (!/^\d+(?:\.\d+)?$/.test(value)) {
        if (label === 'Quantity') {
          throw new Error(`Quantity "${value}" must be a number only; put the unit in the separate Unit column (for example, Quantity 50 and Unit Cases).`);
        }
        throw new Error(`${label} "${value}" must be a nonnegative number.`);
      }
      const amount = Number(value);
      if (!Number.isFinite(amount) || Number(amount.toFixed(decimals)) !== amount) {
        throw new Error(`${label} supports at most ${decimals} decimal places.`);
      }
      if (label === 'Quantity' && amount > 999999999.999) {
        throw new Error('Quantity exceeds the maximum of 999999999.999.');
      }
      return amount;
    };

    for (const [index, row] of dataRows.entries()) {
      const rowNumber = index + 2;
      const sku = readCell(row, skuIndex).toUpperCase();
      const locationValue = readCell(row, column('location'));
      const location = findLocation(locationValue);
      if (sku && lastRowByPosition.get(rowPositionKey(row)) !== index) continue;
      if (row.length !== headerRow.length) {
        errors.push(`Row ${rowNumber}: expected ${headerRow.length} columns but found ${row.length}.`);
        continue;
      }

      const name = readCell(row, nameIndex);
      if (!sku) {
        errors.push(`Row ${rowNumber}: SKU is required.`);
        continue;
      }

      try {
        const existingPositions = products.filter((product) => product.sku.trim().toUpperCase() === sku);
        if (locationValue && !location) throw new Error(`Location "${locationValue}" was not found; use an existing location code or name.`);
        if (existingPositions.length > 0 && !location) {
          throw new Error('An existing SKU must include its Location so the correct inventory position can be updated.');
        }
        const unitValue = readCell(row, column('unit'));
        let original: Product | undefined;
        if (existingPositions.length > 0) {
          const matchingPositions = existingPositions.filter((product) =>
            product.location_id === location?.id &&
            (!unitValue || product.unit.toLowerCase() === unitValue.toLowerCase())
          );
          if (matchingPositions.length !== 1) {
            throw new Error(`SKU "${sku}" does not identify exactly one inventory position at "${locationValue}"${unitValue ? ` with unit "${unitValue}"` : ''}; check the Location and Unit columns.`);
          }
          original = matchingPositions[0];
        }

        const quantityValue = readCell(row, column('quantity'));
        const quantity = quantityValue
          ? parseAmount(quantityValue, 'Quantity', 3)
          : original?.quantity ?? 0;
        if (quantity > 0 && !location) throw new Error('A location is required when importing a positive initial quantity.');
        const openingReference = readCell(row, column('opening stock reference'))
          || readCell(row, column('reference'))
          || readCell(row, column('po/reference'));
        if (!original && quantity > 0 && !openingReference) {
          throw new Error('Positive opening stock requires a PO or reference number in the Opening Stock Reference column.');
        }
        if (openingReference.length > 120) {
          throw new Error('Opening stock references must be 120 characters or fewer.');
        }
        const costValue = readCell(row, column('cost'));
        const sellingPriceValue = readCell(row, column('selling price'));
        const cost = costValue ? parseAmount(costValue, 'Cost', 2) : original?.cost ?? 0;
        const sellingPrice = sellingPriceValue ? parseAmount(sellingPriceValue, 'Selling Price', 2) : original?.selling_price ?? 0;

        const categoryValue = readCell(row, column('category'));
        const category = categoryValue
          ? categories.find((item) => item.name.toLowerCase() === categoryValue.toLowerCase())
          : undefined;
        if (categoryValue && !category) throw new Error(`Category "${categoryValue}" was not found.`);

        const barcodeValue = readCell(row, column('barcode'));
        const product: ProductWriteData = original ? {
          ...original,
          sku,
          name,
          barcode: barcodeValue || original.barcode || '',
          category_id: category?.id || original.category_id || '',
          quantity,
          inventory_change_reason: audit.reason,
          cost,
          selling_price: sellingPrice,
        } : {
          sku,
          name,
          barcode: barcodeValue,
          category_id: category?.id || '',
          location_id: location?.id || '',
          quantity,
          initial_stock_reference: openingReference,
          inventory_change_reason: audit.reason,
          unit: unitValue || 'units',
          cost,
          selling_price: sellingPrice,
          reorder_level: 0,
          reorder_quantity: 1,
          status: 'active' as const,
        };
        const validation = original
          ? productSchema.pick({ sku: true, name: true }).safeParse(product)
          : productSchema.safeParse(product);
        if (!validation.success) {
          throw new Error(validation.error.issues.map((issue) => issue.message).join(' '));
        }
        importedProducts.push({ rowNumber, product, original });
      } catch (error) {
        errors.push(`Row ${rowNumber}: ${error instanceof Error ? error.message : 'Invalid product data.'}`);
      }
    }

    if (importedProducts.length === 0) {
      return { success: false, importedCount: 0, updatedCount: 0, errors: errors.length ? errors : ['No products were found to import.'] };
    }

    let importedCount = 0;
    let updatedCount = 0;
    const result = await write('products.write', async (writer) => {
      for (const { rowNumber, product, original } of importedProducts) {
        const saved = await writer.saveProduct(product, original, { ...audit, source: 'import' }, false);
        if (!saved.success) errors.push(`Row ${rowNumber}: ${saved.error || 'Product could not be saved.'}`);
        else if (original) updatedCount += 1;
        else importedCount += 1;
      }

      let warning: string | undefined;
      if (importedCount + updatedCount > 0) {
        try {
          await loadSupabaseData(true);
        } catch (error) {
          warning = `Processed ${importedCount + updatedCount} product(s), but inventory could not be refreshed. Reload before making further changes. ${databaseMessage(error)}`;
        }
      }
      return { success: true, warning };
    });

    if (!result.success) errors.push(result.error || 'CSV import failed.');
    if (result.warning) errors.push(result.warning);
    return { success: result.success && errors.length === 0, importedCount, updatedCount, errors };
  }, [products, categories, locations, loadSupabaseData, write]);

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
        reloadInventory: async () => { await loadSupabaseData(); },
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
