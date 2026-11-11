import React, { useState } from 'react';
import { MapPin, Plus, Edit, Trash2, X, AlertCircle } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface LocationsPageProps {
  onNavigate: (route: string) => void;
}

export const LocationsPage: React.FC<LocationsPageProps> = ({ onNavigate }) => {
  const { locations, products, addLocation, updateLocation, deleteLocation, currentUser } =
    useInventoryStore();

  const [isSaving, setIsSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleOpenNew = () => {
    setEditingId(null);
    setName('');
    setCode('');
    setAddress('');
    setError(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (l: any) => {
    setEditingId(l.id);
    setName(l.name);
    setCode(l.code);
    setAddress(l.address || '');
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!name.trim() || !code.trim()) {
      setError('Facility name and code are required.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const result = editingId
        ? await updateLocation(editingId, { name: name.trim(), code: code.trim().toUpperCase(), address: address.trim() })
        : await addLocation({ name: name.trim(), code: code.trim().toUpperCase(), address: address.trim() });
      if (!result.success) { setError(result.error || 'Unable to save.'); return; }
      if (result.warning) alert(result.warning);
      setModalOpen(false);
    } finally { setIsSaving(false); }
  };

  const handleDelete = async (id: string, name: string) => {
    if (isSaving) return;
    const count = products.filter((p) => p.location_id === id && p.quantity > 0).length;
    if (count > 0) {
      alert(`Cannot delete facility "${name}" because it currently holds inventory for ${count} product(s). Transfer the products first.`);
      return;
    }
    if (confirm(`Delete warehouse facility "${name}"?`)) {
      setIsSaving(true);
      try {
        const result = await deleteLocation(id);
        if (!result.success) alert(result.error || 'Unable to delete.');
        if (result.warning) alert(result.warning);
      } finally { setIsSaving(false); }
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
            Warehouse & Storage Locations
          </h1>
          <p className="text-muted mt-0.5">
            Physical distribution hubs, logistics centers, and localized storage zones
          </p>
        </div>

        {(currentUser.role !== 'viewer' && currentUser.role !== 'guest') && (
          <button
            onClick={handleOpenNew}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-action hover:bg-accent-action-hover text-on-accent font-medium transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Warehouse Facility</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {locations.map((loc) => {
          const locProducts = products.filter((p) => p.location_id === loc.id);
          const totalUnits = locProducts.reduce((sum, p) => sum + p.quantity, 0);
          const totalValuation = locProducts.reduce((sum, p) => sum + p.quantity * p.cost, 0);

          return (
            <div
              key={loc.id}
              className="p-5 rounded-xl bg-card border border-border flex flex-col justify-between hover:border-border-strong transition"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-location-fill/10 text-location border border-location-border/20 font-bold">
                      {loc.code}
                    </span>
                    <span className="font-bold text-primary text-sm">{loc.name}</span>
                  </div>
                  {(currentUser.role !== 'viewer' && currentUser.role !== 'guest') && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleOpenEdit(loc)}
                        className="p-1 text-muted hover:text-primary"
                        title="Edit location"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(loc.id, loc.name)}
                        className="p-1 text-muted hover:text-danger"
                        title="Delete location"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-start gap-1.5 text-muted">
                  <MapPin className="w-3.5 h-3.5 text-muted-subtle shrink-0 mt-0.5" />
                  <span>{loc.address || 'Address on record with operations'}</span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-border/80 flex items-center justify-between text-[11px]">
                <div>
                  <span className="text-metric-label">SKUs: </span>
                  <span className="font-semibold text-primary font-mono">{locProducts.length}</span>
                  <span className="text-muted-subtle mx-1.5">•</span>
                  <span className="text-metric-label">Value: </span>
                  <span className="font-semibold text-primary font-mono">
                    ${totalValuation.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <button
                  onClick={() => onNavigate(`/dashboard/inventory?location=${loc.id}`)}
                  className="text-accent hover:underline font-medium"
                >
                  View SKUs
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-card border border-border p-5 shadow-2xl text-secondary-strong">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-semibold text-primary">
                {editingId ? 'Edit Warehouse Location' : 'Register New Warehouse'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-muted hover:text-primary p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block font-medium text-secondary mb-1">Facility Name</label>
                <input
                  type="text"
                  placeholder="e.g. Austin Logistics Hub"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-secondary mb-1">Facility Code (Uppercase)</label>
                <input
                  type="text"
                  placeholder="e.g. ATX-01"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control font-mono"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-secondary mb-1">Address / Dock Door</label>
                <input
                  type="text"
                  placeholder="e.g. 100 Industrial Parkway, Austin, TX"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-danger-surface/40 border border-danger-border-subtle/60 text-danger-muted flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-control text-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-lg bg-accent-action hover:bg-accent-action-hover font-semibold text-on-accent"
                >
                  Save Warehouse
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
