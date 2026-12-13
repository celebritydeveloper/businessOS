import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../core/api/httpClient';
import type { Branch } from '../../core/types';
import { Button } from '../../shared/ui/Button';
import { Input } from '../../shared/ui/Input';
import { toast } from '../../shared/ui/ToastProvider';
import type { HrProfileItem } from './Staff.types';

interface RunPayrollModalProps {
  open: boolean;
  businessId: string;
  branches: Branch[];
  profiles: HrProfileItem[];
  onClose: () => void;
  onCreated: () => void;
}

interface DraftLine {
  user_id: string;
  staff_name: string;
  job_title: string;
  bank_name: string;
  account_number: string;
  pay_frequency: 'monthly' | 'daily';
  unit_rate: number;
  days_worked: number;
  basic_pay: number;
  allowances: number;
  bonuses: number;
  other_deductions: number;
  apply_paye: boolean;
  apply_pension: boolean;
  included: boolean;
}

export function RunPayrollModal({ open, businessId, branches, profiles, onClose, onCreated }: RunPayrollModalProps) {
  const defaultPeriod = new Date().toLocaleDateString('en-NG', { month: 'long', year: 'numeric' });
  const [periodLabel, setPeriodLabel] = useState(defaultPeriod);
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [branchId, setBranchId] = useState('');
  const [paymentAccountCode, setPaymentAccountCode] = useState<'1010' | '1000'>('1010');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const activeStaff = profiles.filter((p) => p.employment_status === 'active' || p.employment_status === 'on_leave');
    setLines(
      activeStaff.map((p) => {
        const freq = p.pay_frequency || 'monthly';
        const rate = Number(p.base_salary || 0);
        const defaultDays = freq === 'daily' ? 22 : 30;
        const basic = freq === 'daily' ? rate * defaultDays : rate;
        const allowances = Number(p.housing_allowance || 0) + Number(p.transport_allowance || 0);

        return {
          user_id: p.user_id,
          staff_name: p.full_name,
          job_title: p.job_title || '',
          bank_name: p.bank_name || '',
          account_number: p.account_number || '',
          pay_frequency: freq,
          unit_rate: rate,
          days_worked: defaultDays,
          basic_pay: basic,
          allowances,
          bonuses: 0,
          other_deductions: 0,
          apply_paye: Boolean(Number(p.apply_paye)),
          apply_pension: Boolean(Number(p.apply_pension)),
          included: basic + allowances > 0,
        };
      })
    );
  }, [open, profiles]);

  if (!open) return null;

  const updateLine = (idx: number, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.days_worked !== undefined && next.pay_frequency === 'daily') {
          next.basic_pay = Math.round(next.unit_rate * Number(patch.days_worked || 0) * 100) / 100;
        }
        return next;
      })
    );
  };

  const includedLines = lines.filter((l) => l.included);
  const totalGrossPreview = includedLines.reduce((sum, l) => sum + l.basic_pay + l.allowances + l.bonuses, 0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (includedLines.length === 0) {
      toast.error('Select at least one staff member with positive pay.', 'No Staff Selected');
      return;
    }

    setSubmitting(true);
    const res = await apiFetch(`/workspace/businesses/${businessId}/hr/payroll-runs`, {
      method: 'POST',
      body: JSON.stringify({
        period_label: periodLabel,
        pay_date: payDate,
        branch_id: branchId || null,
        payment_account_code: paymentAccountCode,
        items: includedLines.map((l) => ({
          user_id: l.user_id,
          staff_name: l.staff_name,
          job_title: l.job_title,
          bank_name: l.bank_name,
          account_number: l.account_number,
          days_worked: l.days_worked,
          basic_pay: l.basic_pay,
          allowances: l.allowances,
          bonuses: l.bonuses,
          other_deductions: l.other_deductions,
          apply_paye: l.apply_paye,
          apply_pension: l.apply_pension,
        })),
      }),
    });
    setSubmitting(false);

    if (!res.ok) {
      toast.error(res.body.message || 'Could not generate payroll run.', 'Payroll Error');
      return;
    }

    toast.success(`Draft payroll created for ${periodLabel}. Review and click "Approve & Post to Ledger" when disbursed.`, 'Draft Created');
    onCreated();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-4xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Generate Payroll Run</h2>
            <p className="text-xs text-slate-500">PAYE &amp; PENCOM (8% Emp / 10% Er) calculate automatically for opted-in staff.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <Input label="Pay Period" value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} required />
            <Input label="Pay Date" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Branch Cost Center</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
              >
                <option value="">All Branches / HQ</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Payout Account</label>
              <select
                value={paymentAccountCode}
                onChange={(e) => setPaymentAccountCode(e.target.value as '1010' | '1000')}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white"
              >
                <option value="1010">1010 — Bank &amp; POS Settlements</option>
                <option value="1000">1000 — Cash on Hand (Till)</option>
              </select>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3">Include</th>
                  <th className="p-3">Staff</th>
                  <th className="p-3">Days</th>
                  <th className="p-3">Basic (₦)</th>
                  <th className="p-3">Allowances (₦)</th>
                  <th className="p-3">Bonuses (₦)</th>
                  <th className="p-3">Deductions (₦)</th>
                  <th className="p-3">Tax / Pen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line, idx) => (
                  <tr key={line.user_id} className={!line.included ? 'opacity-50 bg-slate-50/60' : ''}>
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={line.included}
                        onChange={(e) => updateLine(idx, { included: e.target.checked })}
                      />
                    </td>
                    <td className="p-3 font-medium text-slate-900">
                      <div>{line.staff_name}</div>
                      <div className="text-[11px] text-slate-400">
                        {line.pay_frequency === 'daily' ? `₦${line.unit_rate.toLocaleString()}/day` : line.job_title || 'Monthly'}
                      </div>
                    </td>
                    <td className="p-3 w-20">
                      <input
                        type="number"
                        min="0"
                        max="31"
                        step="0.5"
                        value={line.days_worked}
                        onChange={(e) => updateLine(idx, { days_worked: Number(e.target.value) })}
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="p-3 w-28">
                      <input
                        type="number"
                        min="0"
                        step="100"
                        value={line.basic_pay}
                        onChange={(e) => updateLine(idx, { basic_pay: Number(e.target.value) })}
                        className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="p-3 w-28">
                      <input
                        type="number"
                        min="0"
                        step="100"
                        value={line.allowances}
                        onChange={(e) => updateLine(idx, { allowances: Number(e.target.value) })}
                        className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="p-3 w-28">
                      <input
                        type="number"
                        min="0"
                        step="100"
                        value={line.bonuses}
                        onChange={(e) => updateLine(idx, { bonuses: Number(e.target.value) })}
                        className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="p-3 w-28">
                      <input
                        type="number"
                        min="0"
                        step="100"
                        value={line.other_deductions}
                        onChange={(e) => updateLine(idx, { other_deductions: Number(e.target.value) })}
                        className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="p-3 text-[11px] text-slate-600">
                      {line.apply_paye && <span className="inline-block px-1.5 py-0.5 bg-amber-50 text-amber-700 rounded mr-1">PAYE</span>}
                      {line.apply_pension && <span className="inline-block px-1.5 py-0.5 bg-blue-50 text-blue-700 rounded">PEN</span>}
                      {!line.apply_paye && !line.apply_pension && <span className="text-slate-400">None</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <div className="text-xs text-slate-600">
              Included Staff: <strong>{includedLines.length}</strong> &bull; Estimated Gross:{' '}
              <strong className="text-slate-900">₦{totalGrossPreview.toLocaleString('en-NG', { minimumFractionDigits: 2 })}</strong>
            </div>
            <div className="flex gap-2.5">
              <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? 'Generating...' : 'Create Draft Payroll'}</Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
