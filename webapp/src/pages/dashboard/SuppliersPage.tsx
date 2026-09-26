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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Suppliers & Vendors
          </h1>
          <p className="text-slate-400 mt-0.5">
            Procurement contacts, vendor catalogs, and replenishment leads
          </p>
        </div>

        {currentUser.role !== 'viewer' && (
          <button
            onClick={handleOpenNew}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium transition cursor-pointer"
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
              className="p-5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between hover:border-slate-700 transition"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-sm flex items-center gap-2">
                    <Truck className="w-4 h-4 text-purple-400" />
                    {s.name}
                  </span>
                  {currentUser.role !== 'viewer' && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleOpenEdit(s)}
                        className="p-1 text-slate-400 hover:text-white"
                        title="Edit supplier"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(s.id, s.name)}
                        className="p-1 text-slate-400 hover:text-red-400"
                        title="Delete supplier"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-3 space-y-1.5 text-slate-300">
                  {s.contact_name && (
                    <p className="text-slate-200 font-medium">Rep: {s.contact_name}</p>
                  )}
                  {s.email && (
                    <p className="flex items-center gap-1.5 text-slate-400 truncate">
                      <Mail className="w-3 h-3 text-cyan-400 shrink-0" />
                      <a href={`mailto:${s.email}`} className="hover:underline">{s.email}</a>
                    </p>
                  )}
                  {s.phone && (
                    <p className="flex items-center gap-1.5 text-slate-400">
                      <Phone className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span>{s.phone}</span>
                    </p>
                  )}
                  {s.website && (
                    <p className="flex items-center gap-1.5 text-slate-400 truncate">
                      <Globe className="w-3 h-3 text-blue-400 shrink-0" />
                      <a href={s.website} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline truncate">
                        {s.website.replace(/^https?:\/\//, '')}
                      </a>
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                <div>
                  <span className="text-slate-400">Supplying: </span>
                  <span className="font-semibold text-white font-mono">{supplierProducts.length} SKUs</span>
                </div>
                <button
                  onClick={() => onNavigate(`/dashboard/inventory?supplier=${s.id}`)}
                  className="text-cyan-400 hover:underline font-medium"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-2xl text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white">
                {editingId ? 'Edit Supplier' : 'Register New Supplier'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block font-medium text-slate-300 mb-1">Company / Vendor Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-300 mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={formData.contact_name}
                    onChange={(e) => setFormData({ ...formData, contact_name: e.target.value })}
                    className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-300 mb-1">Phone</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-300 mb-1">Email</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-300 mb-1">Website</label>
                  <input
                    type="text"
                    placeholder="https://vendor.com"
                    value={formData.website}
                    onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                    className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">Address / Hub</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-white"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-red-950/40 border border-red-900/60 text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 font-semibold text-white"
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
