        'SKU',
        'Barcode',
        'Product Name',
        'Category',
        'Location',
        'Quantity',
        'Unit',
        'Status',
        'Last Updated',
      ];

      const rows = itemsToExport.map((p) => {
        const categoryName =
          categories.find((c) => c.id === p.category_id)?.name || '';

        const locationName =
          locations.find((l) => l.id === p.location_id)?.code || '';

        return [
          `"${p.sku}"`,
          `"${p.barcode || ''}"`,
          `"${p.name.replace(/"/g, '""')}"`,
          `"${categoryName.replace(/"/g, '""')}"`,
          `"${locationName.replace(/"/g, '""')}"`,
          p.quantity,
          `"${p.unit}"`,
          `"${p.status}"`,
          `"${p.updated_at || ''}"`,
        ].join(',');
      });

      const csvContent = [headers.join(','), ...rows].join('\n');
      const blob = new Blob([csvContent], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.setAttribute('href', url);
      link.setAttribute(
        'download',
        `Catering_Inventory_${new Date().toISOString().split('T')[0]}.csv`
      );

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    },
    [enrichedProducts, categories, locations]
  );

  /*
   * Keep the current function signature so existing pages compile, but do not
   * silently import inventory into browser-only state. Real imports must go
   * through the Supabase product + inventory event workflow.
   */
  const importFromCSV = useCallback(
    (_csvContent: string) => {
      return {
        success: false,
        importedCount: 0,
        errors: [
          'CSV import is disabled until it is connected to the Supabase product and inventory event workflow.',
        ],
      };
    },
    []
  );

  /*
   * Demo resets are intentionally disabled. This prevents INITIAL_PRODUCTS,
   * INITIAL_USERS, and other StockFlow demo records from ever returning.
   */
  const resetToDemoData = useCallback(() => {
    console.warn('Demo reset is disabled in the production catering application.');
  }, []);

  return (
    <InventoryStoreContext.Provider
      value={{
        organization,
        users,
        currentUser,
        categories,
        suppliers,
        locations,
        products: enrichedProducts,
        movements,
        transfers,
        auditLogs,
        isLoaded,
        isSupabaseActive,
        switchUser,
        addProduct,
        updateProduct,
        archiveProduct,
        deleteProduct,
        recordMovement,
        initiateTransfer,
        completeTransfer,
        cancelTransfer,
        addCategory,
        updateCategory,
        deleteCategory,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        addLocation,
        updateLocation,
        deleteLocation,
        updateUserRole,
        updateOrganization,
        exportToCSV,
        importFromCSV,
        resetToDemoData,
        resetToSeedData: resetToDemoData,
      }}
    >
      {children}
    </InventoryStoreContext.Provider>
  );
};

export const useInventoryStore = () => {
  const context = useContext(InventoryStoreContext);

  if (!context) {
