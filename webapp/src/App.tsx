import React, { useState, useEffect } from 'react';
import { InventoryStoreProvider } from '@/lib/store/inventoryStore';
import { DashboardLayout } from '@/components/layout/DashboardLayout';

// Public Pages
import { LandingPage } from '@/pages/public/LandingPage';
import { LoginPage } from '@/pages/public/LoginPage';
import { LegalPage } from '@/pages/public/LegalPages';

// Dashboard Pages
import { DashboardOverviewPage } from '@/pages/dashboard/DashboardOverviewPage';
import { InventoryListPage } from '@/pages/dashboard/InventoryListPage';
import { ProductDetailPage } from '@/pages/dashboard/ProductDetailPage';
import { ProductFormPage } from '@/pages/dashboard/ProductFormPage';
import { StockMovementsPage } from '@/pages/dashboard/StockMovementsPage';
import { TransfersPage } from '@/pages/dashboard/TransfersPage';
import { CategoriesPage } from '@/pages/dashboard/CategoriesPage';
import { SuppliersPage } from '@/pages/dashboard/SuppliersPage';
import { LocationsPage } from '@/pages/dashboard/LocationsPage';
import { ReportsPage } from '@/pages/dashboard/ReportsPage';
import { AuditLogsPage } from '@/pages/dashboard/AuditLogsPage';
import { UsersPage } from '@/pages/dashboard/UsersPage';
import { SettingsPage } from '@/pages/dashboard/SettingsPage';

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() => {
    return window.location.pathname || '/';
  });

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (to: string) => {
    window.history.pushState({}, '', to);
    setCurrentPath(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Route matching
  const renderRoute = () => {
    // Public routes
    if (currentPath === '/' || currentPath === '') {
      return <LandingPage onNavigate={navigate} />;
    }
    if (currentPath === '/login') {
      return <LoginPage onNavigate={navigate} />;
    }
    if (currentPath === '/privacy') {
      return <LegalPage type="privacy" onNavigate={navigate} />;
    }
    if (currentPath === '/terms') {
      return <LegalPage type="terms" onNavigate={navigate} />;
    }
    if (currentPath === '/security') {
      return <LegalPage type="security" onNavigate={navigate} />;
    }

    // Dashboard root
    if (currentPath === '/dashboard' || currentPath === '/dashboard/') {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <DashboardOverviewPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Add Product
    if (currentPath === '/dashboard/inventory/new') {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <ProductFormPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Edit Product
    if (currentPath.startsWith('/dashboard/inventory/edit/')) {
      const editId = currentPath.replace('/dashboard/inventory/edit/', '').split('?')[0];
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <ProductFormPage editProductId={editId} onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Product Detail
    if (currentPath.startsWith('/dashboard/inventory/') && !currentPath.includes('?')) {
      const prodId = currentPath.replace('/dashboard/inventory/', '');
      if (prodId && prodId !== 'new') {
        return (
          <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
            <ProductDetailPage productId={prodId} onNavigate={navigate} />
          </DashboardLayout>
        );
      }
    }

    // Inventory List (handles queries like ?filter=low_stock or ?category=...)
    if (currentPath.startsWith('/dashboard/inventory')) {
      const isLowStockFilter = currentPath.includes('filter=low_stock');
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate} fullWidth={true}>
          <InventoryListPage
            initialFilter={isLowStockFilter ? 'low_stock' : undefined}
            onNavigate={navigate}
          />
        </DashboardLayout>
      );
    }

    // Stock Movements
    if (currentPath.startsWith('/dashboard/movements')) {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate} fullWidth={true}>
          <StockMovementsPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Transfers
    if (currentPath.startsWith('/dashboard/transfers')) {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <TransfersPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Categories
    if (currentPath.startsWith('/dashboard/categories')) {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <CategoriesPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Suppliers
    if (currentPath.startsWith('/dashboard/suppliers')) {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <SuppliersPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Locations
    if (currentPath.startsWith('/dashboard/locations')) {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <LocationsPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Reports
    if (currentPath.startsWith('/dashboard/reports')) {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <ReportsPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Audit Trail
    if (currentPath.startsWith('/dashboard/audit')) {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate} fullWidth={true}>
          <AuditLogsPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Users & RBAC
    if (currentPath.startsWith('/dashboard/users')) {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <UsersPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Settings
    if (currentPath.startsWith('/dashboard/settings')) {
      return (
        <DashboardLayout currentRoute={currentPath} onNavigate={navigate}>
          <SettingsPage onNavigate={navigate} />
        </DashboardLayout>
      );
    }

    // Fallback: Dashboard Overview
    return (
      <DashboardLayout currentRoute="/dashboard" onNavigate={navigate}>
        <DashboardOverviewPage onNavigate={navigate} />
      </DashboardLayout>
    );
  };

  return (
    <InventoryStoreProvider>
      {renderRoute()}
    </InventoryStoreProvider>
  );
}
