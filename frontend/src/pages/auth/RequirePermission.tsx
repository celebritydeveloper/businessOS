import { useEffect, useRef, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { toast } from '../../shared/ui/ToastProvider';
import { useAuth } from '../../core/auth/AuthContext';

interface RequirePermissionProps {
  /** User passes if they are Owner, have '*', or hold ANY permission in this list */
  anyOf: string[];
  children: ReactNode;
}

export function RequirePermission({ anyOf, children }: RequirePermissionProps) {
  const { me, activeBranch } = useAuth();
  const notifiedRef = useRef(false);

  const isOwner = Boolean(me?.user.is_owner);
  const branchPerms = activeBranch?.permissions || [];

  const hasAccess =
    Boolean(me) &&
    (isOwner ||
      branchPerms.includes('*') ||
      anyOf.some((perm) => branchPerms.includes(perm)));

  useEffect(() => {
    if (me && !hasAccess && !notifiedRef.current) {
      notifiedRef.current = true;
      toast.error('You do not have permission to access that page.', 'Access Restricted');
    }
  }, [me, hasAccess]);

  if (!me) {
    return <Navigate to="/auth/login" replace />;
  }

  if (!hasAccess) {
    const fallbackRoute =
      branchPerms.includes('dashboard.view')
        ? '/dashboard'
        : branchPerms.includes('pos.sell')
        ? '/dashboard/pos'
        : branchPerms.includes('farm.manage')
        ? '/dashboard/farm-cycles'
        : branchPerms.includes('projects.manage')
        ? '/dashboard/projects'
        : '/dashboard';

    return <Navigate to={fallbackRoute} replace />;
  }

  return <>{children}</>;
}
