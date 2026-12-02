import { accountInitials, InventoryAuditFields, reasonLimit, referenceLimit, submissionId } from './inventoryAuditFields';
import React, { useRef, useState, useMemo, useEffect } from 'react';
import {
  Package,
  Plus,
  Filter,
  Download,
  Upload,
  ArrowUpDown,
  Search,
  CheckSquare,
  Square,
  AlertTriangle,
  Layers,
  Truck,
  MapPin,
  Eye,
  Edit,
  Archive,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ArrowDownUp,
  X,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { positionKey, resolveProduct } from '@/lib/supabase/inventoryPersistence';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import {
  DEFAULT_INVENTORY_REASON_BY_MOVEMENT,
  INVENTORY_REASON_CODES_BY_MOVEMENT,
  INVENTORY_REASON_LABELS,
  InventoryReasonCode,
  Product,
  StockStatus,
  ProductStatus,
  MovementType,
} from '@/types/inventory';
import { parseCSVRecords } from '@/lib/validation/csv';

interface InventoryListPageProps {
  initialFilter?: string;
  onNavigate: (route: string) => void;
}

const MAX_CSV_FILE_SIZE = 500 * 1024 * 1024;

export const InventoryListPage: React.FC<InventoryListPageProps> = ({
  initialFilter,
  onNavigate,
}) => {
  const {
    products,
    movements,
    categories,
    suppliers,
    locations,
    archiveProduct,
    recordMovement,
    exportToCSV,
    importFromCSV,
    currentUser,
    hasPermission,
    isLoaded,
    inventoryError,
    reloadInventory,
  } = useInventoryStore();

  // Filters state
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSupplier, setSelectedSupplier] = useState<string>('all');
  const [selectedLocation, setSelectedLocation] = useState<string>('all');
  const [stockStatus, setStockStatus] = useState<StockStatus | 'all'>(
    initialFilter === 'low_stock' ? 'low_stock' : 'all'
  );
  const [productStatus, setProductStatus] = useState<ProductStatus | 'all'>('active');

  // Sorting
  const [sortField, setSortField] = useState<'sku' | 'name' | 'quantity' | 'cost' | 'value' | 'updated_at'>('name');
  const [sortAsc, setSortAsc] = useState(true);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Bulk Selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modals state
  const [quickStockProduct, setQuickStockProduct] = useState<Product | null>(null);
  const [movementType, setMovementType] = useState<MovementType>('stock_in');
  const [movementReasonCode, setMovementReasonCode] = useState<InventoryReasonCode>(DEFAULT_INVENTORY_REASON_BY_MOVEMENT.stock_in);
  const [movementQty, setMovementQty] = useState<number>(10);
  const [movementReason, setMovementReason] = useState('');
  const [isPurchaseOrder, setIsPurchaseOrder] = useState(false);
  const [auditAttempted, setAuditAttempted] = useState(false);
  const pendingStock = useRef<{ payload: string; id: string } | null>(null);
  const savingStock = useRef(false);
  const [movementRef, setMovementRef] = useState('');
  const [countedByName, setCountedByName] = useState('');
  const [reversesEventId, setReversesEventId] = useState('');
  const [inventoryDate, setInventoryDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  const [movementError, setMovementError] = useState<string | null>(null);
  const [isSavingMovement, setIsSavingMovement] = useState(false);

  // CSV Import Modal state
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importReason, setImportReason] = useState('');
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<{
    totalRows: number;
    validCount: number;
    errors: string[];
    sample: any[];
  } | null>(null);
  const [importSuccessMessage, setImportSuccessMessage] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  // Filtered & Sorted products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      // Product status
      if (productStatus !== 'all' && p.status !== productStatus) return false;

      // Category
      if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;

      // Supplier
      if (selectedSupplier !== 'all' && p.supplier_id !== selectedSupplier) return false;

      // Location
      if (selectedLocation !== 'all' && p.location_id !== selectedLocation) return false;

      // Stock Status
      if (stockStatus === 'in_stock') {
        if (p.quantity <= p.reorder_level) return false;
      } else if (stockStatus === 'low_stock') {
        if (p.quantity <= 0 || p.quantity > p.reorder_level) return false;
      } else if (stockStatus === 'out_of_stock') {
        if (p.quantity > 0) return false;
      }

      // Search query (SKU, name, barcode, supplier name, category name)
      if (search.trim()) {
        const q = search.toLowerCase();
        const catName = categories.find((c) => c.id === p.category_id)?.name.toLowerCase() || '';
        const supName = suppliers.find((s) => s.id === p.supplier_id)?.name.toLowerCase() || '';
        const locCode = locations.find((l) => l.id === p.location_id)?.code.toLowerCase() || '';

        const matches =
          p.sku.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          catName.includes(q) ||
          supName.includes(q) ||
          locCode.includes(q);

        if (!matches) return false;
      }

      return true;
    }).sort((a, b) => {
      let valA: any = a[sortField as keyof Product];
      let valB: any = b[sortField as keyof Product];

      if (sortField === 'value') {
        valA = a.quantity * a.cost;
        valB = b.quantity * b.cost;
      }

      if (typeof valA === 'string') {
        return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
      }
      return sortAsc ? valA - valB : valB - valA;
    });
  }, [
    products,
    search,
    selectedCategory,
    selectedSupplier,
    selectedLocation,
    stockStatus,
    productStatus,
    sortField,
    sortAsc,
    categories,
    suppliers,
    locations,
  ]);

  // Paginated records
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedCategory, selectedSupplier, selectedLocation, stockStatus, productStatus]);
  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalPages));
  }, [totalPages]);
  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, currentPage, pageSize]);

  const handleSort = (field: typeof sortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === paginatedProducts.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(paginatedProducts.map((p) => positionKey(p)));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleBulkArchive = async () => {
    if (confirm(`Archive ${selectedIds.length} selected product(s)?`)) {
      const chosen = selectedIds.map(key => resolveProduct(products, key));
      if (chosen.some(p => !p)) { alert('Inventory selection changed. Reload and select the rows again.'); return; }
      for (const id of new Set(chosen.map(p => p!.id))) {
        const result = await archiveProduct(id);
        if (!result.success) { alert(result.error); return; }
        if (result.warning) { alert(result.warning); break; }
      }
      setSelectedIds([]);
    }
  };

  const handleExecuteQuickStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingStock.current || !quickStockProduct) return;
    setMovementError(null);
    setAuditAttempted(true);
    if (!movementReason.trim() || !accountInitials(currentUser.first_name, currentUser.last_name)) return;
    const purchaseOrder = movementType === 'stock_in' && isPurchaseOrder;
    if (purchaseOrder && !movementRef.trim()) {
      setMovementError('Enter the PO number.');
      return;
    }
    savingStock.current = true;
    setIsSavingMovement(true);

    const data = {
      product_id: quickStockProduct.id,
      location_id: quickStockProduct.location_id!,
      uom_id: quickStockProduct.uom_id!,
      movement_type: movementType,
      quantity: movementQty,
      reason: movementReason,
      reason_code: movementReasonCode,
      reference: movementRef || undefined,
      counted_by_name: countedByName.trim() || undefined,
      reverses_event_id: reversesEventId || undefined,
      inventory_date: inventoryDate,
      reference_type: purchaseOrder ? 'purchase_order' as const : undefined,
      initials: accountInitials(currentUser.first_name, currentUser.last_name),
    };
    try {
      const res = await recordMovement({ ...data, request_id: submissionId(pendingStock, data) });

      if (res.success) {
        if (res.warning) alert(res.warning);
        setQuickStockProduct(null);
        setMovementReason('');
        setMovementRef('');
        setIsPurchaseOrder(false);
        setAuditAttempted(false);
        pendingStock.current = null;
        setCountedByName('');
        setReversesEventId('');
      } else {
        setMovementError(res.error || 'Failed to record movement');
      }
    } finally {
      savingStock.current = false;
      setIsSavingMovement(false);
    }
  };

  // CSV Import handlers
  const handleCSVUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setImportSuccessMessage(null);

    const showImportError = (error: string) => {
      setImportText('');
      setImportPreview({ totalRows: 0, validCount: 0, errors: [error], sample: [] });
    };

    if (!file.name.toLowerCase().endsWith('.csv')) {
      showImportError('Select a .csv file.');
      return;
    }

    if (file.size > MAX_CSV_FILE_SIZE) {
      showImportError('CSV files must be 500 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text !== 'string') {
        showImportError('The selected file could not be read as text.');
        return;
      }
      setImportText(text);
      analyzeCSV(text);
    };
    reader.onerror = () => showImportError('The selected file could not be read.');
    reader.onabort = () => showImportError('Reading the selected file was cancelled.');
    reader.readAsText(file);
  };

  const analyzeCSV = (text: string) => {
    const parsed = parseCSVRecords(text);
    if (parsed.error || parsed.rows.length === 0) {
      setImportPreview({
        totalRows: 0,
        validCount: 0,
        errors: [parsed.error || 'CSV file is empty.'],
        sample: [],
      });
      return;
    }

    const errs: string[] = [];
    const headers = parsed.rows[0].map((header) => header.trim().toLowerCase());
    if (!headers.includes('sku')) errs.push('Missing "SKU" header.');
    if (!headers.includes('product name') && !headers.includes('name')) {
      errs.push('Missing "Product Name" header.');
    }
    const duplicates = headers.filter((header, index) => header && headers.indexOf(header) !== index);
    if (duplicates.length > 0) errs.push(`Duplicate CSV header(s): ${[...new Set(duplicates)].join(', ')}.`);

    if (parsed.rows.length < 2 && errs.length === 0) {
      errs.push('CSV file is missing data rows.');
    }

    const dataRows = parsed.rows.slice(1);
    dataRows.forEach((row, index) => {
      if (row.length !== headers.length) {
        errs.push(`Row ${index + 2}: expected ${headers.length} columns but found ${row.length}.`);
      }
    });

    setImportPreview({
      totalRows: dataRows.length,
      validCount: errs.length === 0 ? dataRows.length : 0,
      errors: errs,
      sample: dataRows.slice(0, 3),
    });
  };

  const handleConfirmImport = async () => {
    const initials = accountInitials(currentUser.first_name, currentUser.last_name);
    const reason = importReason.trim();
    if (!importText || !initials || !reason) return;
    setIsImporting(true);
    try {
      const result = await importFromCSV(importText, { initials, reason });
      const processedCount = result.importedCount + result.updatedCount;
      if (processedCount > 0) {
        const summary = `Added ${result.importedCount} new product(s) and updated ${result.updatedCount} existing product(s).`;
        setImportSuccessMessage(
          result.errors.length
            ? `${summary} See the details below for skipped rows or refresh issues.`
            : summary
        );
      }
      setImportText('');
      if (result.errors.length > 0) {
        setImportPreview((prev) => (prev ? { ...prev, validCount: processedCount, errors: result.errors } : null));
      }
      if (result.success) {
        setTimeout(() => {
          setIsImportOpen(false);
          setImportSuccessMessage(null);
          setImportText('');
          setImportPreview(null);
        }, 1500);
      } else if (processedCount === 0 && result.errors.length === 0) {
        setImportPreview((prev) => (prev ? { ...prev, errors: ['No products were imported.'] } : null));
      }
    } finally {
      setIsImporting(false);
    }
  };

  const downloadSampleTemplate = () => {
<<<<<<< HEAD
    const sampleCSV = `SKU,Product Name,Barcode,Category,Location,Quantity,Unit,Cost,Selling Price,Opening Stock Reference
LAP-SAMPLE-01,Dell Latitude 5540,0884116499991,,WH-01,15,units,950.00,1299.00,PO-1001
MON-SAMPLE-02,HP E27 G5 FHD Monitor,0196786012345,,WH-01,20,units,180.00,249.00,PO-1002
PER-SAMPLE-03,Anker 65W GaN Charger,0194644012399,,WH-01,50,units,22.00,39.99,PO-1003`;
=======
    const sampleCSV = `SKU,Product Name,Category,Location,Quantity,Unit,Cost
PG-0001,Paper Cups,Paper Goods,WH-01,15,Sleeves,5.5
BEV-0001,Pepsi,Beverage Supplies,WH-01,20,Cases,24.99`;
>>>>>>> ac8874121daa3a1e1069bab8001c07b2d579f0be

    const blob = new Blob([sampleCSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sygkro_inventory_import_template.csv';
    link.click();
  };

  return (
    <div className="space-y-5">
      {/* Header & Main Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
            Inventory Management
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            {filteredProducts.length} of {products.length} catalog items match current view
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Export CSV */}
          <button
            onClick={() => exportToCSV(filteredProducts)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-control hover:bg-control-hover text-secondary-strong text-xs font-medium border border-border-strong transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-accent" />
            <span>Export CSV</span>
          </button>

          {/* Import CSV */}
          {hasPermission('products.write') && (
            <button
              onClick={() => {
                setImportReason('');
                setIsImportOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-control hover:bg-control-hover text-secondary-strong text-xs font-medium border border-border-strong transition cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-accent" />
              <span>Import CSV</span>
            </button>
          )}

          {/* Add Product button */}
          {hasPermission('products.write') && (
            <button
              onClick={() => onNavigate('/dashboard/inventory/new')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-action hover:bg-accent-action-hover text-on-accent text-xs sm:text-sm font-medium transition cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar Controls */}
      <div className="p-4 rounded-xl bg-card border border-border space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter by SKU, name, barcode, supplier, or location..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-4 py-2 rounded-lg bg-control-inset/80 border border-border text-xs sm:text-sm text-on-control placeholder-muted-subtle focus:outline-hidden focus:border-focus"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Stock Status Pills */}
          <div className="flex items-center gap-1 bg-panel-inset/60 p-1 rounded-lg border border-border overflow-x-auto text-xs">
            <button
              onClick={() => {
                setStockStatus('all');
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                stockStatus === 'all' ? 'bg-accent-action text-on-accent' : 'text-muted hover:text-primary'
              }`}
            >
              All Stock
            </button>
            <button
              onClick={() => {
                setStockStatus('in_stock');
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                stockStatus === 'in_stock' ? 'bg-success-action text-on-success' : 'text-muted hover:text-primary'
              }`}
            >
              In Stock
            </button>
            <button
              onClick={() => {
                setStockStatus('low_stock');
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                stockStatus === 'low_stock' ? 'bg-warning-action text-primary' : 'text-muted hover:text-primary'
              }`}
            >
              Low Stock
            </button>
            <button
              onClick={() => {
                setStockStatus('out_of_stock');
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                stockStatus === 'out_of_stock' ? 'bg-danger-action text-on-danger' : 'text-muted hover:text-primary'
              }`}
            >
              Out of Stock
            </button>
          </div>
        </div>

        {/* Dropdown Filters row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-border/80 text-xs">
          {/* Category */}
          <select
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded-lg bg-control-inset border border-border px-2.5 py-1.5 text-secondary focus:outline-hidden"
          >
            <option value="all">All Categories ({categories.length})</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          {/* Supplier */}
          <select
            value={selectedSupplier}
            onChange={(e) => {
              setSelectedSupplier(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded-lg bg-control-inset border border-border px-2.5 py-1.5 text-secondary focus:outline-hidden"
          >
            <option value="all">All Suppliers ({suppliers.length})</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          {/* Location */}
          <select
            value={selectedLocation}
            onChange={(e) => {
              setSelectedLocation(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded-lg bg-control-inset border border-border px-2.5 py-1.5 text-secondary focus:outline-hidden"
          >
            <option value="all">All Warehouses ({locations.length})</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>{l.code} - {l.name}</option>
            ))}
          </select>

          {/* Status */}
          <select
            value={productStatus}
            onChange={(e) => {
              setProductStatus(e.target.value as any);
              setCurrentPage(1);
            }}
            className="rounded-lg bg-control-inset border border-border px-2.5 py-1.5 text-secondary focus:outline-hidden"
          >
            <option value="active">Active Products</option>
            <option value="archived">Archived Products</option>
            <option value="all">All Statuses</option>
          </select>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex items-center justify-between p-3 rounded-lg bg-accent-surface/40 border border-accent-border-muted/60 text-xs">
          <div className="flex items-center gap-2 text-accent-subtle">
            <CheckSquare className="w-4 h-4 text-accent" />
            <span>{selectedIds.length} item(s) selected</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const selectedProducts = products.filter((p) => selectedIds.includes(positionKey(p)));
                exportToCSV(selectedProducts);
              }}
              className="px-2.5 py-1 rounded bg-control hover:bg-control-hover text-secondary-strong"
            >
              Export Selected
            </button>
            {hasPermission('products.archive') && (
              <button
                onClick={handleBulkArchive}
                className="px-2.5 py-1 rounded bg-warning-surface/60 hover:bg-warning-surface-strong border border-warning-border-muted/80 text-warning-subtle"
              >
                Archive Selected
              </button>
            )}
            <button
              onClick={() => setSelectedIds([])}
              className="text-muted hover:text-primary px-1"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Professional Data Table */}
      <div className="rounded-xl bg-card border border-border overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-panel-inset/70 text-muted font-medium select-none">
                <th className="p-3 w-10 text-center">
                  <button onClick={toggleSelectAll} className="p-0.5 text-muted hover:text-primary cursor-pointer">
                    {selectedIds.length === paginatedProducts.length && paginatedProducts.length > 0 ? (
                      <CheckSquare className="w-4 h-4 text-accent" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
                <th className="p-3 cursor-pointer hover:text-primary" onClick={() => handleSort('sku')}>
                  <div className="flex items-center gap-1">
                    <span>SKU / Barcode</span>
                    <ArrowUpDown className="w-3 h-3 text-muted-subtle" />
                  </div>
                </th>
                <th className="p-3 cursor-pointer hover:text-primary" onClick={() => handleSort('name')}>
                  <div className="flex items-center gap-1">
                    <span>Product Name</span>
                    <ArrowUpDown className="w-3 h-3 text-muted-subtle" />
                  </div>
                </th>
                <th className="p-3 hidden md:table-cell">Category</th>
                <th className="p-3 hidden lg:table-cell">Location</th>
                <th className="p-3 cursor-pointer hover:text-primary text-right" onClick={() => handleSort('quantity')}>
                  <div className="flex items-center justify-end gap-1">
                    <span>On Hand</span>
                    <ArrowUpDown className="w-3 h-3 text-muted-subtle" />
                  </div>
                </th>
                <th className="p-3 text-center">Stock Health</th>
                <th className="p-3 hidden sm:table-cell cursor-pointer hover:text-primary text-right" onClick={() => handleSort('cost')}>
                  <div className="flex items-center justify-end gap-1">
                    <span>Cost</span>
                    <ArrowUpDown className="w-3 h-3 text-muted-subtle" />
                  </div>
                </th>
                <th className="p-3 cursor-pointer hover:text-primary text-right" onClick={() => handleSort('value')}>
                  <div className="flex items-center justify-end gap-1">
                    <span>Total Value</span>
                    <ArrowUpDown className="w-3 h-3 text-muted-subtle" />
                  </div>
                </th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {!isLoaded ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-muted" role="status">Loading inventory...</td>
                </tr>
              ) : inventoryError ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center">
                    <p role="alert" className="text-danger">{inventoryError}</p>
                    <button onClick={() => void reloadInventory()} className="mt-3 text-accent hover:underline">Retry</button>
                  </td>
                </tr>
              ) : paginatedProducts.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-muted-subtle">
                    <Package className="w-8 h-8 mx-auto mb-2 text-disabled" />
                    <p className="font-medium text-muted">{products.length ? 'No inventory products match criteria' : 'No inventory is visible to your account'}</p>
                    <p className="text-[11px] mt-1">{products.length ? 'Try broadening your search or resetting filters.' : 'If stock is expected, ask an administrator to verify your active user role and inventory read permissions.'}</p>
                  </td>
                </tr>
              ) : (
                paginatedProducts.map((p) => {
                  const isSelected = selectedIds.includes(positionKey(p));
                  const isLow = p.quantity > 0 && p.quantity <= p.reorder_level;
                  const isOut = p.quantity <= 0;
                  const cat = categories.find((c) => c.id === p.category_id);
                  const loc = p.location;
                  const totalVal = p.quantity * p.cost;

                  return (
                    <tr
                      key={`${p.id}:${p.location_id}:${p.unit}`}
                      className={`hover:bg-card-hover/50 transition ${
                        isSelected ? 'bg-accent-surface/20' : ''
                      }`}
                    >
                      <td className="p-3 text-center">
                        <button
                          onClick={() => toggleSelectOne(positionKey(p))}
                          className="p-0.5 text-muted hover:text-primary cursor-pointer"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-accent" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>

                      {/* SKU / Barcode */}
                      <td className="p-3 font-mono">
                        <div
                          onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
                          className="cursor-pointer group"
                        >
                          <span className="font-bold text-accent-muted group-hover:text-accent-subtle group-hover:underline">
                            {p.sku}
                          </span>
                          {p.barcode && (
                            <span className="block text-[10px] text-muted">
                              {p.barcode}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Name & Desc */}
                      <td className="p-3 max-w-xs">
                        <div
                          onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
                          className="font-medium text-primary truncate cursor-pointer hover:text-accent-hover transition"
                        >
                          {p.name}
                        </div>
                        {p.notes && (
                          <div className="text-[10px] text-muted truncate mt-0.5">
                            {p.notes}
                          </div>
                        )}
                      </td>

                      {/* Category */}
                      <td className="p-3 hidden md:table-cell text-secondary">
                        {cat?.name || '—'}
                      </td>

                      {/* Location */}
                      <td className="p-3 hidden lg:table-cell">
                        {loc ? (
                          <span className="font-mono text-location text-[11px] px-1.5 py-0.5 rounded bg-location-fill/10 border border-location-border/20">
                            {loc.name || loc.code}
                          </span>
                        ) : (
                          <span className="text-muted-subtle">—</span>
                        )}
                      </td>

                      {/* Quantity */}
                      <td className="p-3 text-right font-mono font-semibold text-primary">
                        {p.quantity.toLocaleString()}{' '}
                        <span className="text-[10px] text-muted font-sans font-normal">
                          {p.unit}
                        </span>
                      </td>

                      {/* Stock Health badge */}
                      <td className="p-3 text-center">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-danger-fill/15 text-danger-muted border border-danger-border/30">
                            Out of Stock
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-warning-fill/15 text-warning-muted border border-warning-border/30">
                            Low Stock (≤{p.reorder_level})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-success-fill/15 text-success-muted border border-success-border/30">
                            In Stock
                          </span>
                        )}
                      </td>

                      {/* Cost */}
                      <td className="p-3 hidden sm:table-cell text-right font-mono text-secondary">
                        ${p.cost.toFixed(2)}
                      </td>

                      {/* Total Value */}
                      <td className="p-3 text-right font-mono font-semibold text-primary-soft">
                        ${totalVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      {/* Actions */}
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {/* Quick Adjust Button */}
                          {(hasPermission('inventory.receive') || hasPermission('inventory.issue') || hasPermission('inventory.count')) && (
                            <button
                              onClick={() => {
                                setQuickStockProduct(p);
                                setMovementType('stock_in');
                                setMovementReasonCode(DEFAULT_INVENTORY_REASON_BY_MOVEMENT.stock_in);
                                setReversesEventId('');
                                setMovementQty(p.reorder_quantity || 10);
                              }}
                              title="Stock In / Out / Adjust"
                              className="p-1 rounded text-accent hover:text-primary hover:bg-card-hover transition cursor-pointer"
                            >
                              <ArrowDownUp className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* View details */}
                          <button
                            onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
                            title="View Product Details"
                            className="p-1 rounded text-muted hover:text-primary hover:bg-card-hover transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Pagination */}
        <div className="p-3 bg-panel-inset/70 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted">
          <div className="flex items-center gap-2">
            <span>Show</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="rounded bg-control-muted border border-border px-2 py-1 text-secondary-strong"
            >
              <option value={10}>10 rows</option>
              <option value={25}>25 rows</option>
              <option value={50}>50 rows</option>
            </select>
            <span>per page</span>
          </div>

          <div className="flex items-center gap-3">
            <span>
              Page {currentPage} of {totalPages} ({filteredProducts.length} items)
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1 rounded border border-border bg-control-muted hover:bg-card-hover disabled:opacity-40 text-secondary"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1 rounded border border-border bg-control-muted hover:bg-card-hover disabled:opacity-40 text-secondary"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Stock Movement Modal */}
      {quickStockProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-card border border-border p-5 shadow-2xl text-secondary-strong">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-semibold text-primary">Record Stock Transaction</h3>
                <p className="text-xs text-accent font-mono mt-0.5">{quickStockProduct.sku} • {quickStockProduct.name}</p>
              </div>
              <button
                onClick={() => setQuickStockProduct(null)} disabled={isSavingMovement}
                className="text-muted hover:text-primary p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteQuickStock} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-secondary mb-1">Transaction Type</label>
                <select
                  value={movementType}
                  onChange={(e) => {
                    const nextType = e.target.value as MovementType;
                    setMovementType(nextType);
                    setMovementReasonCode(DEFAULT_INVENTORY_REASON_BY_MOVEMENT[nextType]);
                    setReversesEventId('');
                    setIsPurchaseOrder(false);
                  }}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-xs text-on-control"
                >
                  <option value="stock_in">Stock In (Receive shipment / Restock)</option>
                  <option value="stock_out">Stock Out (Dispatch / Issue equipment)</option>
                  <option value="adjustment">Physical Audit Adjustment (Set Exact Count)</option>
                  <option value="return">Customer / Department Return</option>
                  <option value="damaged">Scrap Damaged Item</option>
                  <option value="lost">Write-off Lost Unit</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-secondary mb-1">Reason Code</label>
                <select
                  value={movementReasonCode}
                  onChange={(e) => {
                    setMovementReasonCode(e.target.value as InventoryReasonCode);
                    setReversesEventId('');
                  }}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-xs text-on-control"
                  required
                >
                  {INVENTORY_REASON_CODES_BY_MOVEMENT[movementType].map((code) => (
                    <option key={code} value={code}>{INVENTORY_REASON_LABELS[code]}</option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-medium text-secondary">
                    {movementType === 'adjustment' ? 'Physical Count Quantity' : 'Quantity Units'}
                  </label>
                  <span className="text-[11px] text-muted">Current on hand: {quickStockProduct.quantity} {quickStockProduct.unit}</span>
                </div>
                <input
                  type="number"
                  min={movementType === 'adjustment' ? 0 : 0.001}
                  step="0.001"
                  value={movementQty}
                  onChange={(e) => setMovementQty(Number(e.target.value))}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-sm text-on-control font-mono"
                  required
                />
              </div>

              <InventoryAuditFields prefix="movement-audit" initials={accountInitials(currentUser.first_name, currentUser.last_name)} attempted={auditAttempted} />
              {movementType === 'stock_in' && (
                <label className="flex items-center gap-2 text-secondary">
                  <input type="checkbox" checked={isPurchaseOrder} onChange={e => setIsPurchaseOrder(e.target.checked)} />
                  Receive against a PO (Purchase Order)
                </label>
              )}
              <div>
                <label className="block text-xs font-medium text-secondary mb-1">Entry Notes / Explanation</label>
                <input
                  type="text"
                  placeholder="Briefly explain this inventory entry"
                  value={movementReason}
                  onChange={(e) => setMovementReason(e.target.value)}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-xs text-on-control"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-secondary mb-1">Effective Inventory Date</label>
                <input
                  type="date"
                  value={inventoryDate}
                  onChange={(e) => setInventoryDate(e.target.value)}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-xs text-on-control"
                  required
                />
              </div>

              {movementType === 'adjustment' && (
                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">Counted By (Optional)</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={countedByName}
                    onChange={(e) => setCountedByName(e.target.value)}
                    className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-xs text-on-control"
                  />
                </div>
              )}

              {movementReasonCode === 'correction' && quickStockProduct && (
                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">Original Ledger Event</label>
                  <select
                    value={reversesEventId}
                    onChange={(e) => setReversesEventId(e.target.value)}
                    className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-xs text-on-control"
                    required
                  >
                    <option value="">Select event to correct...</option>
                    {movements.filter((event) =>
                      event.product_id === quickStockProduct.id &&
                      event.location_id === quickStockProduct.location_id &&
                      event.uom_id === quickStockProduct.uom_id &&
                      event.movement_type !== 'transfer' &&
                      !movements.some((correction) => correction.reverses_event_id === event.id)
                    ).map((event) => (
                      <option key={event.id} value={event.id}>
                        {new Date(event.created_at).toLocaleString()} · {event.movement_type} · {event.quantity_before}→{event.quantity_after}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-secondary mb-1">
                  {movementType === 'stock_in' && isPurchaseOrder
                    ? 'PO (Purchase Order) number (required)'
                    : 'PO (Purchase Order) / Reference # (Optional)'}
                </label>
                <input
                  type="text"
                  placeholder="e.g. PO-8902 or ticket REQ-99"
                  value={movementRef}
                  onChange={(e) => setMovementRef(e.target.value)}
                  maxLength={referenceLimit}
                  required={movementType === 'stock_in' && isPurchaseOrder}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-xs text-on-control"
                />
              </div>

              {movementError && (
                <div role="alert" className="p-2.5 rounded-lg bg-danger-surface/40 border border-danger-border-subtle/60 text-xs text-danger-muted flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                  <span>{movementError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setQuickStockProduct(null)} disabled={isSavingMovement}
                  className="px-4 py-2 rounded-lg bg-control hover:bg-control-hover text-xs text-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingMovement}
                  className="px-4 py-2 rounded-lg bg-accent-action hover:bg-accent-action-hover text-xs font-semibold text-on-accent"
                >
                  {isSavingMovement ? 'Saving...' : 'Commit Ledger Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {isImportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl bg-card border border-border p-6 shadow-2xl text-secondary-strong">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-accent" />
                <h3 className="text-base font-semibold text-primary">Import Inventory from CSV</h3>
              </div>
              <button
                onClick={() => setIsImportOpen(false)}
                disabled={isImporting}
                className="text-muted hover:text-primary p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <p className="text-secondary">
                New SKUs are added; existing SKUs are updated. Quantity sets the final count at the selected location and is recorded as a count adjustment. A Location is required for existing SKUs and for positive starting stock, and new positive stock requires an Opening Stock Reference. If a SKU repeats in the file, its last row is used.
              </p>

              {/* Download template */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-panel-inset border border-border">
                <div>
                  <span className="font-semibold text-primary block">Standard Template</span>
<<<<<<< HEAD
                  <span className="text-muted text-[11px]">Includes SKU, Name, Location, Quantity, Unit, prices, and opening-stock references</span>
=======
                  <span className="text-muted text-[11px]">Includes SKU, Product Name, Category, Location, Quantity, Unit, and Cost</span>
>>>>>>> ac8874121daa3a1e1069bab8001c07b2d579f0be
                </div>
                <button
                  type="button"
                  onClick={downloadSampleTemplate}
                  className="px-3 py-1.5 rounded-lg bg-control hover:bg-control-hover text-accent text-xs font-medium border border-border-strong"
                >
                  Download Sample CSV
                </button>
              </div>

              {/* File upload trigger */}
              <div className="border-2 border-dashed border-border-strong hover:border-accent-border rounded-xl p-6 text-center transition">
                <Upload className="w-8 h-8 text-muted-subtle mx-auto mb-2" />
                <label className="text-accent hover:underline font-semibold cursor-pointer block">
                  Select CSV File from Device
                  <input
                    type="file"
                    accept=".csv"
                    disabled={isImporting}
                    onChange={handleCSVUpload}
                    className="hidden"
                  />
                </label>
                <InventoryAuditFields prefix="csv-import" initials={accountInitials(currentUser.first_name, currentUser.last_name)} attempted={false} />
                <label htmlFor="csv-import-reason" className="block font-medium text-secondary mt-3 mb-1">Import reason (required)</label>
                <input id="csv-import-reason" value={importReason} onChange={e => setImportReason(e.target.value)}
                  maxLength={reasonLimit} required
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control focus:border-focus" />
                <span className="text-[11px] text-muted mt-1 block">UTF-8 .csv files, up to 500 MB. Replace WH-01 in the sample with one of your location codes.</span>
              </div>

              {/* Preview & Validation Results */}
              {importPreview && (
                <div className="p-3 bg-panel-inset rounded-lg border border-border space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-primary">Validation Status:</span>
                    {importPreview.errors.length === 0 ? (
                      <span className="text-success font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {importPreview.validCount} rows valid & ready
                      </span>
                    ) : (
                      <span className="text-danger font-semibold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {importPreview.errors.length} validation errors
                      </span>
                    )}
                  </div>

                  {importPreview.errors.map((err, i) => (
                    <p key={i} className="text-[11px] text-danger">• {err}</p>
                  ))}

                  {importPreview.sample.length > 0 && (
                    <div className="pt-2 border-t border-border">
                      <span className="text-[10px] font-mono text-muted-subtle uppercase">First row preview:</span>
                      <pre className="text-[11px] text-accent-muted font-mono mt-1 overflow-x-auto">
                        {JSON.stringify(importPreview.sample[0])}
                      </pre>
                    </div>
                  )}
                </div>
              )}

              {importSuccessMessage && (
                <div className="p-3 rounded-lg bg-success-surface/40 border border-success-border-muted text-success-muted flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                  <span>{importSuccessMessage}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsImportOpen(false)}
                  disabled={isImporting}
                  className="px-4 py-2 rounded-lg bg-control hover:bg-control-hover text-xs text-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!accountInitials(currentUser.first_name, currentUser.last_name) || !importReason.trim() || !importText || !importPreview || importPreview.validCount === 0 || isImporting}
                  onClick={handleConfirmImport}
                  className="px-4 py-2 rounded-lg bg-accent-action hover:bg-accent-action-hover disabled:opacity-50 text-xs font-semibold text-on-accent transition"
                >
                  {isImporting ? 'Importing...' : 'Confirm & Process Import'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
