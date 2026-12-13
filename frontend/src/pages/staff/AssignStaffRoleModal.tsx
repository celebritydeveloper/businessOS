import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../core/api/httpClient';
import type { Branch } from '../../core/types';
import { Button } from '../../shared/ui/Button';
import { toast } from '../../shared/ui/ToastProvider';
import type { BusinessRoleItem, StaffMemberItem } from './Staff.types';

interface AssignStaffRoleModalProps {
  open: boolean;
  businessId: string;
  branches: Branch[];
  roles: BusinessRoleItem[];
  member: StaffMemberItem | null;
  onClose: () => void;
  onSaved: () => void;
}

export function AssignStaffRoleModal({
  open,
  businessId,
  branches,
  roles,
  member,
  onClose,
  onSaved,
}: AssignStaffRoleModalProps) {
  const [branchId, setBranchId] = useState('');
  const [roleId, setRoleId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!member) return;
    setBranchId(member.branch_id || branches[0]?.id || '');
    setRoleId(member.role_id || roles[0]?.id || '');
  }, [member, branches, roles]);

  if (!open || !member) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!branchId || !roleId) {
      toast.error('Please select both a branch and a role.', 'Validation Error');
      return;
    }

    setSaving(true);
    const res = await apiFetch(`/workspace/businesses/${businessId}/staff/${member.id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ branch_id: branchId, role_id: roleId }),
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.body.message || 'Could not update staff role.', 'Error');
      return;
    }

    toast.success(`Updated role & branch for ${member.full_name}.`, 'Role Assigned');
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Change Role &amp; Branch</h2>
            <p className="text-xs text-slate-500">{member.full_name} ({member.email})</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Assigned Branch</label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Assigned Role</label>
            <select
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.permissions.length} permissions)
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Assignment'}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
