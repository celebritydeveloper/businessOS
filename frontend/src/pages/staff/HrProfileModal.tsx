import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../core/api/httpClient';
import type { Branch } from '../../core/types';
import { Button } from '../../shared/ui/Button';
import { Input } from '../../shared/ui/Input';
import { toast } from '../../shared/ui/ToastProvider';
import type { HrProfileItem } from './Staff.types';

interface HrProfileModalProps {
  open: boolean;
  businessId: string;
  branches: Branch[];
  profile: HrProfileItem | null;
  onClose: () => void;
  onSaved: () => void;
}

export function HrProfileModal({ open, businessId, branches, profile, onClose, onSaved }: HrProfileModalProps) {
  const [branchId, setBranchId] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [employmentType, setEmploymentType] = useState<'full_time' | 'part_time' | 'contract' | 'casual'>('full_time');
  const [payFrequency, setPayFrequency] = useState<'monthly' | 'daily'>('monthly');
  const [baseSalary, setBaseSalary] = useState('0');
  const [housingAllowance, setHousingAllowance] = useState('0');
  const [transportAllowance, setTransportAllowance] = useState('0');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [pensionPin, setPensionPin] = useState('');
  const [applyPaye, setApplyPaye] = useState(false);
  const [applyPension, setApplyPension] = useState(false);
  const [hireDate, setHireDate] = useState('');
  const [employmentStatus, setEmploymentStatus] = useState<'active' | 'on_leave' | 'suspended' | 'terminated'>('active');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setBranchId(profile.branch_id || branches[0]?.id || '');
    setJobTitle(profile.job_title || '');
    setEmploymentType(profile.employment_type || 'full_time');
    setPayFrequency(profile.pay_frequency || 'monthly');
    setBaseSalary(String(Number(profile.base_salary || 0)));
    setHousingAllowance(String(Number(profile.housing_allowance || 0)));
    setTransportAllowance(String(Number(profile.transport_allowance || 0)));
    setBankName(profile.bank_name || '');
    setAccountNumber(profile.account_number || '');
    setAccountName(profile.account_name || profile.full_name || '');
    setTaxId(profile.tax_id || '');
    setPensionPin(profile.pension_pin || '');
    setApplyPaye(Boolean(Number(profile.apply_paye)));
    setApplyPension(Boolean(Number(profile.apply_pension)));
    setHireDate(profile.hire_date || '');
    setEmploymentStatus(profile.employment_status || 'active');
  }, [profile, branches]);

  if (!open || !profile) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await apiFetch(`/workspace/businesses/${businessId}/hr/profiles/${profile.user_id}`, {
      method: 'PUT',
      body: JSON.stringify({
        branch_id: branchId || null,
        job_title: jobTitle,
        employment_type: employmentType,
        pay_frequency: payFrequency,
        base_salary: Number(baseSalary || 0),
        housing_allowance: Number(housingAllowance || 0),
        transport_allowance: Number(transportAllowance || 0),
        bank_name: bankName,
        account_number: accountNumber,
        account_name: accountName,
        tax_id: taxId,
        pension_pin: pensionPin,
        apply_paye: applyPaye,
        apply_pension: applyPension,
        hire_date: hireDate || null,
        employment_status: employmentStatus,
      }),
    });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.body.message || 'Could not save HR profile.', 'Save Failed');
      return;
    }

    toast.success(`Compensation & HR record saved for ${profile.full_name}.`, 'HR Profile Updated');
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">HR &amp; Compensation Profile</h2>
            <p className="text-xs text-slate-500">{profile.full_name} ({profile.email})</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Job Title" placeholder="e.g. Head Cashier, Farm Supervisor" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Primary Branch</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
              >
                <option value="">All / Head Office</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Employment Type</label>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value as typeof employmentType)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
              >
                <option value="full_time">Full-Time</option>
                <option value="part_time">Part-Time</option>
                <option value="contract">Contract</option>
                <option value="casual">Casual / Daily Worker</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Employment Status</label>
              <select
                value={employmentStatus}
                onChange={(e) => setEmploymentStatus(e.target.value as typeof employmentStatus)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
              >
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="suspended">Suspended</option>
                <option value="terminated">Terminated</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Pay Frequency</label>
              <select
                value={payFrequency}
                onChange={(e) => setPayFrequency(e.target.value as typeof payFrequency)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
              >
                <option value="monthly">Monthly Salary</option>
                <option value="daily">Daily Rate</option>
              </select>
            </div>

            <Input label="Hire Date" type="date" value={hireDate} onChange={(e) => setHireDate(e.target.value)} />
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">Salary &amp; Allowances (₦)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label={payFrequency === 'daily' ? 'Daily Wage (₦)' : 'Basic Monthly Salary (₦)'}
                type="number"
                min="0"
                step="0.01"
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
              />
              <Input
                label="Housing Allowance (₦)"
                type="number"
                min="0"
                step="0.01"
                value={housingAllowance}
                onChange={(e) => setHousingAllowance(e.target.value)}
              />
              <Input
                label="Transport Allowance (₦)"
                type="number"
                min="0"
                step="0.01"
                value={transportAllowance}
                onChange={(e) => setTransportAllowance(e.target.value)}
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">Bank Disbursement &amp; Statutory IDs</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input label="Bank Name" placeholder="e.g. GTBank, Access, Zenith" value={bankName} onChange={(e) => setBankName(e.target.value)} />
              <Input label="Account Number (NUBAN)" placeholder="10-digit account" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
              <Input label="Account Name" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
              <Input label="Tax ID (TIN)" placeholder="Optional" value={taxId} onChange={(e) => setTaxId(e.target.value)} />
              <Input label="PENCOM RSA PIN" placeholder="PEN100..." value={pensionPin} onChange={(e) => setPensionPin(e.target.value)} />
            </div>

            <div className="flex flex-wrap gap-6 mt-4">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={applyPaye} onChange={(e) => setApplyPaye(e.target.checked)} className="rounded border-slate-300" />
                Deduct Nigerian PAYE Income Tax (Posts to Acct 2200)
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={applyPension} onChange={(e) => setApplyPension(e.target.checked)} className="rounded border-slate-300" />
                Apply PENCOM Pension 8% Emp / 10% Er (Posts to Acct 2300)
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save HR Profile'}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
