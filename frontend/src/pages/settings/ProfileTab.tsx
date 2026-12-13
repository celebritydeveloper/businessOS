import { Building2, Clock, Mail, Phone, Shield, User } from 'lucide-react';
import { useAuth } from '../../core/auth/AuthContext';

export function ProfileTab() {
  const { me, activeBusiness, activeBranch } = useAuth();
  const user = me?.user;

  if (!user) return null;

  const userRecord = user as unknown as Record<string, unknown>;
  const lastLogin = (userRecord.last_login_at || userRecord.last_login) as string | undefined;

  const fields = [
    { label: 'Full Name', value: user.full_name || '—', icon: User },
    { label: 'Email Address', value: user.email || '—', icon: Mail },
    { label: 'Phone Number', value: user.phone || 'Not provided', icon: Phone },
    {
      label: 'Assigned Business & Branch',
      value: `${activeBusiness?.name || '—'} • ${activeBranch?.name || 'All Branches'}`,
      icon: Building2,
    },
    {
      label: 'Workspace Role',
      value: user.is_owner ? 'Account Owner (Full Access)' : ((activeBranch?.role_name as string) || 'Staff Member'),
      icon: Shield,
    },
    {
      label: 'Last Login',
      value: lastLogin ? new Date(lastLogin).toLocaleString('en-NG') : 'Current Session',
      icon: Clock,
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5 max-w-2xl">
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-base font-bold text-slate-900">My Profile</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          View-only summary of your account details, branch assignment, and workspace role.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {fields.map(({ label, value, icon: Icon }) => (
          <div key={label} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <p className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
              <Icon className="w-3.5 h-3.5 text-slate-400" /> {label}
            </p>
            <p className="text-xs sm:text-sm font-bold text-slate-900 break-words">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
