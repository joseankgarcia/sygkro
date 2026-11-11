import React, { useState } from 'react';
import { Layers, Plus, Edit, Trash2, X, AlertCircle } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface CategoriesPageProps {
  onNavigate: (route: string) => void;
}

export const CategoriesPage: React.FC<CategoriesPageProps> = ({ onNavigate }) => {
  const { categories, products, addCategory, updateCategory, deleteCategory, currentUser } =
    useInventoryStore();

  const [isSaving, setIsSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleOpenNew = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setError(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (c: any) => {
    setEditingId(c.id);
    setName(c.name);
    setDescription(c.description || '');
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!name.trim()) {
      setError('Category name is required.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const result = editingId
        ? await updateCategory(editingId, { name: name.trim(), description: description.trim() })
        : await addCategory({ name: name.trim(), description: description.trim() });
      if (!result.success) { setError(result.error || 'Unable to save.'); return; }
      if (result.warning) alert(result.warning);
      setModalOpen(false);
    } finally { setIsSaving(false); }
  };

  const handleDelete = async (id: string, name: string) => {
    if (isSaving) return;
    const count = products.filter((p) => p.category_id === id).length;
    if (count > 0) {
      alert(`Cannot delete category "${name}" because it currently has ${count} assigned product(s). Please reassign products first.`);
      return;
    }
    if (confirm(`Delete category "${name}"?`)) {
      setIsSaving(true);
      try {
        const result = await deleteCategory(id);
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
            Product Categories
          </h1>
          <p className="text-muted mt-0.5">
            Organize catalog inventory into taxonomy groups and departments
          </p>
        </div>

        {(currentUser.role !== 'viewer' && currentUser.role !== 'guest') && (
          <button
            onClick={handleOpenNew}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-action hover:bg-accent-action-hover text-on-accent font-medium transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Category</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((c) => {
          const categoryProducts = products.filter((p) => p.category_id === c.id);
          const totalUnits = categoryProducts.reduce((sum, p) => sum + p.quantity, 0);
          const totalVal = categoryProducts.reduce((sum, p) => sum + p.quantity * p.cost, 0);

          return (
            <div
              key={c.id}
              className="p-5 rounded-xl bg-card border border-border flex flex-col justify-between hover:border-border-strong transition"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-primary text-sm flex items-center gap-2">
                    <Layers className="w-4 h-4 text-accent" />
                    {c.name}
                  </span>
                  {(currentUser.role !== 'viewer' && currentUser.role !== 'guest') && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleOpenEdit(c)}
                        className="p-1 text-muted hover:text-primary"
                        title="Edit category"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(c.id, c.name)}
                        className="p-1 text-muted hover:text-danger"
                        title="Delete category"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <p className="text-muted mt-1.5 min-h-[32px]">
                  {c.description || 'No description provided.'}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-border/80 flex items-center justify-between text-[11px]">
                <div>
                  <span className="text-metric-label">SKUs: </span>
                  <span className="font-semibold text-primary font-mono">{categoryProducts.length}</span>
                  <span className="text-muted-subtle mx-1.5">•</span>
                  <span className="text-metric-label">Units: </span>
                  <span className="font-semibold text-primary font-mono">{totalUnits}</span>
                </div>
                <button
                  onClick={() => onNavigate(`/dashboard/inventory?category=${c.id}`)}
                  className="text-accent hover:underline font-medium"
                >
                  View Items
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
                {editingId ? 'Edit Category' : 'Create New Category'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-muted hover:text-primary p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block font-medium text-secondary mb-1">Category Title</label>
                <input
                  type="text"
                  placeholder="e.g. Network Equipment, Batteries"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg bg-control border border-border-strong px-3 py-2 text-on-control"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-secondary mb-1">Description</label>
                <textarea
                  rows={3}
                  placeholder="Brief description for category..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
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
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
