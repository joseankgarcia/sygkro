import React, { useState, useMemo, useEffect } from 'react';
import {
  Package,
  Plus,
  Filter,
  Download,
  Upload,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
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
import { WorkspaceDialog } from '@/components/layout/WorkspaceDialog';
import { positionKey, resolveProduct } from '@/lib/supabase/inventoryPersistence';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { Product, StockStatus, ProductStatus, MovementType } from '@/types/inventory';

interface InventoryListPageProps {
  initialFilter?: string;
  onNavigate: (route: string) => void;
}

export const InventoryListPage: React.FC<InventoryListPageProps> = ({
  initialFilter,
  onNavigate,
}) => {
  const {
    products,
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
  const [movementQty, setMovementQty] = useState<number>(10);
  const [movementReason, setMovementReason] = useState('');
  const [movementRef, setMovementRef] = useState('');
  const [movementError, setMovementError] = useState<string | null>(null);
  const [isSavingMovement, setIsSavingMovement] = useState(false);

  // CSV Import Modal state
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<{
    totalRows: number;
    validCount: number;
    errors: string[];
    sample: any[];
  } | null>(null);
  const [importSuccessMessage, setImportSuccessMessage] = useState<string | null>(null);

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

  const renderSortHeader = (field: typeof sortField, label: string, alignRight = false, className?: string) => {
    const direction = sortField === field ? (sortAsc ? 'ascending' : 'descending') : undefined;
    const SortIcon = direction === 'ascending' ? ArrowUp : direction === 'descending' ? ArrowDown : ArrowUpDown;

    return (
      <th scope="col" aria-sort={direction} className={className}>
        <button
          type="button"
          onClick={() => handleSort(field)}
          className={`flex min-h-10 w-full items-center gap-1 whitespace-nowrap px-3 py-2 hover:text-primary cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${alignRight ? 'justify-end text-right' : 'text-left'}`}
        >
          <span>{label}</span>
          <SortIcon aria-hidden="true" className={`w-3 h-3 shrink-0 ${direction ? 'text-primary' : 'text-muted-subtle'}`} />
        </button>
      </th>
    );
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
    if (!quickStockProduct) return;
    setMovementError(null);
    setIsSavingMovement(true);

    const res = await recordMovement({
      product_id: quickStockProduct.id,
      location_id: quickStockProduct.location_id!,
      uom_id: quickStockProduct.uom_id!,
      movement_type: movementType,
      quantity: movementQty,
      reason: movementReason || `${movementType.replace('_', ' ')} recorded via quick inventory modal`,
      reference: movementRef || undefined,
    });

    if (res.success) {
      if (res.warning) alert(res.warning);
      setQuickStockProduct(null);
      setMovementReason('');
      setMovementRef('');
    } else {
      setMovementError(res.error || 'Failed to record movement');
    }
    setIsSavingMovement(false);
  };

  // CSV Import handlers
  const handleCSVUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setImportText(text);
      analyzeCSV(text);
    };
    reader.readAsText(file);
  };

  const analyzeCSV = (text: string) => {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      setImportPreview({
        totalRows: 0,
        validCount: 0,
        errors: ['CSV file is empty or missing data rows.'],
        sample: [],
      });
      return;
    }

    const headers = lines[0].toLowerCase().split(',').map((h) => h.trim().replace(/"/g, ''));
    const hasSKU = headers.some((h) => h.includes('sku'));
    const hasName = headers.some((h) => h.includes('name'));

    const errs: string[] = [];
    if (!hasSKU) errs.push('Missing "SKU" header.');
    if (!hasName) errs.push('Missing "Product Name" header.');

    const sampleRows = lines.slice(1, 4).map((line) => line.split(',').map((c) => c.replace(/"/g, '').trim()));

    setImportPreview({
      totalRows: lines.length - 1,
      validCount: errs.length === 0 ? lines.length - 1 : 0,
      errors: errs,
      sample: sampleRows,
    });
  };

  const handleConfirmImport = () => {
    if (!importText) return;
    const result = importFromCSV(importText);
    if (result.success) {
      setImportSuccessMessage(`Successfully imported ${result.importedCount} products into inventory!`);
      setTimeout(() => {
        setIsImportOpen(false);
        setImportSuccessMessage(null);
        setImportText('');
        setImportPreview(null);
      }, 1500);
    } else {
      setImportPreview((prev) => (prev ? { ...prev, errors: result.errors } : null));
    }
  };

  const downloadSampleTemplate = () => {
    const sampleCSV = `SKU,Product Name,Barcode,Category,Quantity,Cost,Selling Price
LAP-SAMPLE-01,Dell Latitude 5540,0884116499991,Laptops & Workstations,15,950.00,1299.00
MON-SAMPLE-02,HP E27 G5 FHD Monitor,0196786012345,Monitors & Displays,20,180.00,249.00
PER-SAMPLE-03,Anker 65W GaN Charger,0194644012399,Cables & Adapters,50,22.00,39.99`;

    const blob = new Blob([sampleCSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sygkro_inventory_import_template.csv';
    link.click();
  };

  return (
    <div className="min-w-0 space-y-4">
      {/* Header & Main Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 border-b border-border pb-3">
        <div>
          <h1 className="app-page-title">
            Inventory Management
          </h1>
          <p className="app-page-description">
            {filteredProducts.length} of {products.length} catalog items match current view
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Export CSV */}
          <button
            onClick={() => exportToCSV(filteredProducts)}
            className="app-button-secondary"
          >
            <Download className="w-3.5 h-3.5 text-accent" />
            <span>Export CSV</span>
          </button>

          {/* Import CSV */}
          {hasPermission('products.write') && (
            <button
              onClick={(event) => {
                event.currentTarget.focus();
                setIsImportOpen(true);
              }}
              className="app-button-secondary"
            >
              <Upload className="w-3.5 h-3.5 text-accent" />
              <span>Import CSV</span>
            </button>
          )}

          {/* Add Product button */}
          {hasPermission('products.write') && (
            <button
              onClick={() => onNavigate('/dashboard/inventory/new')}
              className="app-button-primary"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar Controls */}
      <div className="app-panel space-y-3 p-3 sm:p-4">
        <div className="flex flex-col xl:flex-row gap-3">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search inventory"
              placeholder="Search inventory"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="app-field w-full pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button
                aria-label="Clear inventory search"
                onClick={() => {
                  setSearch('');
                  setCurrentPage(1);
                }}
                className="absolute right-1 top-1/2 -translate-y-1/2 grid size-8 place-items-center rounded-md text-muted hover:text-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Stock Status Pills */}
          <div role="group" aria-label="Stock availability" className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-md border border-border bg-panel-inset p-1 text-xs">
            <button
              onClick={() => {
                setStockStatus('all');
                setCurrentPage(1);
              }}
              aria-pressed={stockStatus === 'all'}
              className={`min-h-8 whitespace-nowrap rounded-sm px-2.5 font-medium transition-colors cursor-pointer ${
                stockStatus === 'all' ? 'bg-card text-primary shadow-xs' : 'text-muted hover:bg-card-hover hover:text-primary'
              }`}
            >
              All Stock
            </button>
            <button
              onClick={() => {
                setStockStatus('in_stock');
                setCurrentPage(1);
              }}
              aria-pressed={stockStatus === 'in_stock'}
              className={`min-h-8 whitespace-nowrap rounded-sm px-2.5 font-medium transition-colors cursor-pointer ${
                stockStatus === 'in_stock' ? 'bg-card text-primary shadow-xs' : 'text-muted hover:bg-card-hover hover:text-primary'
              }`}
            >
              In Stock
            </button>
            <button
              onClick={() => {
                setStockStatus('low_stock');
                setCurrentPage(1);
              }}
              aria-pressed={stockStatus === 'low_stock'}
              className={`min-h-8 whitespace-nowrap rounded-sm px-2.5 font-medium transition-colors cursor-pointer ${
                stockStatus === 'low_stock' ? 'bg-card text-primary shadow-xs' : 'text-muted hover:bg-card-hover hover:text-primary'
              }`}
            >
              Low Stock
            </button>
            <button
              onClick={() => {
                setStockStatus('out_of_stock');
                setCurrentPage(1);
              }}
              aria-pressed={stockStatus === 'out_of_stock'}
              className={`min-h-8 whitespace-nowrap rounded-sm px-2.5 font-medium transition-colors cursor-pointer ${
                stockStatus === 'out_of_stock' ? 'bg-card text-primary shadow-xs' : 'text-muted hover:bg-card-hover hover:text-primary'
              }`}
            >
              Out of Stock
            </button>
          </div>
        </div>

        {/* Dropdown Filters row */}
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 border-t border-border pt-3 text-xs">
          {/* Category */}
          <label className="grid min-w-0 gap-1 font-medium text-secondary">
            <span>Category</span>
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="app-field min-w-0 w-full"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>

          {/* Supplier */}
          <label className="grid min-w-0 gap-1 font-medium text-secondary">
            <span>Supplier</span>
            <select
              value={selectedSupplier}
              onChange={(e) => {
                setSelectedSupplier(e.target.value);
                setCurrentPage(1);
              }}
              className="app-field min-w-0 w-full"
            >
              <option value="all">All Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>

          {/* Location */}
          <label className="grid min-w-0 gap-1 font-medium text-secondary">
            <span>Warehouse</span>
            <select
              value={selectedLocation}
              onChange={(e) => {
                setSelectedLocation(e.target.value);
                setCurrentPage(1);
              }}
              className="app-field min-w-0 w-full"
            >
              <option value="all">All Warehouses</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.code} - {l.name}</option>
              ))}
            </select>
          </label>

          {/* Status */}
          <label className="grid min-w-0 gap-1 font-medium text-secondary">
            <span>Lifecycle status</span>
            <select
              value={productStatus}
              onChange={(e) => {
                setProductStatus(e.target.value as any);
                setCurrentPage(1);
              }}
              className="app-field min-w-0 w-full"
            >
              <option value="active">Active Products</option>
              <option value="archived">Archived Products</option>
              <option value="all">All Statuses</option>
            </select>
          </label>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-accent-border-muted bg-accent-surface/40 p-3 text-xs">
          <div className="flex items-center gap-2 text-accent-subtle">
            <CheckSquare className="w-4 h-4 text-accent" />
            <span>{selectedIds.length} item(s) selected</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
      <div className="app-panel min-w-0 overflow-hidden">
        {!isLoaded ? (
          <p className="p-8 text-center text-muted" role="status">Loading inventory...</p>
        ) : inventoryError ? (
          <div className="p-8 text-center">
            <p role="alert" className="wrap-anywhere text-danger">{inventoryError}</p>
            <button type="button" onClick={() => void reloadInventory()} className="app-button-secondary mt-3">Retry</button>
          </div>
        ) : paginatedProducts.length === 0 ? (
          <div className="p-8 text-center text-muted">
            <Package aria-hidden="true" className="mx-auto mb-2 size-8 text-muted-subtle" />
            <p className="font-medium text-primary">{products.length ? 'No inventory products match criteria' : 'No inventory is visible to your account'}</p>
            <p className="mt-1 text-sm">{products.length ? 'Try broadening your search or resetting filters.' : 'If stock is expected, ask an administrator to verify your active user role and inventory read permissions.'}</p>
          </div>
        ) : (
          <>
            <div className="app-scroll-region" role="region" aria-label="Inventory table" tabIndex={0}>
              <table className="app-table w-full min-w-[54rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-panel-inset text-muted text-xs select-none">
                    <th className="w-10 px-2 py-1 text-center">
                      <button
                        type="button"
                        onClick={toggleSelectAll}
                        aria-label="Select all inventory on this page"
                        aria-pressed={selectedIds.length === paginatedProducts.length && paginatedProducts.length > 0}
                        className="grid size-8 place-items-center rounded-md text-muted hover:bg-card-hover hover:text-primary cursor-pointer"
                      >
                        {selectedIds.length === paginatedProducts.length && paginatedProducts.length > 0 ? (
                          <CheckSquare className="w-4 h-4 text-accent" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </th>
                    {renderSortHeader('name', 'Product', false, 'min-w-32 sm:min-w-52')}
                    {renderSortHeader('quantity', 'On Hand', true)}
                    <th scope="col" className="px-3 py-2 text-center">Stock Health</th>
                    <th scope="col" className="px-3 py-2 text-right">Actions</th>
                    {renderSortHeader('sku', 'SKU / Barcode')}
                    <th scope="col" className="px-3 py-2">Category</th>
                    <th scope="col" className="px-3 py-2">Location</th>
                    {renderSortHeader('cost', 'Cost', true)}
                    {renderSortHeader('value', 'Total Value', true)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {paginatedProducts.map((p) => {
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
                          <td className="px-2 py-1 text-center">
                            <button
                              type="button"
                              onClick={() => toggleSelectOne(positionKey(p))}
                              aria-label={`Select ${p.name}${loc ? ` at ${loc.name || loc.code}` : ''}`}
                              aria-pressed={isSelected}
                              className="grid size-8 place-items-center rounded-md text-muted hover:bg-card-hover hover:text-primary cursor-pointer"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-accent" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          </td>

                          <th scope="row" className="w-36 max-w-56 px-3 py-2 text-left sm:w-56 font-normal">
                            <button
                              type="button"
                              onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
                              className="block max-w-full rounded-sm text-left font-semibold text-primary wrap-anywhere hover:text-accent-hover hover:underline cursor-pointer"
                            >
                              {p.name}
                            </button>
                            <div className="mt-0.5 wrap-anywhere text-xs text-muted sm:hidden">
                              {[p.sku, loc?.name || loc?.code].filter(Boolean).join(' · ')}
                            </div>
                            {p.notes && <div className="mt-0.5 truncate text-xs text-muted">{p.notes}</div>}
                          </th>

                          {/* Quantity */}
                          <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums font-semibold text-primary">
                            {p.quantity.toLocaleString()}{' '}
                            <span className="text-xs text-muted font-normal">
                              {p.unit}
                            </span>
                          </td>

                          {/* Stock Health badge */}
                          <td className="whitespace-nowrap px-3 py-2 text-center">
                            {isOut ? (
                              <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium bg-danger-fill/15 text-danger-muted border border-danger-border/30">
                                Out of Stock
                              </span>
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium bg-warning-fill/15 text-warning-muted border border-warning-border/30">
                                Low Stock (≤{p.reorder_level})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium bg-success-fill/15 text-success-muted border border-success-border/30">
                                In Stock
                              </span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="whitespace-nowrap px-2 py-1 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {/* Quick Adjust Button */}
                              {(hasPermission('inventory.receive') || hasPermission('inventory.issue') || hasPermission('inventory.count')) && (
                                <button
                                  onClick={(event) => {
                                    event.currentTarget.focus();
                                    setQuickStockProduct(p);
                                    setMovementType('stock_in');
                                    setMovementQty(p.reorder_quantity || 10);
                                  }}
                                  title="Stock In / Out / Adjust"
                                  aria-label={`Adjust stock for ${p.name}`}
                                  className="grid size-8 place-items-center rounded-md text-accent hover:text-primary hover:bg-card-hover transition-colors cursor-pointer"
                                >
                                  <ArrowDownUp className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* View details */}
                              <button
                                onClick={() => onNavigate(`/dashboard/inventory/${positionKey(p)}`)}
                                title="View Product Details"
                                aria-label={`View details for ${p.name}`}
                                className="grid size-8 place-items-center rounded-md text-muted hover:text-primary hover:bg-card-hover transition-colors cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 tabular-nums text-secondary">
                            {p.sku}
                            {p.barcode && <span className="block text-xs text-muted">{p.barcode}</span>}
                          </td>
                          <td className="px-3 py-2 text-secondary">{cat?.name || '—'}</td>
                          <td className="px-3 py-2 text-secondary">{loc?.name || loc?.code || '—'}</td>

                          {/* Cost */}
                          <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-secondary">
                            ${p.cost.toFixed(2)}
                          </td>

                          {/* Total Value */}
                          <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums font-semibold text-primary-soft">
                            ${totalVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>

                        </tr>
                      );
                  })}
                </tbody>
              </table>
            </div>

            <p className="border-t border-border px-3 py-2 text-xs text-muted xl:hidden">Scroll the table to see more columns.</p>
          </>
        )}

        {/* Table Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2 text-xs tabular-nums text-muted">
          <div className="flex items-center gap-2">
            <span>Show</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              aria-label="Rows per page"
              className="app-field w-auto px-2"
            >
              <option value={10}>10 rows</option>
              <option value={25}>25 rows</option>
              <option value={50}>50 rows</option>
            </select>
            <span>per page</span>
          </div>

          <div className="flex items-center gap-3">
            <span>
              Page {currentPage} of {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                aria-label="Previous page"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="grid size-8 place-items-center rounded-md border border-border text-secondary hover:bg-card-hover disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                aria-label="Next page"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="grid size-8 place-items-center rounded-md border border-border text-secondary hover:bg-card-hover disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Stock Movement Modal */}
      {quickStockProduct && (
        <WorkspaceDialog className="max-w-xl" titleId="inventory-stock-transaction" onClose={() => setQuickStockProduct(null)}>
          <div className="min-w-0 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 id="inventory-stock-transaction" className="app-section-title">Record Stock Transaction</h2>
                <p className="text-xs text-accent font-mono mt-0.5">{quickStockProduct.sku} • {quickStockProduct.name}</p>
              </div>
              <button
                onClick={() => setQuickStockProduct(null)}
                type="button"
                aria-label="Close dialog"
                className="app-icon-button"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteQuickStock} className="mt-4 space-y-4">
              <div>
                <label htmlFor="inventory-movement-type" className="block text-xs font-medium text-secondary mb-1">Transaction Type</label>
                <select
                  id="inventory-movement-type"
                  value={movementType}
                  onChange={(e) => setMovementType(e.target.value as MovementType)}
                  className="app-field w-full"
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
                <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                  <label htmlFor="inventory-movement-quantity" className="text-xs font-medium text-secondary">
                    {movementType === 'adjustment' ? 'Physical Count Quantity' : 'Quantity Units'}
                  </label>
                  <span className="text-[11px] text-muted">Current on hand: {quickStockProduct.quantity} {quickStockProduct.unit}</span>
                </div>
                <input
                  id="inventory-movement-quantity"
                  type="number"
                  min={movementType === 'adjustment' ? 0 : 0.5}
                  step="0.5"
                  value={movementQty}
                  onChange={(e) => setMovementQty(Number(e.target.value))}
                  className="app-field w-full"
                  required
                />
              </div>

              <div>
                <label htmlFor="inventory-movement-reason" className="block text-xs font-medium text-secondary mb-1">Reason / Notes</label>
                <input
                  id="inventory-movement-reason"
                  type="text"
                  placeholder="e.g. PO #2026-44, Sales dispatch, Cycle count"
                  value={movementReason}
                  onChange={(e) => setMovementReason(e.target.value)}
                  className="app-field w-full"
                  required
                />
              </div>

              <div>
                <label htmlFor="inventory-movement-reference" className="block text-xs font-medium text-secondary mb-1">Reference Code (Optional)</label>
                <input
                  id="inventory-movement-reference"
                  type="text"
                  placeholder="e.g. PO-8902 or REQ-99"
                  value={movementRef}
                  onChange={(e) => setMovementRef(e.target.value)}
                  className="app-field w-full"
                />
              </div>

              {movementError && (
                <div role="alert" className="p-2.5 rounded-md bg-danger-surface/40 border border-danger-border-subtle/60 text-xs text-danger-muted flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                  <span>{movementError}</span>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => setQuickStockProduct(null)}
                  className="app-button-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingMovement}
                  className="app-button-primary"
                >
                  {isSavingMovement ? 'Saving...' : 'Commit Ledger Movement'}
                </button>
              </div>
            </form>
          </div>
        </WorkspaceDialog>
      )}

      {/* CSV Import Modal */}
      {isImportOpen && (
        <WorkspaceDialog className="max-w-xl" titleId="inventory-csv-import" onClose={() => setIsImportOpen(false)}>
          <div className="min-w-0 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-accent" />
                <h2 id="inventory-csv-import" className="app-section-title">Import Inventory from CSV</h2>
              </div>
              <button
                onClick={() => setIsImportOpen(false)}
                type="button"
                aria-label="Close dialog"
                className="app-icon-button"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <p className="text-secondary">
                Bulk upload products using standard comma-separated values. Columns will be validated before database insertion.
              </p>

              {/* Download template */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-panel-inset p-3">
                <div>
                  <span className="font-semibold text-primary block">Standard Template</span>
                  <span className="text-muted text-[11px]">Includes SKU, Name, Barcode, Quantity, Cost</span>
                </div>
                <button
                  type="button"
                  onClick={downloadSampleTemplate}
                  className="app-button-secondary"
                >
                  Download Sample CSV
                </button>
              </div>

              {/* File upload trigger */}
              <div className="rounded-md border border-dashed border-border-strong p-4 text-center focus-within:border-focus">
                <Upload className="w-8 h-8 text-muted-subtle mx-auto mb-2" />
                <label className="block cursor-pointer rounded-sm font-medium text-accent-muted hover:underline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus">
                  Select CSV File from Device
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleCSVUpload}
                    className="sr-only"
                  />
                </label>
                <span className="text-[11px] text-muted mt-1 block">UTF-8 encoded .csv files</span>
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
                <div role="status" className="p-3 rounded-md bg-success-surface/40 border border-success-border-muted text-success-muted flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                  <span>{importSuccessMessage}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsImportOpen(false)}
                  className="app-button-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!importPreview || importPreview.validCount === 0}
                  onClick={handleConfirmImport}
                  className="app-button-primary"
                >
                  Confirm & Process Import
                </button>
              </div>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
};
