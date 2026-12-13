import { useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../core/auth/AuthContext';
import { POS_LOCK_STORAGE_KEY } from '../../pages/pos/SwitchCashierModal';
import { WorkspaceSidebar } from './WorkspaceSidebar';
import { WorkspaceTopbar } from './WorkspaceTopbar';

const SIDEBAR_COLLAPSED_KEY = 'bos_sidebar_collapsed';
const POS_ROUTE_PATH = '/dashboard/pos'; // Update if your POS route path in App.tsx differs

export function WorkspaceLayout() {
  const { me, activeBusiness, logout } = useAuth();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState<boolean>(() => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true');
  const [mobileOpen, setMobileOpen] = useState(false);

  // Block navigation to any other workspace page while the POS register is locked
  const isPosLocked = localStorage.getItem(POS_LOCK_STORAGE_KEY) === '1';
  if (isPosLocked && location.pathname !== POS_ROUTE_PATH) {
    return <Navigate to={POS_ROUTE_PATH} replace />;
  }

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      return next;
    });
  };

  const handleLogout = async () => {
    localStorage.removeItem(POS_LOCK_STORAGE_KEY);
    await logout();
  };


  return (
    <div className="h-screen overflow-hidden flex bg-canvas">
      <WorkspaceSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onToggleCollapse={toggleCollapse}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <WorkspaceTopbar
          user={me?.user || null}
          activeBusiness={activeBusiness}
          subscription={me?.subscription || null}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onLogout={handleLogout}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
