import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from './contexts/AuthProvider'
import { ThemeProvider } from './contexts/ThemeProvider'
import { Toaster } from './components/ui/toaster'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AppLayout } from './components/layout/AppLayout'
import LoginPage from './pages/auth/LoginPage'

const queryClient = new QueryClient({
  defaultOptions: {
    // Default staleTime: 60s — balances freshness with request volume.
    // Override per-hook for specific tiers:
    //   volatile (stock, dashboard aggregates): staleTime: 0 or a short interval
    //   reference (categories, warehouses, suppliers): staleTime: 1000 * 60 * 5 (5min)
    queries: { staleTime: 1000 * 60, gcTime: 1000 * 60 * 5 },
  },
})

const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage'))
const ProductsPage = lazy(() => import('./pages/inventory/ProductsPage'))
const ProductDetailPage = lazy(() => import('./pages/inventory/ProductDetailPage'))
const StockPage = lazy(() => import('./pages/inventory/StockPage'))
const WarehousesPage = lazy(() => import('./pages/inventory/WarehousesPage'))
const PurchaseOrdersPage = lazy(() => import('./pages/purchasing/PurchaseOrdersPage'))
const PurchaseOrderDetailPage = lazy(() => import('./pages/purchasing/PurchaseOrderDetailPage'))
const ReplenishmentPage = lazy(() => import('./pages/purchasing/ReplenishmentPage'))
const SalesDashboardPage = lazy(() => import('./pages/sales/SalesDashboardPage'))
const SalesOrdersPage = lazy(() => import('./pages/sales/SalesOrdersPage'))
const ReturnsPage = lazy(() => import('./pages/sales/ReturnsPage'))
const ExpensesPage = lazy(() => import('./pages/finance/ExpensesPage'))
const AccountsPayablePage = lazy(() => import('./pages/finance/AccountsPayablePage'))
const AccountsReceivablePage = lazy(() => import('./pages/finance/AccountsReceivablePage'))
const ReportsPage = lazy(() => import('./pages/finance/ReportsPage'))
const PnlReportsPage = lazy(() => import('./pages/finance/PnlReportsPage'))
const FinancialPositionPage = lazy(() => import('./pages/finance/FinancialPositionPage'))
const CogsRegistersPage = lazy(() => import('./pages/finance/CogsRegistersPage'))
const RecapPage = lazy(() => import('./pages/finance/RecapPage'))
const ShopeeUploadsPage = lazy(() => import('./pages/finance/ShopeeUploadsPage'))
const ShopeeUploadFixPage = lazy(() => import('./pages/finance/ShopeeUploadFixPage'))
const OpeningsSetupPage = lazy(() => import('./pages/finance/OpeningsSetupPage'))
const MarketplaceSettingsPage = lazy(() => import('./pages/marketplace/MarketplaceSettingsPage'))
const ShopeeSettingsPage = lazy(() => import('./pages/marketplace/shopee/ShopeeSettingsPage'))
const ShopeeWebhookLogPage = lazy(() => import('./pages/marketplace/shopee/ShopeeWebhookLogPage'))
const TikTokSettingsPage = lazy(() => import('./pages/marketplace/tiktok/TikTokSettingsPage'))
const TikTokWebhookLogPage = lazy(() => import('./pages/marketplace/tiktok/TikTokWebhookLogPage'))
const StockClosingPage = lazy(() => import('./pages/inventory/StockClosingPage'))
const InventoryDashboardPage = lazy(() => import('./pages/dashboard/InventoryDashboardPage'))
const BulkStockUpdatePage = lazy(() => import('./pages/inventory/BulkStockUpdatePage'))
const MarketplaceReconcilePage = lazy(() => import('./pages/marketplace/MarketplaceReconcilePage'))
const ProductEditPage = lazy(() => import('./pages/inventory/ProductEditPage'))
const CategoriesPage = lazy(() => import('./pages/inventory/CategoriesPage'))
const MarketplacesPage = lazy(() => import('./pages/marketplace/MarketplacesPage'))
const BusinessEntitiesPage = lazy(() => import('./pages/inventory/BusinessEntitiesPage'))
const ColorAbbreviationsPage = lazy(() => import('./pages/inventory/ColorAbbreviationsPage'))
const SuppliersPage = lazy(() => import('./pages/purchasing/SuppliersPage'))
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage'))

const Loading = () => (
  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
    Loading...
  </div>
)

function LegacyCashTransactionsRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/finance/recap', search }} replace />
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider>
          <BrowserRouter>
            <Toaster position="top-right" richColors />
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route index element={<Suspense fallback={<Loading />}><DashboardPage /></Suspense>} />
                  <Route path="inventory">
                    <Route path="products" element={<Suspense fallback={<Loading />}><ProductsPage /></Suspense>} />
                    <Route path="products/new" element={<Suspense fallback={<Loading />}><ProductEditPage /></Suspense>} />
                    <Route path="products/:id/edit" element={<Suspense fallback={<Loading />}><ProductEditPage /></Suspense>} />
                    <Route path="products/:id" element={<Suspense fallback={<Loading />}><ProductDetailPage /></Suspense>} />
                    <Route path="stock" element={<Suspense fallback={<Loading />}><StockPage /></Suspense>} />
                    <Route path="warehouses" element={<Suspense fallback={<Loading />}><WarehousesPage /></Suspense>} />
                    <Route path="stock-closing" element={<Suspense fallback={<Loading />}><StockClosingPage /></Suspense>} />
                    <Route path="inventory-dashboard" element={<Suspense fallback={<Loading />}><InventoryDashboardPage /></Suspense>} />
                    <Route path="bulk-stock-update" element={<Suspense fallback={<Loading />}><BulkStockUpdatePage /></Suspense>} />
                    <Route path="categories" element={<Suspense fallback={<Loading />}><CategoriesPage /></Suspense>} />
                    <Route path="business-entities" element={<Suspense fallback={<Loading />}><BusinessEntitiesPage /></Suspense>} />
                    <Route path="color-abbreviations" element={<Suspense fallback={<Loading />}><ColorAbbreviationsPage /></Suspense>} />
                  </Route>
                  <Route path="purchasing">
                    <Route path="orders" element={<Suspense fallback={<Loading />}><PurchaseOrdersPage /></Suspense>} />
                    <Route path="orders/:id" element={<Suspense fallback={<Loading />}><PurchaseOrderDetailPage /></Suspense>} />
                  <Route
                    path="replenishment"
                    element={<Suspense fallback={<Loading />}><ReplenishmentPage /></Suspense>}
                  />
                  <Route path="suppliers" element={<Suspense fallback={<Loading />}><SuppliersPage /></Suspense>} />
                  </Route>
                  <Route path="sales">
                    <Route
                      path="dashboard"
                      element={<Suspense fallback={<Loading />}><SalesDashboardPage /></Suspense>}
                    />
                    <Route path="orders" element={<Suspense fallback={<Loading />}><SalesOrdersPage /></Suspense>} />
                    <Route path="returns" element={<Suspense fallback={<Loading />}><ReturnsPage /></Suspense>} />
                  </Route>
                  <Route path="finance">
                    <Route path="expenses" element={<Suspense fallback={<Loading />}><ExpensesPage /></Suspense>} />
                    <Route path="payable" element={<Suspense fallback={<Loading />}><AccountsPayablePage /></Suspense>} />
                    <Route path="receivable" element={<Suspense fallback={<Loading />}><AccountsReceivablePage /></Suspense>} />
                    <Route path="reports" element={<Suspense fallback={<Loading />}><ReportsPage /></Suspense>} />
                    <Route path="reports/income-statement" element={<Suspense fallback={<Loading />}><PnlReportsPage section="income-statement" /></Suspense>} />
                    <Route path="reports/financial-position" element={<Suspense fallback={<Loading />}><FinancialPositionPage /></Suspense>} />
                    <Route path="reports/sales-expenses" element={<Suspense fallback={<Loading />}><PnlReportsPage section="sales-expenses" /></Suspense>} />
                    <Route path="cogs-sales" element={<Suspense fallback={<Loading />}><CogsRegistersPage kind="sales" /></Suspense>} />
                    <Route path="cogs-endorse" element={<Suspense fallback={<Loading />}><CogsRegistersPage kind="endorse" /></Suspense>} />
                    <Route path="cash-transactions" element={<LegacyCashTransactionsRedirect />} />
                    <Route path="recap" element={<Suspense fallback={<Loading />}><RecapPage /></Suspense>} />
                    <Route path="shopee-uploads" element={<Suspense fallback={<Loading />}><ShopeeUploadsPage /></Suspense>} />
                    <Route path="shopee-uploads/fix" element={<Suspense fallback={<Loading />}><ShopeeUploadFixPage /></Suspense>} />
                    <Route path="openings" element={<Suspense fallback={<Loading />}><OpeningsSetupPage /></Suspense>} />
                  </Route>
                  <Route path="marketplace">
                    <Route path="settings" element={<Suspense fallback={<Loading />}><MarketplaceSettingsPage /></Suspense>} />
                    <Route path="channels" element={<Suspense fallback={<Loading />}><MarketplacesPage /></Suspense>} />
                    <Route path="reconcile" element={<Suspense fallback={<Loading />}><MarketplaceReconcilePage /></Suspense>} />
                    <Route path="shopee/settings" element={<Suspense fallback={<Loading />}><ShopeeSettingsPage /></Suspense>} />
                    <Route path="shopee/webhook-logs" element={<Suspense fallback={<Loading />}><ShopeeWebhookLogPage /></Suspense>} />
                    <Route path="tiktok/settings" element={<Suspense fallback={<Loading />}><TikTokSettingsPage /></Suspense>} />
                    <Route path="tiktok/webhook-logs" element={<Suspense fallback={<Loading />}><TikTokWebhookLogPage /></Suspense>} />
                  </Route>
                  <Route path="profile" element={<Suspense fallback={<Loading />}><ProfilePage /></Suspense>} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Route>
            </Routes>
          </BrowserRouter>
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
