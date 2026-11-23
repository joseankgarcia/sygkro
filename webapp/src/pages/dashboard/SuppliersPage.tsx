import React, { useState } from 'react';
import { WorkspaceDialog } from '@/components/layout/WorkspaceDialog';
import { Truck, Plus, Mail, Phone, Globe, MapPin, Edit, Trash2, X, AlertCircle } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface SuppliersPageProps {
  onNavigate: (route: string) => void;
}

export const SuppliersPage: React.FC<SuppliersPageProps> = ({ onNavigate }) => {
  const { suppliers, products, addSupplier, updateSupplier, deleteSupplier, currentUser, hasPermission } =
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
          <h1 className="app-page-title">
            Suppliers & Vendors
          </h1>
          <p className="app-page-description">
            Procurement contacts, vendor catalogs, and replenishment leads
          </p>
        </div>

        {hasPermission('products.write') && (
          <button
            onClick={(event) => { event.currentTarget.focus(); handleOpenNew(); }}
            className="app-button-primary self-start"
          >
            <Plus className="w-4 h-4" />
            <span>Add Supplier</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {suppliers.map((s) => {
          const supplierProducts = products.filter((p) => p.supplier_id === s.id);

          return (
            <div
              key={s.id}
              className="app-panel min-w-0 p-4 flex flex-col justify-between sm:p-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-primary text-sm flex items-center gap-2">
                    <Truck className="w-4 h-4 text-supplier" />
                    {s.name}
                  </span>
                  {hasPermission('products.write') && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(event) => { event.currentTarget.focus(); handleOpenEdit(s); }}
                        className="app-icon-button"
                        aria-label="Edit supplier"
                        title="Edit supplier"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(s.id, s.name)}
                        className="app-icon-button hover:text-danger"
                        aria-label="Delete supplier"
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
                    <p className="flex items-center gap-1.5 text-muted">
                      <Mail className="w-3 h-3 text-accent shrink-0" />
                      <a href={`mailto:${s.email}`} className="min-w-0 break-all hover:underline">{s.email}</a>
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

              <div className="mt-4 pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2 text-xs">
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
        <WorkspaceDialog titleId="supplier-editor-title" onClose={() => setModalOpen(false)} className="max-w-md p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 id="supplier-editor-title" className="app-section-title">
              {editingId ? 'Edit Supplier' : 'Register New Supplier'}
            </h2>
            <button onClick={() => setModalOpen(false)} type="button" aria-label="Close editor" className="app-icon-button">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div>
              <label htmlFor="supplier-company-vendor-name" className="block font-medium text-secondary mb-1">Company / Vendor Name</label>
              <input
                id="supplier-company-vendor-name"
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="app-field w-full"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="supplier-contact-person" className="block font-medium text-secondary mb-1">Contact Person</label>
                <input
                  id="supplier-contact-person"
                  type="text"
                  value={formData.contact_name}
                  onChange={(e) => setFormData({ ...formData, contact_name: e.target.value })}
                  className="app-field w-full"
                />
              </div>
              <div>
                <label htmlFor="supplier-phone" className="block font-medium text-secondary mb-1">Phone</label>
                <input
                  id="supplier-phone"
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="app-field w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="supplier-email" className="block font-medium text-secondary mb-1">Email</label>
                <input
                  id="supplier-email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="app-field w-full"
                />
              </div>
              <div>
                <label htmlFor="supplier-website" className="block font-medium text-secondary mb-1">Website</label>
                <input
                  id="supplier-website"
                  type="text" inputMode="url"
                  placeholder="https://vendor.com"
                  value={formData.website}
                  onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                  className="app-field w-full"
                />
              </div>
            </div>

            <div>
              <label htmlFor="supplier-address-hub" className="block font-medium text-secondary mb-1">Address / Hub</label>
              <input
                id="supplier-address-hub"
                type="text"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="app-field w-full"
              />
            </div>

            {error && (
              <div role="alert" className="p-2.5 rounded-lg bg-danger-surface/40 border border-danger-border-subtle/60 text-danger-muted flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="app-button-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="app-button-primary"
              >
                Save Supplier
              </button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
    </div>
  );
};
