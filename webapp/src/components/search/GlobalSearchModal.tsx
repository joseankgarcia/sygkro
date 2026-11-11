import { positionKey } from '@/lib/supabase/inventoryPersistence';
import React, { useState, useEffect, useMemo } from 'react';
import { Search, Package, Layers, Truck, MapPin, ArrowRight, X, Sparkles } from 'lucide-react';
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

  useEffect(() => {
    if (isOpen) {
      setQuery('');
    }
  }, [isOpen]);

  // Global keydown listener for Esc
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-150">
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-slate-800 gap-3">
          <Search className="w-5 h-5 text-slate-400 shrink-0" />
          <input
            autoFocus
            type="text"
            placeholder="Search products by SKU, name, barcode, supplier, or location..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-white placeholder-slate-500 text-sm sm:text-base focus:outline-hidden"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="text-slate-400 hover:text-white p-1 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono text-slate-400 bg-slate-800 border border-slate-700 rounded">
            ESC
          </kbd>
        </div>

        {/* Results Container */}
        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-5">
          {searchResults.isRecent && (
            <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider px-2">
              Recent & Highlighted Items
            </div>
          )}

          {totalMatches === 0 && (
            <div className="text-center py-10">
              <Package className="w-10 h-10 text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-300">No matching items found</p>
              <p className="text-xs text-slate-500 mt-1">Try searching by partial SKU, brand name, or category.</p>
            </div>
          )}

          {/* Products Group */}
          {searchResults.products.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-400 px-2 mb-2">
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
                    className="w-full flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-800/80 transition text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-md bg-slate-800 flex items-center justify-center font-mono text-xs font-bold text-cyan-400 group-hover:bg-cyan-950 group-hover:text-cyan-300">
                        {p.sku.slice(0, 3)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-medium text-cyan-300">{p.sku}</span>
                          <span className="text-xs font-medium text-slate-100">{p.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                          <span>Qty: {p.quantity} {p.unit}</span>
                          <span>•</span>
                          <span>${p.cost.toFixed(2)} cost</span>
                          {p.barcode && <span>• Barcode: {p.barcode}</span>}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition" />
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
                    className="flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-800/80 transition text-left group cursor-pointer border border-transparent hover:border-slate-700"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-200">{c.name}</p>
                      <p className="text-[11px] text-slate-400 truncate max-w-[200px]">{c.description || 'Category'}</p>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400 transition" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Suppliers & Locations Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {searchResults.suppliers.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-400 px-2 mb-2">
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
                      className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-slate-800/80 transition text-left group cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-medium text-slate-200">{s.name}</p>
                        <p className="text-[11px] text-slate-400">{s.contact_name || s.email}</p>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-purple-400 transition" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {searchResults.locations.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-400 px-2 mb-2">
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
                      className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-slate-800/80 transition text-left group cursor-pointer"
                    >
                      <div>
                        <span className="text-xs font-mono font-semibold text-amber-300 mr-2">{l.code}</span>
                        <span className="text-xs font-medium text-slate-200">{l.name}</span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-400 transition" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-950/80 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-3">
            <span>Press <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded font-mono text-[10px]">ESC</kbd> to close</span>
            <span>•</span>
            <span>Click any item to inspect</span>
          </div>
          <span className="text-cyan-400 font-medium">{products.length} Total Inventory Records</span>
        </div>
      </div>
    </div>
  );
};
