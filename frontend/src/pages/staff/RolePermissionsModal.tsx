import { useEffect, useState, type FormEvent } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../core/api/httpClient';
import { Button } from '../../shared/ui/Button';
import { Input } from '../../shared/ui/Input';
import { toast } from '../../shared/ui/ToastProvider';
import { AVAILABLE_PERMISSIONS, type BusinessRoleItem } from './Staff.types';

interface RolePermissionsModalProps {
  open: boolean;
  businessId: string;
  role: BusinessRoleItem | null;
  onClose: () => void;
  onSaved: () => void;
}

export function RolePermissionsModal({ open, businessId, role, onClose, onSaved }: RolePermissionsModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!role) return;
    setName(role.name);
    setDescription(role.description || '');
    setSelectedPerms(role.permissions || []);
  }, [role]);

  if (!open || !role) return null;

  const isSystem = Boolean(Number(role.is_system));

  const togglePermission = (key: string) => {
    setSelectedPerms((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedPerms.length === 0) {
      toast.error('Select at least one permission for this role.', 'Validation Error');
      return;
    }

    setSaving(true);
    const res = await apiFetch(`/workspace/businesses/${businessId}/roles/${role.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name,
        description,
        permissions: selectedPerms,
      }),
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.body.message || 'Could not update role permissions.', 'Error');
      return;
    }

    toast.success(`Permissions updated for ${name}.`, 'Role Saved');
    onSaved();
    onClose();
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete custom role "${role.name}"?`)) return;
    setDeleting(true);
    const res = await apiFetch(`/workspace/businesses/${businessId}/roles/${role.id}`, {
      method: 'DELETE',
    });
    setDeleting(false);

    if (!res.ok) {
      toast.error(res.body.message || 'Could not delete role.', 'Delete Failed');
      return;
    }

    toast.success(`Custom role "${role.name}" deleted.`, 'Deleted');
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Manage Role Permissions {isSystem ? '(System Role)' : '(Custom Role)'}
            </h2>
            <p className="text-xs text-slate-500">Toggle capabilities on or off for every staff member assigned to this role.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Role Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional role summary" />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Permissions ({selectedPerms.length} / {AVAILABLE_PERMISSIONS.length})
              </label>
              <div className="space-x-3 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedPerms(AVAILABLE_PERMISSIONS.map((p) => p.key))}
                  className="font-semibold text-brand-600 hover:underline cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPerms([])}
                  className="font-semibold text-slate-500 hover:underline cursor-pointer"
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {AVAILABLE_PERMISSIONS.map((perm) => {
                const active = selectedPerms.includes(perm.key);
                return (
                  <button
                    key={perm.key}
                    type="button"
                    onClick={() => togglePermission(perm.key)}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-brand-500 bg-brand-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                        active ? 'bg-brand-600 text-white' : 'border border-slate-300 bg-white'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                    <div>
                      <div className="font-semibold">{perm.label}</div>
                      <div className="text-[11px] font-mono text-slate-400">{perm.key}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100">
            {!isSystem ? (
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> {deleting ? 'Deleting...' : 'Delete Role'}
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">Built-in roles can be customized but not deleted.</span>
            )}

            <div className="flex gap-2.5">
              <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Permissions'}</Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
