import { useState, useEffect, Suspense, lazy } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AdminAuth } from './common/AdminAuth';
import { AdminHeader } from './common/AdminHeader';
import { ErrorBoundary } from './common/ErrorBoundary';
import { AdminGateway } from './gateway/AdminGateway';
import { PizzaDashboard } from './pizza/components/PizzaDashboard';
import { ResortDashboard } from './resort/components/ResortDashboard';
import DocumentReaderStudio from './components/DocumentReaderStudio';
import { PaymentsDashboard } from './payments/components/PaymentsDashboard';
import './admin-light.css';

const AccountingDashboard = lazy(() => import('./accounting/AccountingDashboard'));

export type AdminTheme = 'dark' | 'light';
const ADMIN_THEME_STORAGE_KEY = 'fp_admin_theme';

export function AdminMain() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeDept, setActiveDept] = useState<'gateway' | 'pizza' | 'resort' | 'docs' | 'payments' | 'accounting'>('gateway');
  const [theme, setTheme] = useState<AdminTheme>(() => {
    try {
      const saved = localStorage.getItem(ADMIN_THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(ADMIN_THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
    if (theme === 'light') {
      document.body.classList.add('admin-theme-light');
    } else {
      document.body.classList.remove('admin-theme-light');
    }
    return () => {
      document.body.classList.remove('admin-theme-light');
    };
  }, [theme]);

  // Sync active dept from URL query param if present (?dept=pizza, ?dept=resort, ?dept=docs, or ?dept=payments)
  useEffect(() => {
    const deptParam = searchParams.get('dept');
    if (deptParam === 'pizza' || deptParam === 'resort' || deptParam === 'docs' || deptParam === 'payments' || deptParam === 'accounting') {
      setActiveDept(deptParam);
    } else {
      setActiveDept('gateway');
    }

    // Update document.title for Admin FP
    const titles: Record<string, string> = {
      gateway: 'Admin FP — Bivio Selezione Reparto',
      resort: 'Admin FP — Resort & Booking (Koh Phayam)',
      pizza: 'Admin FP — Pizzeria & Delivery (Ranong)',
      payments: 'Admin FP — Gestione Pagamenti & Multi-Gateway',
      docs: 'Admin FP — Web Reader & Documenti',
      accounting: 'Admin FP — Contabilità & Fiscale (Locale)',
    };
    const current = (deptParam && titles[deptParam]) ? deptParam : 'gateway';
    document.title = titles[current] || 'Admin FP — Staff Portal';
  }, [searchParams]);

  const handleSelectDept = (dept: 'gateway' | 'pizza' | 'resort' | 'docs' | 'payments' | 'accounting') => {
    setActiveDept(dept);
    if (dept === 'gateway') {
      setSearchParams({});
    } else {
      setSearchParams({ dept });
    }
  };

  return (
    <AdminAuth>
      {(session, handleLogout) => (
        <div
          data-admin-theme={theme}
          className={`min-h-screen flex flex-col font-sans transition-colors duration-200 print:bg-white print:text-black ${
            theme === 'light'
              ? 'admin-theme-light bg-white text-stone-900'
              : 'bg-stone-950 text-stone-100'
          }`}
        >
          {/* Top Shared Admin Header */}
          <AdminHeader
            userEmail={session.user.email}
            activeDept={activeDept}
            onSelectDept={handleSelectDept}
            onLogout={handleLogout}
            theme={theme}
            onChangeTheme={setTheme}
          />

          {/* Main Content Area - Full width responsive for all monitors and smartphones */}
          <main className="flex-1 px-2.5 sm:px-4 md:px-6 py-4 sm:py-6 w-full max-w-none print:p-0">
            {activeDept === 'gateway' && (
              <AdminGateway onSelectDepartment={(dept) => handleSelectDept(dept)} />
            )}

            {activeDept === 'pizza' && (
              <ErrorBoundary moduleName="Pizzeria Ranong">
                <PizzaDashboard />
              </ErrorBoundary>
            )}

            {activeDept === 'resort' && (
              <ErrorBoundary moduleName="Resort Koh Phayam">
                <ResortDashboard />
              </ErrorBoundary>
            )}

            {activeDept === 'docs' && (
              <ErrorBoundary moduleName="Document Web Reader">
                <DocumentReaderStudio />
              </ErrorBoundary>
            )}

            {activeDept === 'payments' && (
              <ErrorBoundary moduleName="Centro Pagamenti & Multi-Gateway">
                <PaymentsDashboard />
              </ErrorBoundary>
            )}

            {activeDept === 'accounting' && (
              <ErrorBoundary moduleName="Contabilità & Fiscale">
                <Suspense
                  fallback={
                    <div className="min-h-[320px] flex items-center justify-center text-stone-400">
                      <span className="text-sm font-semibold">Caricamento modulo Contabilità...</span>
                    </div>
                  }
                >
                  <AccountingDashboard
                    onBackToGateway={() => handleSelectDept('gateway')}
                    onOpenPayments={() => handleSelectDept('payments')}
                  />
                </Suspense>
              </ErrorBoundary>
            )}
          </main>
        </div>
      )}
    </AdminAuth>
  );
}

export default AdminMain;
