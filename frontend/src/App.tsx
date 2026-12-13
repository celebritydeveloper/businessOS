import { BrowserRouter, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { POS_LOCK_STORAGE_KEY } from './pages/pos/SwitchCashierModal';
import { AuthProvider, useAuth } from './core/auth/AuthContext';
import { AcceptInvitePage } from './pages/auth/AcceptInvitePage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { AccountingPage } from './pages/accounting/AccountingPage';
import { FarmCyclesPage } from './pages/agriculture/FarmCyclesPage';
import { BillingCallbackPage } from './pages/billing/BillingCallbackPage';
import { BillingManagementPage } from './pages/billing/BillingManagementPage';
import { PlanCheckoutPage } from './pages/billing/PlanCheckoutPage';
import { BatchExpiryPage } from './pages/catalog/BatchExpiryPage';
import { CatalogPage } from './pages/catalog/CatalogPage';
import { StockTransfersPage } from './pages/catalog/StockTransfersPage';
import { DashboardHomePage } from './pages/dashboard/DashboardHomePage';
import { OnboardingPage } from './pages/onboarding/OnboardingPage';
import { PosTerminalPage } from './pages/pos/PosTerminalPage';
import { SalesHistoryPage } from './pages/pos/SalesHistoryPage';
import { SettingsPage } from './pages/settings/SettingsPage';
import { ActivityLogsPage } from './pages/staff/ActivityLogsPage';
import { StaffManagementPage } from './pages/staff/StaffManagementPage';
import { WorkspaceLayout } from './shared/layouts/WorkspaceLayout';
import { ToastProvider } from './shared/ui/ToastProvider';
import { CustomersPage } from './pages/contacts/CustomersPage';
import { SuppliersPage } from './pages/contacts/SuppliersPage';
import { ProjectsPage } from './pages/creative/ProjectsPage';
import { ClientProjectTrackerPage } from './pages/creative/ClientProjectTrackerPage';
import { LandingPage } from './pages/public/LandingPage';
import { RequirePermission } from './pages/auth/RequirePermission';

function OnboardingRouteGuard() {
  const { me } = useAuth();
  const [searchParams] = useSearchParams();

  if (!me) return <Navigate to="/auth/login" replace />;

  const hasBusiness = (me.businesses?.length ?? 0) > 0;
  const isNewMode = searchParams.get('mode') === 'new' && Boolean(me.user.is_owner);

  if (hasBusiness && !isNewMode) {
    return <Navigate to="/dashboard" replace />;
  }

  return <OnboardingPage />;
}

function AppRoutes() {
  const { loading, me } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="w-7 h-7 border-3 border-brand-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const hasBusiness = (me?.businesses?.length ?? 0) > 0;
  const isPosLocked = Boolean(me) && hasBusiness && localStorage.getItem(POS_LOCK_STORAGE_KEY) === '1';

  if (
    isPosLocked &&
    location.pathname !== '/dashboard/pos' &&
    !location.pathname.startsWith('/track/') &&
    !location.pathname.startsWith('/auth/accept-invite')
  ) {
    return <Navigate to="/dashboard/pos" replace />;
  }

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/auth/register" element={me ? <Navigate to={hasBusiness ? '/dashboard' : '/onboarding'} replace /> : <RegisterPage />} />
      <Route path="/auth/verify-email" element={<VerifyEmailPage />} />
      <Route path="/auth/login" element={me ? <Navigate to={hasBusiness ? '/dashboard' : '/onboarding'} replace /> : <LoginPage />} />
      <Route path="/auth/accept-invite" element={<AcceptInvitePage />} />

      <Route path="/onboarding" element={<OnboardingRouteGuard />} />

      <Route
        path="/billing"
        element={
          me ? (
            <RequirePermission anyOf={['billing.manage']}>
              <PlanCheckoutPage />
            </RequirePermission>
          ) : (
            <Navigate to="/auth/login" replace />
          )
        }
      />
      <Route path="/billing/callback" element={<BillingCallbackPage />} />
      <Route path="/track/:token" element={<ClientProjectTrackerPage />} />

      <Route
        path="/dashboard"
        element={!me ? <Navigate to="/auth/login" replace /> : !hasBusiness ? <Navigate to="/onboarding" replace /> : <WorkspaceLayout />}
      >
        <Route index element={<DashboardHomePage />} />
        <Route path="pos" element={<RequirePermission anyOf={['pos.sell']}><PosTerminalPage /></RequirePermission>} />
        <Route path="sales" element={<RequirePermission anyOf={['sales.view', 'pos.sell']}><SalesHistoryPage /></RequirePermission>} />
        <Route path="catalog" element={<RequirePermission anyOf={['catalog.manage', 'inventory.restock']}><CatalogPage /></RequirePermission>} />
        <Route path="batches" element={<RequirePermission anyOf={['batches.manage']}><BatchExpiryPage /></RequirePermission>} />
        <Route path="transfers" element={<RequirePermission anyOf={['transfers.manage']}><StockTransfersPage /></RequirePermission>} />
        <Route path="staff" element={<RequirePermission anyOf={['staff.manage']}><StaffManagementPage /></RequirePermission>} />
        <Route path="audit" element={<RequirePermission anyOf={['audit.view']}><ActivityLogsPage /></RequirePermission>} />
        <Route path="accounting" element={<RequirePermission anyOf={['accounting.view']}><AccountingPage /></RequirePermission>} />
        <Route path="farm-cycles" element={<RequirePermission anyOf={['farm.manage']}><FarmCyclesPage /></RequirePermission>} />
        <Route path="projects" element={<RequirePermission anyOf={['projects.manage']}><ProjectsPage /></RequirePermission>} />
        <Route path="customers" element={<RequirePermission anyOf={['contacts.manage', 'pos.sell']}><CustomersPage /></RequirePermission>} />
        <Route path="suppliers" element={<RequirePermission anyOf={['contacts.manage', 'inventory.restock']}><SuppliersPage /></RequirePermission>} />
        <Route path="billing" element={<RequirePermission anyOf={['billing.manage']}><BillingManagementPage /></RequirePermission>} />
        <Route path="settings" element={<SettingsPage />} />

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>

      <Route path="*" element={<Navigate to={me ? (hasBusiness ? '/dashboard' : '/onboarding') : '/auth/login'} replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
