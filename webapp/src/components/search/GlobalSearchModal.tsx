import { positionKey } from '@/lib/supabase/inventoryPersistence';
import React, { useState, useLayoutEffect, useMemo, useRef } from 'react';
import { Search, Package, Layers, Truck, MapPin, ArrowRight, X } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (route: string) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
}) => {
  const { products, categories, suppliers, locations } = useInventoryStore();
  const [query, setQuery] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (!isOpen || !dialogRef.current) return;

    const dialog = dialogRef.current;
    setQuery('');
    dialog.showModal();
    inputRef.current?.focus();
    return () => {
      dialog.close();
      if (document.activeElement === document.body) {
        dialog.parentElement?.querySelector<HTMLButtonElement>('[data-global-search-trigger]')?.focus();
      }
    };
  }, [isOpen]);

  // Grouped search calculation
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        products: products.slice(0, 4),
        categories: categories.slice(0, 3),
        suppliers: suppliers.slice(0, 3),
        locations: locations.slice(0, 3),
        isRecent: true,
      };
    }

    const matchedProducts = products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q)) ||
        (p.notes && p.notes.toLowerCase().includes(q))
    );

    const matchedCategories = categories.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.description && c.description.toLowerCase().includes(q))
    );

    const matchedSuppliers = suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.contact_name && s.contact_name.toLowerCase().includes(q)) ||
        (s.email && s.email.toLowerCase().includes(q))
    );

    const matchedLocations = locations.filter(
      (l) => l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q)
    );

    return {
      products: matchedProducts.slice(0, 6),
      categories: matchedCategories.slice(0, 4),
      suppliers: matchedSuppliers.slice(0, 4),
      locations: matchedLocations.slice(0, 4),
      isRecent: false,
    };
  }, [query, products, categories, suppliers, locations]);

  const totalMatches =
    searchResults.products.length +
    searchResults.categories.length +
    searchResults.suppliers.length +
    searchResults.locations.length;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Global search"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;

        const controls = event.currentTarget.querySelectorAll<HTMLElement>('input, button');
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}
      className="app-dialog app-panel fixed inset-x-0 bottom-auto top-14 mx-auto max-h-[calc(100dvh-4.5rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto overscroll-contain shadow-xl backdrop:bg-black/65 sm:top-20 sm:max-h-[calc(100dvh-6rem)]"
    >
      <div className="text-primary">
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-border gap-3">
          <Search className="w-5 h-5 text-muted shrink-0" />
          <input
            ref={inputRef}
            aria-label="Search inventory"
            type="text"
            placeholder="Search products by SKU, name, barcode, supplier, or location..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-white placeholder:text-muted-subtle min-w-0 text-base sm:text-sm"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="text-muted hover:text-primary p-1 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            aria-label="Close search"
            onClick={onClose}
            className="shrink-0 rounded border border-border-strong bg-control p-1 text-muted hover:text-primary"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        {/* Results Container */}
        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-5">
          {searchResults.isRecent && (
            <div className="text-[11px] font-medium text-muted uppercase tracking-wider px-2">
              Recent & Highlighted Items
            </div>
          )}

          {totalMatches === 0 && (
            <div className="text-center py-10">
              <Package className="w-10 h-10 text-muted-subtle mx-auto mb-2" />
              <p className="text-sm font-medium text-secondary">No matching items found</p>
              <p className="text-xs text-muted-subtle mt-1">Try searching by partial SKU, brand name, or category.</p>
            </div>
          )}

          {/* Products Group */}
          {searchResults.products.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-accent px-2 mb-2">
                <Package className="w-3.5 h-3.5" />
                <span>Products ({searchResults.products.length})</span>
              </div>
              <div className="space-y-1">
                {searchResults.products.map((p) => (
                  <button
                    key={positionKey(p)}
                    onClick={() => {
                      onNavigate(`/dashboard/inventory/${positionKey(p)}`);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between p-2.5 rounded-md hover:bg-control-hover transition text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-md bg-control flex items-center justify-center font-mono text-xs font-bold text-accent group-hover:bg-accent-surface group-hover:text-accent-muted">
                        {p.sku.slice(0, 3)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-medium text-accent-muted">{p.sku}</span>
                          <span className="text-xs font-medium text-primary">{p.name}</span>
                        </div>
                        <div className="text-[11px] text-muted flex items-center gap-2 mt-0.5">
                          <span>Qty: {p.quantity} {p.unit}</span>
                          <span>•</span>
                          <span>${p.cost.toFixed(2)} cost</span>
                          {p.barcode && <span>• Barcode: {p.barcode}</span>}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted-subtle group-hover:text-accent group-hover:translate-x-0.5 transition" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Categories Group */}
          {searchResults.categories.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 px-2 mb-2">
                <Layers className="w-3.5 h-3.5" />
                <span>Categories</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {searchResults.categories.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      onNavigate(`/dashboard/categories`);
                      onClose();
                    }}
                    className="flex items-center justify-between p-2.5 rounded-md hover:bg-control-hover transition text-left group cursor-pointer border border-transparent hover:border-border-strong"
                  >
                    <div>
                      <p className="text-xs font-semibold text-secondary-strong">{c.name}</p>
                      <p className="text-[11px] text-muted truncate max-w-[200px]">{c.description || 'Category'}</p>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-muted-subtle group-hover:text-emerald-400 transition" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Suppliers & Locations Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {searchResults.suppliers.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-supplier px-2 mb-2">
                  <Truck className="w-3.5 h-3.5" />
                  <span>Suppliers</span>
                </div>
                <div className="space-y-1">
                  {searchResults.suppliers.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        onNavigate('/dashboard/suppliers');
                        onClose();
                      }}
                      className="w-full flex items-center justify-between p-2 rounded-md hover:bg-control-hover transition text-left group cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-medium text-secondary-strong">{s.name}</p>
                        <p className="text-[11px] text-muted">{s.contact_name || s.email}</p>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-muted-subtle group-hover:text-supplier transition" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {searchResults.locations.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-location px-2 mb-2">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Locations</span>
                </div>
                <div className="space-y-1">
                  {searchResults.locations.map((l) => (
                    <button
                      key={l.id}
                      onClick={() => {
                        onNavigate('/dashboard/locations');
                        onClose();
                      }}
                      className="w-full flex items-center justify-between p-2 rounded-md hover:bg-control-hover transition text-left group cursor-pointer"
                    >
                      <div>
                        <span className="text-xs font-mono font-semibold text-location mr-2">{l.code}</span>
                        <span className="text-xs font-medium text-secondary-strong">{l.name}</span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-muted-subtle group-hover:text-location transition" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-panel-inset border-t border-border flex items-center justify-between text-[11px] text-muted">
          <div className="flex items-center gap-3">
            <span>Press <kbd className="px-1.5 py-0.5 bg-control border border-border-strong rounded font-mono text-[10px]">ESC</kbd> to close</span>
            <span>•</span>
            <span>Select an item to inspect</span>
          </div>
          <span className="text-accent font-medium">{products.length} Total Inventory Records</span>
        </div>
      </div>
    </dialog>
  );
};
