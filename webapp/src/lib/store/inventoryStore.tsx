import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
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
  ProductStatus,
} from '@/types/inventory';
import {
  INITIAL_ORG,
  INITIAL_USERS,
  INITIAL_CATEGORIES,
  INITIAL_SUPPLIERS,
  INITIAL_LOCATIONS,
  INITIAL_PRODUCTS,
  INITIAL_MOVEMENTS,
  INITIAL_AUDIT_LOGS,
} from '@/lib/data/initialData';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';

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

  // Actions
  switchUser: (userId: string) => void;
  addProduct: (product: Omit<Product, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => { success: boolean; error?: string; product?: Product };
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
  }) => { success: boolean; error?: string };

  initiateTransfer: (data: {
    product_id: string;
    source_location_id: string;
    destination_location_id: string;
    quantity: number;
  }) => { success: boolean; error?: string };
  
  completeTransfer: (id: string) => { success: boolean; error?: string };
  cancelTransfer: (id: string) => { success: boolean; error?: string };

  addCategory: (cat: { name: string; description?: string }) => { success: boolean; error?: string };
  updateCategory: (id: string, cat: { name: string; description?: string }) => { success: boolean; error?: string };
  deleteCategory: (id: string) => { success: boolean; error?: string };

  addSupplier: (sup: Omit<Supplier, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => { success: boolean; error?: string };
  updateSupplier: (id: string, sup: Partial<Supplier>) => { success: boolean; error?: string };
  deleteSupplier: (id: string) => { success: boolean; error?: string };

  addLocation: (loc: Omit<Location, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => { success: boolean; error?: string };
  updateLocation: (id: string, loc: Partial<Location>) => { success: boolean; error?: string };
  deleteLocation: (id: string) => { success: boolean; error?: string };

  updateUserRole: (userId: string, newRole: Role) => { success: boolean; error?: string };
  updateOrganization: (data: Partial<Organization>) => void;

  exportToCSV: (filteredProducts?: Product[]) => void;
  importFromCSV: (csvContent: string) => { success: boolean; importedCount: number; errors: string[] };
  resetToDemoData: () => void;
  resetToSeedData: () => void;
}

const STORAGE_PREFIX = 'stockflow_v1_';

const InventoryStoreContext = createContext<InventoryStoreContextType | undefined>(undefined);

export const InventoryStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [organization, setOrganization] = useState<Organization>(() => {
    const saved = localStorage.getItem(STORAGE_PREFIX + 'org');
    return saved ? JSON.parse(saved) : INITIAL_ORG;
  });

  const [users, setUsers] = useState<Profile[]>(() => {
    const saved = localStorage.getItem(STORAGE_PREFIX + 'users');
    return saved ? JSON.parse(saved) : INITIAL_USERS;
  });

  const [currentUser, setCurrentUser] = useState<Profile>(() => {
    const savedId = localStorage.getItem(STORAGE_PREFIX + 'current_user_id');
    const found = INITIAL_USERS.find((u) => u.id === savedId);
    return found || INITIAL_USERS[0]; // Alex Morgan (Admin)
  });

  const [categories, setCategories] = useState<Category[]>(() => {
    const saved = localStorage.getItem(STORAGE_PREFIX + 'categories');
    return saved ? JSON.parse(saved) : INITIAL_CATEGORIES;
  });

  const [suppliers, setSuppliers] = useState<Supplier[]>(() => {
    const saved = localStorage.getItem(STORAGE_PREFIX + 'suppliers');
    return saved ? JSON.parse(saved) : INITIAL_SUPPLIERS;
  });

  const [locations, setLocations] = useState<Location[]>(() => {
    const saved = localStorage.getItem(STORAGE_PREFIX + 'locations');
    return saved ? JSON.parse(saved) : INITIAL_LOCATIONS;
  });

  const [products, setProducts] = useState<Product[]>(() => {
    const saved = localStorage.getItem(STORAGE_PREFIX + 'products');
    return saved ? JSON.parse(saved) : INITIAL_PRODUCTS;
  });

  const [movements, setMovements] = useState<InventoryMovement[]>(() => {
    const saved = localStorage.getItem(STORAGE_PREFIX + 'movements');
    return saved ? JSON.parse(saved) : INITIAL_MOVEMENTS;
  });

  const [transfers, setTransfers] = useState<InventoryTransfer[]>(() => {
    const saved = localStorage.getItem(STORAGE_PREFIX + 'transfers');
    return saved ? JSON.parse(saved) : [];
  });

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => {
    const saved = localStorage.getItem(STORAGE_PREFIX + 'audit');
    return saved ? JSON.parse(saved) : INITIAL_AUDIT_LOGS;
  });

  const [isLoaded, setIsLoaded] = useState(true);
  const [isSupabaseActive, setIsSupabaseActive] = useState(isSupabaseConfigured);

  // Sync to LocalStorage
  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'org', JSON.stringify(organization));
  }, [organization]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'users', JSON.stringify(users));
  }, [users]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'categories', JSON.stringify(categories));
  }, [categories]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'suppliers', JSON.stringify(suppliers));
  }, [suppliers]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'locations', JSON.stringify(locations));
  }, [locations]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'products', JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'movements', JSON.stringify(movements));
  }, [movements]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'transfers', JSON.stringify(transfers));
  }, [transfers]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'audit', JSON.stringify(auditLogs));
  }, [auditLogs]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + 'current_user_id', currentUser.id);
  }, [currentUser]);

  // Helper to log audit actions
  const logAudit = useCallback(
    (action: string, entityType: string, entityId?: string, previousValues?: any, newValues?: any) => {
      const newLog: AuditLog = {
        id: 'aud-' + Math.random().toString(36).substring(2, 9),
        organization_id: organization.id,
        user_id: currentUser.id,
        user_name: `${currentUser.first_name} ${currentUser.last_name}`,
        user_role: currentUser.role,
        action,
        entity_type: entityType,
        entity_id: entityId,
        previous_values: previousValues || {},
        new_values: newValues || {},
        ip_address: '127.0.0.1 (Authenticated Client)',
        created_at: new Date().toISOString(),
      };
      setAuditLogs((prev) => [newLog, ...prev]);
    },
    [organization.id, currentUser]
  );

  const switchUser = useCallback((userId: string) => {
    const user = users.find((u) => u.id === userId);
    if (user) {
      setCurrentUser(user);
    }
  }, [users]);

  // Enrich product with relation objects
  const enrichProduct = useCallback(
    (p: Product): Product => {
      return {
        ...p,
        category: categories.find((c) => c.id === p.category_id),
        supplier: suppliers.find((s) => s.id === p.supplier_id),
        location: locations.find((l) => l.id === p.location_id),
      };
    },
    [categories, suppliers, locations]
  );

  const enrichedProducts = products.map(enrichProduct);

  const addProduct = useCallback(
    (productData: Omit<Product, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => {
      if (currentUser.role === 'viewer') {
        return { success: false, error: 'Viewer role does not have permission to add products.' };
      }

      // Check unique SKU
      const existingSku = products.find(
        (p) => p.sku.toLowerCase() === productData.sku.trim().toLowerCase()
      );
      if (existingSku) {
        return { success: false, error: `SKU "${productData.sku}" is already in use by another product.` };
      }

      const now = new Date().toISOString();
      const newProduct: Product = {
        ...productData,
        id: 'prod-' + Math.random().toString(36).substring(2, 9),
        organization_id: organization.id,
        sku: productData.sku.trim().toUpperCase(),
        created_by: currentUser.id,
        updated_by: currentUser.id,
        created_at: now,
        updated_at: now,
      };

      setProducts((prev) => [newProduct, ...prev]);

      // If initial quantity > 0, log an initial stock-in movement
      if (newProduct.quantity > 0) {
        const initialMov: InventoryMovement = {
          id: 'mov-' + Math.random().toString(36).substring(2, 9),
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
          performer_name: `${currentUser.first_name} ${currentUser.last_name}`,
          created_at: now,
        };
        setMovements((prev) => [initialMov, ...prev]);
      }

      logAudit('PRODUCT_CREATED', 'product', newProduct.id, {}, { sku: newProduct.sku, name: newProduct.name, quantity: newProduct.quantity });

      return { success: true, product: enrichProduct(newProduct) };
    },
    [currentUser, products, organization.id, logAudit, enrichProduct]
  );

  const updateProduct = useCallback(
    (id: string, updates: Partial<Product>) => {
      if (currentUser.role === 'viewer') {
        return { success: false, error: 'Viewer role does not have permission to edit products.' };
      }

      const target = products.find((p) => p.id === id);
      if (!target) {
        return { success: false, error: 'Product not found.' };
      }

      // Check SKU uniqueness if SKU changed
      if (updates.sku && updates.sku.toLowerCase() !== target.sku.toLowerCase()) {
        const existing = products.find(
          (p) => p.id !== id && p.sku.toLowerCase() === updates.sku!.trim().toLowerCase()
        );
        if (existing) {
          return { success: false, error: `SKU "${updates.sku}" is already assigned to another product.` };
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

      setProducts((prev) => prev.map((p) => (p.id === id ? updatedProduct : p)));
      logAudit('PRODUCT_UPDATED', 'product', id, target, updates);

      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  const archiveProduct = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        return { success: false, error: 'Only Administrators and Managers can archive products.' };
      }

      const target = products.find((p) => p.id === id);
      if (!target) return { success: false, error: 'Product not found.' };

      const now = new Date().toISOString();
      setProducts((prev) =>
        prev.map((p) => (p.id === id ? { ...p, status: 'archived', updated_at: now } : p))
      );

      logAudit('PRODUCT_ARCHIVED', 'product', id, { status: target.status }, { status: 'archived' });
      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  const deleteProduct = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin') {
        return { success: false, error: 'Only Administrators can permanently delete products.' };
      }
      const target = products.find((p) => p.id === id);
      if (!target) return { success: false, error: 'Product not found.' };

      setProducts((prev) => prev.filter((p) => p.id !== id));
      logAudit('PRODUCT_DELETED', 'product', id, { sku: target.sku, name: target.name }, {});
      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  const recordMovement = useCallback(
    (data: {
      product_id: string;
      movement_type: MovementType;
      quantity: number;
      reason: string;
      reference?: string;
      location_id?: string;
    }) => {
      if (currentUser.role === 'viewer') {
        return { success: false, error: 'Viewer role cannot record inventory movements.' };
      }

      const product = products.find((p) => p.id === data.product_id);
      if (!product) {
        return { success: false, error: 'Product not found.' };
      }

      const qty = Math.max(1, Math.floor(data.quantity));
      const currentQty = product.quantity;
      let newQty = currentQty;

      switch (data.movement_type) {
        case 'stock_in':
        case 'return':
          newQty = currentQty + qty;
          break;
        case 'stock_out':
        case 'damaged':
        case 'lost':
          if (currentQty - qty < 0) {
            return {
              success: false,
              error: `Insufficient stock! Current quantity is ${currentQty} ${product.unit}, cannot deduct ${qty}.`,
            };
          }
          newQty = currentQty - qty;
          break;
        case 'adjustment':
          // Adjustment sets explicit quantity or handles physical audit count
          newQty = qty;
          break;
        default:
          newQty = currentQty;
      }

      const now = new Date().toISOString();
      const movement: InventoryMovement = {
        id: 'mov-' + Math.random().toString(36).substring(2, 9),
        organization_id: organization.id,
        product_id: product.id,
        location_id: data.location_id || product.location_id,
        movement_type: data.movement_type,
        quantity: data.movement_type === 'adjustment' ? Math.abs(newQty - currentQty) : qty,
        quantity_before: currentQty,
        quantity_after: newQty,
        reason: data.reason.trim(),
        reference: data.reference?.trim() || undefined,
        performed_by: currentUser.id,
        performer_name: `${currentUser.first_name} ${currentUser.last_name} (${currentUser.role})`,
        created_at: now,
      };

      // Atomic update
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, quantity: newQty, updated_at: now } : p))
      );
      setMovements((prev) => [movement, ...prev]);

      logAudit(
        `STOCK_${data.movement_type.toUpperCase()}`,
        'product',
        product.id,
        { quantity: currentQty },
        { quantity: newQty, reason: data.reason, movement_id: movement.id }
      );

      return { success: true };
    },
    [currentUser, products, organization.id, logAudit]
  );

  const initiateTransfer = useCallback(
    (data: {
      product_id: string;
      source_location_id: string;
      destination_location_id: string;
      quantity: number;
    }) => {
      if (currentUser.role === 'viewer') {
        return { success: false, error: 'Viewer role cannot initiate transfers.' };
      }

      if (data.source_location_id === data.destination_location_id) {
        return { success: false, error: 'Source and destination locations must be different.' };
      }

      const product = products.find((p) => p.id === data.product_id);
      if (!product) return { success: false, error: 'Product not found.' };

      if (product.quantity < data.quantity) {
        return { success: false, error: `Available stock (${product.quantity}) is less than transfer quantity (${data.quantity}).` };
      }

      const now = new Date().toISOString();
      const newTransfer: InventoryTransfer = {
        id: 'trf-' + Math.random().toString(36).substring(2, 9),
        organization_id: organization.id,
        product_id: data.product_id,
        source_location_id: data.source_location_id,
        destination_location_id: data.destination_location_id,
        quantity: data.quantity,
        status: 'in_transit',
        initiated_by: currentUser.id,
        created_at: now,
      };

      setTransfers((prev) => [newTransfer, ...prev]);
      logAudit('TRANSFER_INITIATED', 'transfer', newTransfer.id, {}, newTransfer);

      return { success: true };
    },
    [currentUser, products, organization.id, logAudit]
  );

  const completeTransfer = useCallback(
    (id: string) => {
      if (currentUser.role === 'viewer') {
        return { success: false, error: 'Permission denied.' };
      }

      const transfer = transfers.find((t) => t.id === id);
      if (!transfer || transfer.status === 'completed') {
        return { success: false, error: 'Transfer not eligible for completion.' };
      }

      const product = products.find((p) => p.id === transfer.product_id);
      const now = new Date().toISOString();

      // Update product's current location to destination
      if (product) {
        setProducts((prev) =>
          prev.map((p) =>
            p.id === product.id ? { ...p, location_id: transfer.destination_location_id, updated_at: now } : p
          )
        );
      }

      setTransfers((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status: 'completed', completed_by: currentUser.id, completed_at: now } : t))
      );

      // Record movement
      const mov: InventoryMovement = {
        id: 'mov-' + Math.random().toString(36).substring(2, 9),
        organization_id: organization.id,
        product_id: transfer.product_id,
        location_id: transfer.destination_location_id,
        movement_type: 'transfer',
        quantity: transfer.quantity,
        quantity_before: product?.quantity || transfer.quantity,
        quantity_after: product?.quantity || transfer.quantity,
        reason: `Location transfer completed from ${locations.find((l) => l.id === transfer.source_location_id)?.code} to ${locations.find((l) => l.id === transfer.destination_location_id)?.code}`,
        reference: `TRF-${transfer.id}`,
        performed_by: currentUser.id,
        performer_name: `${currentUser.first_name} ${currentUser.last_name}`,
        created_at: now,
      };
      setMovements((prev) => [mov, ...prev]);

      logAudit('TRANSFER_COMPLETED', 'transfer', id, { status: transfer.status }, { status: 'completed' });
      return { success: true };
    },
    [currentUser, transfers, products, organization.id, locations, logAudit]
  );

  const cancelTransfer = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        return { success: false, error: 'Only Managers and Admins can cancel transfers.' };
      }
      setTransfers((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status: 'cancelled' } : t))
      );
      logAudit('TRANSFER_CANCELLED', 'transfer', id, {}, { status: 'cancelled' });
      return { success: true };
    },
    [currentUser, logAudit]
  );

  // Category CRUD
  const addCategory = useCallback(
    (cat: { name: string; description?: string }) => {
      if (currentUser.role === 'viewer' || currentUser.role === 'staff') {
        return { success: false, error: 'Only Admins and Managers can add categories.' };
      }
      const existing = categories.find((c) => c.name.toLowerCase() === cat.name.trim().toLowerCase());
      if (existing) return { success: false, error: 'Category with this name already exists.' };

      const now = new Date().toISOString();
      const newCat: Category = {
        id: 'cat-' + Math.random().toString(36).substring(2, 9),
        organization_id: organization.id,
        name: cat.name.trim(),
        description: cat.description?.trim(),
        created_at: now,
        updated_at: now,
      };
      setCategories((prev) => [...prev, newCat]);
      logAudit('CATEGORY_CREATED', 'category', newCat.id, {}, newCat);
      return { success: true };
    },
    [currentUser, categories, organization.id, logAudit]
  );

  const updateCategory = useCallback(
    (id: string, cat: { name: string; description?: string }) => {
      if (currentUser.role === 'viewer' || currentUser.role === 'staff') {
        return { success: false, error: 'Permission denied.' };
      }
      const now = new Date().toISOString();
      setCategories((prev) =>
        prev.map((c) => (c.id === id ? { ...c, ...cat, updated_at: now } : c))
      );
      logAudit('CATEGORY_UPDATED', 'category', id, {}, cat);
      return { success: true };
    },
    [currentUser, logAudit]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        return { success: false, error: 'Permission denied.' };
      }
      // Check if products use it
      const count = products.filter((p) => p.category_id === id).length;
      if (count > 0) {
        return { success: false, error: `Cannot delete category: ${count} product(s) are currently assigned to it.` };
      }
      setCategories((prev) => prev.filter((c) => c.id !== id));
      logAudit('CATEGORY_DELETED', 'category', id, {}, {});
      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  // Supplier CRUD
  const addSupplier = useCallback(
    (sup: Omit<Supplier, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => {
      if (currentUser.role === 'viewer' || currentUser.role === 'staff') {
        return { success: false, error: 'Only Admins and Managers can add suppliers.' };
      }
      const existing = suppliers.find((s) => s.name.toLowerCase() === sup.name.trim().toLowerCase());
      if (existing) return { success: false, error: 'Supplier with this name already exists.' };

      const now = new Date().toISOString();
      const newSup: Supplier = {
        ...sup,
        id: 'sup-' + Math.random().toString(36).substring(2, 9),
        organization_id: organization.id,
        created_at: now,
        updated_at: now,
      };
      setSuppliers((prev) => [...prev, newSup]);
      logAudit('SUPPLIER_CREATED', 'supplier', newSup.id, {}, newSup);
      return { success: true };
    },
    [currentUser, suppliers, organization.id, logAudit]
  );

  const updateSupplier = useCallback(
    (id: string, updates: Partial<Supplier>) => {
      if (currentUser.role === 'viewer' || currentUser.role === 'staff') {
        return { success: false, error: 'Permission denied.' };
      }
      const now = new Date().toISOString();
      setSuppliers((prev) =>
        prev.map((s) => (s.id === id ? { ...s, ...updates, updated_at: now } : s))
      );
      logAudit('SUPPLIER_UPDATED', 'supplier', id, {}, updates);
      return { success: true };
    },
    [currentUser, logAudit]
  );

  const deleteSupplier = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
        return { success: false, error: 'Permission denied.' };
      }
      const count = products.filter((p) => p.supplier_id === id).length;
      if (count > 0) {
        return { success: false, error: `Cannot delete supplier: ${count} product(s) are associated with it.` };
      }
      setSuppliers((prev) => prev.filter((s) => s.id !== id));
      logAudit('SUPPLIER_DELETED', 'supplier', id, {}, {});
      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  // Location CRUD
  const addLocation = useCallback(
    (loc: Omit<Location, 'id' | 'created_at' | 'updated_at' | 'organization_id'>) => {
      if (currentUser.role !== 'admin') {
        return { success: false, error: 'Only Administrators can configure locations.' };
      }
      const existing = locations.find((l) => l.code.toLowerCase() === loc.code.trim().toLowerCase());
      if (existing) return { success: false, error: 'Location code already exists.' };

      const now = new Date().toISOString();
      const newLoc: Location = {
        ...loc,
        id: 'loc-' + Math.random().toString(36).substring(2, 9),
        organization_id: organization.id,
        created_at: now,
        updated_at: now,
      };
      setLocations((prev) => [...prev, newLoc]);
      logAudit('LOCATION_CREATED', 'location', newLoc.id, {}, newLoc);
      return { success: true };
    },
    [currentUser, locations, organization.id, logAudit]
  );

  const updateLocation = useCallback(
    (id: string, updates: Partial<Location>) => {
      if (currentUser.role !== 'admin') {
        return { success: false, error: 'Only Administrators can edit locations.' };
      }
      const now = new Date().toISOString();
      setLocations((prev) =>
        prev.map((l) => (l.id === id ? { ...l, ...updates, updated_at: now } : l))
      );
      logAudit('LOCATION_UPDATED', 'location', id, {}, updates);
      return { success: true };
    },
    [currentUser, logAudit]
  );

  const deleteLocation = useCallback(
    (id: string) => {
      if (currentUser.role !== 'admin') {
        return { success: false, error: 'Only Administrators can delete locations.' };
      }
      const count = products.filter((p) => p.location_id === id).length;
      if (count > 0) {
        return { success: false, error: `Cannot delete location: ${count} product(s) are stored here.` };
      }
      setLocations((prev) => prev.filter((l) => l.id !== id));
      logAudit('LOCATION_DELETED', 'location', id, {}, {});
      return { success: true };
    },
    [currentUser, products, logAudit]
  );

  // User Role Management
  const updateUserRole = useCallback(
    (userId: string, newRole: Role) => {
      if (currentUser.role !== 'admin') {
        return { success: false, error: 'Only Administrators can modify user roles.' };
      }
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: newRole, updated_at: new Date().toISOString() } : u))
      );
      if (currentUser.id === userId) {
        setCurrentUser((prev) => ({ ...prev, role: newRole }));
      }
      logAudit('USER_ROLE_CHANGED', 'profile', userId, {}, { role: newRole });
      return { success: true };
    },
    [currentUser, logAudit]
  );

  const updateOrganization = useCallback(
    (data: Partial<Organization>) => {
      if (currentUser.role !== 'admin') return;
      setOrganization((prev) => ({ ...prev, ...data, updated_at: new Date().toISOString() }));
      logAudit('ORGANIZATION_UPDATED', 'organization', organization.id, {}, data);
    },
    [currentUser, organization.id, logAudit]
  );

  // CSV Export
  const exportToCSV = useCallback(
    (filteredList?: Product[]) => {
      const itemsToExport = filteredList || enrichedProducts;
      const headers = [
        'SKU',
        'Barcode',
        'Product Name',
        'Category',
        'Supplier',
        'Location',
        'Quantity',
        'Unit',
        'Cost',
        'Selling Price',
        'Total Value',
        'Reorder Level',
        'Reorder Quantity',
        'Status',
        'Last Updated',
      ];

      const rows = itemsToExport.map((p) => {
        const catName = categories.find((c) => c.id === p.category_id)?.name || '';
        const supName = suppliers.find((s) => s.id === p.supplier_id)?.name || '';
        const locName = locations.find((l) => l.id === p.location_id)?.code || '';
        const totalVal = (p.quantity * p.cost).toFixed(2);

        return [
          `"${p.sku}"`,
          `"${p.barcode || ''}"`,
          `"${p.name.replace(/"/g, '""')}"`,
          `"${catName.replace(/"/g, '""')}"`,
          `"${supName.replace(/"/g, '""')}"`,
          `"${locName.replace(/"/g, '""')}"`,
          p.quantity,
          `"${p.unit}"`,
          p.cost.toFixed(2),
          p.selling_price.toFixed(2),
          totalVal,
          p.reorder_level,
          p.reorder_quantity,
          `"${p.status}"`,
          `"${new Date(p.updated_at).toISOString().split('T')[0]}"`,
        ].join(',');
      });

      const csvContent = [headers.join(','), ...rows].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `StockFlow_Inventory_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      logAudit('INVENTORY_EXPORTED_CSV', 'inventory', undefined, {}, { count: itemsToExport.length });
    },
    [enrichedProducts, categories, suppliers, locations, logAudit]
  );

  // CSV Import
  const importFromCSV = useCallback(
    (csvContent: string) => {
      if (currentUser.role === 'viewer') {
        return { success: false, importedCount: 0, errors: ['Viewer accounts cannot import inventory data.'] };
      }

      const lines = csvContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        return { success: false, importedCount: 0, errors: ['CSV file is empty or missing data rows.'] };
      }

      const headerLine = lines[0].toLowerCase();
      // Simple parse respecting quotes
      const parseCSVLine = (line: string): string[] => {
        const result: string[] = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const char = line[i];
          if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
              current += '"';
              i++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (char === ',' && !inQuotes) {
            result.push(current.trim());
            current = '';
          } else {
            current += char;
          }
        }
        result.push(current.trim());
        return result;
      };

      const headers = parseCSVLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ''));
      const skuIdx = headers.findIndex((h) => h.includes('sku'));
      const nameIdx = headers.findIndex((h) => h.includes('name'));
      const qtyIdx = headers.findIndex((h) => h.includes('quant') || h.includes('qty'));
      const costIdx = headers.findIndex((h) => h.includes('cost'));
      const priceIdx = headers.findIndex((h) => h.includes('price'));
      const barcodeIdx = headers.findIndex((h) => h.includes('barcode'));
      const catIdx = headers.findIndex((h) => h.includes('cat'));

      if (skuIdx === -1 || nameIdx === -1) {
        return {
          success: false,
          importedCount: 0,
          errors: ['CSV must contain at least "SKU" and "Product Name" column headers.'],
        };
      }

      const errors: string[] = [];
      const newItems: Product[] = [];
      const now = new Date().toISOString();

      for (let i = 1; i < lines.length; i++) {
        const cols = parseCSVLine(lines[i]);
        if (cols.length <= Math.max(skuIdx, nameIdx)) continue;

        const sku = cols[skuIdx]?.trim().toUpperCase();
        const name = cols[nameIdx]?.trim();
        if (!sku || !name) {
          errors.push(`Row ${i + 1}: SKU and Product Name are required.`);
          continue;
        }

        // Check if SKU exists already in existing or batch
        const exists = products.some((p) => p.sku === sku) || newItems.some((p) => p.sku === sku);
        if (exists) {
          errors.push(`Row ${i + 1}: SKU "${sku}" already exists in the system (duplicates skipped).`);
          continue;
        }

        const quantity = qtyIdx !== -1 ? Math.max(0, parseInt(cols[qtyIdx], 10) || 0) : 0;
        const cost = costIdx !== -1 ? Math.max(0, parseFloat(cols[costIdx]) || 0) : 0;
        const sellingPrice = priceIdx !== -1 ? Math.max(0, parseFloat(cols[priceIdx]) || 0) : cost * 1.35;
        const barcode = barcodeIdx !== -1 ? cols[barcodeIdx]?.trim() : '';

        // Match category if name found
        let matchedCatId = categories[0]?.id;
        if (catIdx !== -1 && cols[catIdx]) {
          const match = categories.find((c) => c.name.toLowerCase() === cols[catIdx].toLowerCase());
          if (match) matchedCatId = match.id;
        }

        newItems.push({
          id: 'prod-' + Math.random().toString(36).substring(2, 9),
          organization_id: organization.id,
          sku,
          name,
          barcode: barcode || undefined,
          category_id: matchedCatId,
          supplier_id: suppliers[0]?.id,
          location_id: locations[0]?.id,
          unit: 'units',
          cost,
          selling_price: sellingPrice,
          quantity,
          reorder_level: 10,
          reorder_quantity: 20,
          status: 'active',
          created_by: currentUser.id,
          updated_by: currentUser.id,
          created_at: now,
          updated_at: now,
        });
      }

      if (newItems.length > 0) {
        setProducts((prev) => [...newItems, ...prev]);
        logAudit('INVENTORY_IMPORTED_CSV', 'inventory', undefined, {}, { count: newItems.length });
      }

      return {
        success: newItems.length > 0,
        importedCount: newItems.length,
        errors,
      };
    },
    [currentUser, products, categories, suppliers, locations, organization.id, logAudit]
  );

  const resetToDemoData = useCallback(() => {
    localStorage.clear();
    setOrganization(INITIAL_ORG);
    setUsers(INITIAL_USERS);
    setCurrentUser(INITIAL_USERS[0]);
    setCategories(INITIAL_CATEGORIES);
    setSuppliers(INITIAL_SUPPLIERS);
    setLocations(INITIAL_LOCATIONS);
    setProducts(INITIAL_PRODUCTS);
    setMovements(INITIAL_MOVEMENTS);
    setTransfers([]);
    setAuditLogs(INITIAL_AUDIT_LOGS);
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
        switchUser,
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
        updateUserRole,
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
    throw new Error('useInventoryStore must be used within an InventoryStoreProvider');
  }
  return context;
};
