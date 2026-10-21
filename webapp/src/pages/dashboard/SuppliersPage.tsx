import React, { useState } from 'react';
import { Truck, Plus, Mail, Phone, Globe, MapPin, Edit, Trash2, X, AlertCircle } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface SuppliersPageProps {
  onNavigate: (route: string) => void;
}

export const SuppliersPage: React.FC<SuppliersPageProps> = ({ onNavigate }) => {
  const { suppliers, products, addSupplier, updateSupplier, deleteSupplier, currentUser } =
    useInventoryStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    contact_name: '',
    email: '',
    phone: '',
    address: '',
    website: '',
    notes: '',
  });
  const [error, setError] = useState<string | null>(null);

  const handleOpenNew = () => {
    setEditingId(null);
    setFormData({
      name: '',
      contact_name: '',
      email: '',
      phone: '',
      address: '',
      website: '',
      notes: '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (s: any) => {
    setEditingId(s.id);
    setFormData({
      name: s.name,
      contact_name: s.contact_name || '',
      email: s.email || '',
      phone: s.phone || '',
      address: s.address || '',
      website: s.website || '',
      notes: s.notes || '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setError('Supplier name is required.');
      return;
    }

    if (editingId) {
      updateSupplier(editingId, formData);
    } else {
      addSupplier(formData);
    }
    setModalOpen(false);
  };

  const handleDelete = (id: string, name: string) => {
    const count = products.filter((p) => p.supplier_id === id).length;
    if (count > 0) {
      alert(`Cannot delete vendor "${name}" because it supplies ${count} active catalog item(s). Reassign them first.`);
      return;
    }
    if (confirm(`Delete supplier "${name}"?`)) {
      deleteSupplier(id);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
            Suppliers & Vendors
          </h1>
          <p className="text-muted mt-0.5">
            Procurement contacts, vendor catalogs, and replenishment leads
          </p>
        </div>

        {(currentUser.role !== 'viewer' && currentUser.role !== 'guest') && (
          <button
            onClick={handleOpenNew}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-action hover:bg-accent-action-hover text-on-accent font-medium transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Supplier</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {suppliers.map((s) => {
          const supplierProducts = products.filter((p) => p.supplier_id === s.id);

          return (
            <div
              key={s.id}
              className="p-5 rounded-xl bg-card border border-border flex flex-col justify-between hover:border-border-strong transition"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-primary text-sm flex items-center gap-2">
                    <Truck className="w-4 h-4 text-supplier" />
                    {s.name}
                  </span>
                  {(currentUser.role !== 'viewer' && currentUser.role !== 'guest') && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleOpenEdit(s)}
                        className="p-1 text-muted hover:text-primary"
                        title="Edit supplier"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(s.id, s.name)}
                        className="p-1 text-muted hover:text-danger"
                        title="Delete supplier"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-3 space-y-1.5 text-secondary">
                  {s.contact_name && (
                    <p className="text-secondary-strong font-medium">Rep: {s.contact_name}</p>
                  )}
                  {s.email && (
                    <p className="flex items-center gap-1.5 text-muted truncate">
                      <Mail className="w-3 h-3 text-accent shrink-0" />
                      <a href={`mailto:${s.email}`} className="hover:underline">{s.email}</a>
                    </p>
                  )}
                  {s.phone && (
                    <p className="flex items-center gap-1.5 text-muted">
                      <Phone className="w-3 h-3 text-success shrink-0" />
                      <span>{s.phone}</span>
                    </p>
                  )}
                  {s.website && (
                    <p className="flex items-center gap-1.5 text-muted truncate">
                      <Globe className="w-3 h-3 text-info shrink-0" />
                      <a href={s.website} target="_blank" rel="noreferrer" className="text-accent hover:underline truncate">
                        {s.website.replace(/^https?:\/\//, '')}
                      </a>
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-border/80 flex items-center justify-between text-[11px]">
                <div>
                  <span className="text-metric-label">Supplying: </span>
                  <span className="font-semibold text-primary font-mono">{supplierProducts.length} SKUs</span>
                </div>
                <button
                  onClick={() => onNavigate(`/dashboard/inventory?supplier=${s.id}`)}
                  className="text-accent hover:underline font-medium"
                >
                  Filter Inventory
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-card border border-border p-5 shadow-2xl text-secondary-strong">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-semibold text-primary">
                {editingId ? 'Edit Supplier' : 'Register New Supplier'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-muted hover:text-primary p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block font-medium text-secondary mb-1">Company / Vendor Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-secondary mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={formData.contact_name}
                    onChange={(e) => setFormData({ ...formData, contact_name: e.target.value })}
                    className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control"
                  />
                </div>
                <div>
                  <label className="block font-medium text-secondary mb-1">Phone</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-secondary mb-1">Email</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control"
                  />
                </div>
                <div>
                  <label className="block font-medium text-secondary mb-1">Website</label>
                  <input
                    type="text"
                    placeholder="https://vendor.com"
                    value={formData.website}
                    onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                    className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-secondary mb-1">Address / Hub</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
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
                  className="px-4 py-2 rounded-lg bg-accent-action hover:bg-accent-action-hover font-semibold text-on-accent"
                >
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
