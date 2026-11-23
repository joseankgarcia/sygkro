import React, { useState } from 'react';
import { WorkspaceDialog } from '@/components/layout/WorkspaceDialog';
import { Layers, Plus, Edit, Trash2, X, AlertCircle } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface CategoriesPageProps {
  onNavigate: (route: string) => void;
}

export const CategoriesPage: React.FC<CategoriesPageProps> = ({ onNavigate }) => {
  const { categories, products, addCategory, updateCategory, deleteCategory, currentUser, hasPermission } =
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
          <h1 className="app-page-title">
            Product Categories
          </h1>
          <p className="app-page-description">
            Organize catalog inventory into taxonomy groups and departments
          </p>
        </div>

        {hasPermission('products.write') && (
          <button
            onClick={(event) => { event.currentTarget.focus(); handleOpenNew(); }}
            className="app-button-primary self-start"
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
              className="app-panel min-w-0 p-4 flex flex-col justify-between sm:p-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-primary text-sm flex items-center gap-2">
                    <Layers className="w-4 h-4 text-accent" />
                    {c.name}
                  </span>
                  {hasPermission('products.write') && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(event) => { event.currentTarget.focus(); handleOpenEdit(c); }}
                        className="app-icon-button"
                        aria-label="Edit category"
                        title="Edit category"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(c.id, c.name)}
                        className="app-icon-button hover:text-danger"
                        aria-label="Delete category"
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

              <div className="mt-4 pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2 text-xs">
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
        <WorkspaceDialog titleId="category-editor-title" onClose={() => setModalOpen(false)} className="max-w-sm p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 id="category-editor-title" className="app-section-title">
              {editingId ? 'Edit Category' : 'Create New Category'}
            </h2>
            <button onClick={() => setModalOpen(false)} type="button" aria-label="Close editor" className="app-icon-button">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label htmlFor="category-category-title" className="block font-medium text-secondary mb-1">Category Title</label>
              <input
                id="category-category-title"
                type="text"
                placeholder="e.g. Network Equipment, Batteries"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="app-field w-full"
                required
              />
            </div>

            <div>
              <label htmlFor="category-description" className="block font-medium text-secondary mb-1">Description</label>
              <textarea
                id="category-description"
                rows={3}
                placeholder="Brief description for category..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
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
                disabled={isSaving}
                className="app-button-primary"
              >
                Save Category
              </button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
    </div>
  );
};
