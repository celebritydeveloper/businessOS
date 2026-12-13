import { useCallback, useEffect, useState } from 'react';
import { Banknote, Briefcase, CalendarDays, CheckCircle2, Download, Plus, ShieldPlus, UserPlus, Users } from 'lucide-react';
import { apiFetch } from '../../core/api/httpClient';
import { useAuth } from '../../core/auth/AuthContext';
import { Button } from '../../shared/ui/Button';
import { toast } from '../../shared/ui/ToastProvider';
import { AddStaffModal } from './AddStaffModal';
import { CustomRoleModal } from './CustomRoleModal';
import { HrProfileModal } from './HrProfileModal';
import { RunPayrollModal } from './RunPayrollModal';
import type {
  BusinessRoleItem,
  HrOverviewResponse,
  HrProfileItem,
  LeaveRequestItem,
  PayrollRunItem,
  StaffAndRolesResponse,
  StaffMemberItem,
} from './Staff.types';
import { StaffTable } from './StaffTable';
import { RolePermissionsModal } from './RolePermissionsModal';
import { AssignStaffRoleModal } from './AssignStaffRoleModal';

type StaffTab = 'access' | 'hr' | 'leaves' | 'payroll';

export function StaffManagementPage() {
  const { activeBusiness } = useAuth();
  const [activeTab, setActiveTab] = useState<StaffTab>('access');
  const [staff, setStaff] = useState<StaffMemberItem[]>([]);
  const [roles, setRoles] = useState<BusinessRoleItem[]>([]);
  const [profiles, setProfiles] = useState<HrProfileItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequestItem[]>([]);
  const [payrollRuns, setPayrollRuns] = useState<PayrollRunItem[]>([]);
  const [editingRole, setEditingRole] = useState<BusinessRoleItem | null>(null);
  const [canManageHr, setCanManageHr] = useState(false);
  const [loading, setLoading] = useState(true);

  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [addRoleOpen, setAddRoleOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<HrProfileItem | null>(null);
  const [assigningMember, setAssigningMember] = useState<StaffMemberItem | null>(null);
  const [runPayrollOpen, setRunPayrollOpen] = useState(false);

  // Quick leave request form state
  const [leaveType, setLeaveType] = useState<'annual' | 'sick' | 'casual' | 'maternity' | 'unpaid'>('annual');
  const [leaveStart, setLeaveStart] = useState('');
  const [leaveEnd, setLeaveEnd] = useState('');
  const [leaveDays, setLeaveDays] = useState('1');
  const [leaveReason, setLeaveReason] = useState('');
  const [submittingLeave, setSubmittingLeave] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeBusiness?.id) return;
    setLoading(true);
    const [staffRes, hrRes] = await Promise.all([
      apiFetch<StaffAndRolesResponse>(`/workspace/businesses/${activeBusiness.id}/staff`),
      apiFetch<HrOverviewResponse>(`/workspace/businesses/${activeBusiness.id}/hr`),
    ]);

    if (staffRes.ok && staffRes.body.data) {
      setStaff(staffRes.body.data.staff);
      setRoles(staffRes.body.data.roles);
    }
    if (hrRes.ok && hrRes.body.data) {
      setCanManageHr(hrRes.body.data.can_manage_hr);
      setProfiles(hrRes.body.data.profiles);
      setLeaves(hrRes.body.data.leaves);
      setPayrollRuns(hrRes.body.data.payroll_runs);
    }
    setLoading(false);
  }, [activeBusiness?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleResetPin = async (member: StaffMemberItem) => {
    const pin = window.prompt(`Enter a new 4-digit POS PIN for ${member.full_name}:`);
    if (!pin) return;
    if (!/^\d{4}$/.test(pin.trim())) {
      toast.error('POS PIN must be exactly 4 digits.', 'Invalid PIN');
      return;
    }

    const res = await apiFetch(`/workspace/staff/${member.id}/pin`, {
      method: 'PATCH',
      body: JSON.stringify({ pos_pin: pin.trim() }),
    });
    if (!res.ok) {
      toast.error(res.body.message || 'Could not update POS PIN.', 'Error');
      return;
    }
    toast.success(`4-digit POS PIN updated for ${member.full_name}.`, 'PIN Saved');
    void loadData();
  };

  const handleToggleStatus = async (member: StaffMemberItem) => {
    const nextActive = !Boolean(Number(member.is_active));
    const res = await apiFetch(`/workspace/staff/${member.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: nextActive }),
    });
    if (!res.ok) {
      toast.error(res.body.message || 'Could not update staff status.', 'Error');
      return;
    }
    toast.success(`${member.full_name} is now ${nextActive ? 'active' : 'suspended'}.`, 'Updated');
    void loadData();
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusiness?.id || !leaveStart || !leaveEnd) return;
    setSubmittingLeave(true);
    const res = await apiFetch(`/workspace/businesses/${activeBusiness.id}/hr/leaves`, {
      method: 'POST',
      body: JSON.stringify({
        leave_type: leaveType,
        start_date: leaveStart,
        end_date: leaveEnd,
        days_count: Number(leaveDays || 1),
        reason: leaveReason,
      }),
    });
    setSubmittingLeave(false);
    if (!res.ok) {
      toast.error(res.body.message || 'Could not submit leave request.', 'Error');
      return;
    }
    toast.success('Leave request submitted.', 'Submitted');
    setLeaveStart('');
    setLeaveEnd('');
    setLeaveDays('1');
    setLeaveReason('');
    void loadData();
  };

  const handleReviewLeave = async (leaveId: string, status: 'approved' | 'rejected') => {
    if (!activeBusiness?.id) return;
    const res = await apiFetch(`/workspace/businesses/${activeBusiness.id}/hr/leaves/${leaveId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      toast.error(res.body.message || 'Action failed.', 'Error');
      return;
    }
    toast.success(`Leave request ${status}.`, 'Updated');
    void loadData();
  };

  const handlePayAndPostPayroll = async (run: PayrollRunItem) => {
    if (!activeBusiness?.id) return;
    const confirmed = window.confirm(
      `Approve and post "${run.period_label}" (Net: ₦${Number(run.total_net).toLocaleString()}) to Accounting & General Ledger?`
    );
    if (!confirmed) return;

    const res = await apiFetch(`/workspace/businesses/${activeBusiness.id}/hr/payroll-runs/${run.id}/pay`, {
      method: 'POST',
    });
    if (!res.ok) {
      toast.error(res.body.message || 'Could not post payroll to ledger.', 'Error');
      return;
    }
    toast.success('Payroll approved and posted to Accounting (Acct 6000, 1010/1000, 2200 & 2300)!', 'Ledger Updated');
    void loadData();
  };

  const handleExportBankCsv = async (run: PayrollRunItem) => {
    if (!activeBusiness?.id) return;
    const res = await apiFetch<{ run: PayrollRunItem; items: Array<Record<string, unknown>> }>(
      `/workspace/businesses/${activeBusiness.id}/hr/payroll-runs/${run.id}`
    );
    if (!res.ok || !res.body.data) return;

    const rows = [
      ['Staff Name', 'Job Title', 'Bank Name', 'Account Number', 'Gross Pay', 'PAYE Tax', 'Employee Pension', 'Other Deductions', 'Net Pay'],
      ...res.body.data.items.map((it) => [
        it.staff_name,
        it.job_title || '',
        it.bank_name || '',
        `'${it.account_number || ''}`,
        it.gross_pay,
        it.paye_tax,
        it.employee_pension,
        it.other_deductions,
        it.net_pay,
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payroll-${run.period_label.toLowerCase().replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!activeBusiness) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Staff, HR &amp; Payroll</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Manage team access, POS PINs, salaries, leave requests, and double-entry payroll for <strong>{activeBusiness.name}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {activeTab === 'payroll' && canManageHr ? (
            <Button type="button" onClick={() => setRunPayrollOpen(true)}>
              <Plus className="w-4 h-4" /> Run Payroll
            </Button>
          ) : (
            <>
              <Button type="button" variant="secondary" onClick={() => setAddRoleOpen(true)}>
                <ShieldPlus className="w-4 h-4" /> Custom Role
              </Button>
              <Button type="button" onClick={() => setAddStaffOpen(true)}>
                <UserPlus className="w-4 h-4" /> Invite Staff
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('access')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
            activeTab === 'access' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Users className="w-3.5 h-3.5" /> Access &amp; POS PINs
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('hr')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
            activeTab === 'hr' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" /> HR &amp; Compensation
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('leaves')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
            activeTab === 'leaves' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" /> Leave Requests
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('payroll')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
            activeTab === 'payroll' ? 'bg-brand-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Banknote className="w-3.5 h-3.5" /> Payroll Runs
        </button>
      </div>

      {loading ? (
        <div className="p-10 text-center text-xs text-slate-500">Loading workspace team &amp; HR data...</div>
      ) : activeTab === 'access' ? (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-700 mr-1">Available Roles:</span>
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setEditingRole(r)}
                className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-brand-50 hover:text-brand-700 text-slate-700 font-semibold transition-colors cursor-pointer"
              >
                {r.name} ({r.permissions.length} perms) &bull; Edit
              </button>
            ))}

          </div>
          <StaffTable
            staff={staff}
            onResetPin={(m) => void handleResetPin(m)}
            onAssignRole={(m) => setAssigningMember(m)}
            onToggleStatus={(m) => void handleToggleStatus(m)}
          />
        </>
      ) : activeTab === 'hr' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="p-4">Employee</th>
                <th className="p-4">Job Title / Type</th>
                <th className="p-4">Base Pay</th>
                <th className="p-4">Allowances</th>
                <th className="p-4">Bank Account</th>
                <th className="p-4">Statutory</th>
                <th className="p-4">Status</th>
                {canManageHr && <th className="p-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profiles.map((p) => {
                const base = Number(p.base_salary || 0);
                const allow = Number(p.housing_allowance || 0) + Number(p.transport_allowance || 0);
                return (
                  <tr key={p.user_id} className="hover:bg-slate-50/70">
                    <td className="p-4">
                      <div className="font-bold text-slate-900">{p.full_name}</div>
                      <div className="text-[11px] text-slate-500">{p.branch_name || 'All Branches'}</div>
                    </td>
                    <td className="p-4">
                      <div className="font-medium text-slate-800">{p.job_title || '—'}</div>
                      <div className="text-[11px] text-slate-400 capitalize">{(p.employment_type || 'full_time').replace('_', ' ')}</div>
                    </td>
                    <td className="p-4 font-semibold text-slate-900">
                      ₦{base.toLocaleString()}
                      <span className="text-[11px] font-normal text-slate-400">/{p.pay_frequency === 'daily' ? 'day' : 'mo'}</span>
                    </td>
                    <td className="p-4 text-slate-600">₦{allow.toLocaleString()}</td>
                    <td className="p-4">
                      {p.account_number ? (
                        <div>
                          <div className="font-medium text-slate-800">{p.bank_name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{p.account_number}</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Not set</span>
                      )}
                    </td>
                    <td className="p-4 space-x-1">
                      {Boolean(Number(p.apply_paye)) && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[11px] font-semibold">PAYE</span>
                      )}
                      {Boolean(Number(p.apply_pension)) && (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-semibold">PENCOM</span>
                      )}
                      {!Number(p.apply_paye) && !Number(p.apply_pension) && <span className="text-slate-400">—</span>}
                    </td>
                    <td className="p-4">
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold capitalize">
                        {p.employment_status.replace('_', ' ')}
                      </span>
                    </td>
                    {canManageHr && (
                      <td className="p-4 text-right">
                        <Button type="button" variant="secondary" onClick={() => setEditingProfile(p)}>
                          Edit Pay &amp; Bank
                        </Button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'leaves' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={(e) => void handleSubmitLeave(e)} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 h-fit">
            <h2 className="text-sm font-bold text-slate-900">Request Time Off</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Leave Type</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as typeof leaveType)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                <option value="annual">Annual Leave</option>
                <option value="sick">Sick Leave</option>
                <option value="casual">Casual Leave</option>
                <option value="maternity">Maternity / Paternity</option>
                <option value="unpaid">Unpaid Leave</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                <input type="date" required value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">End Date</label>
                <input type="date" required value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Total Days</label>
              <input type="number" min="0.5" step="0.5" value={leaveDays} onChange={(e) => setLeaveDays(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason / Handover Note</label>
              <input type="text" value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} placeholder="Optional note" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <Button type="submit" disabled={submittingLeave} className="w-full">
              {submittingLeave ? 'Submitting...' : 'Submit Leave Request'}
            </Button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="p-4">Staff</th>
                  <th className="p-4">Type</th>
                  <th className="p-4">Dates</th>
                  <th className="p-4">Days</th>
                  <th className="p-4">Status</th>
                  {canManageHr && <th className="p-4 text-right">Review</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaves.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">No leave requests recorded yet.</td>
                  </tr>
                ) : (
                  leaves.map((lv) => (
                    <tr key={lv.id}>
                      <td className="p-4 font-semibold text-slate-900">{lv.staff_name}</td>
                      <td className="p-4 capitalize">{lv.leave_type}</td>
                      <td className="p-4 text-slate-600">{lv.start_date} → {lv.end_date}</td>
                      <td className="p-4 font-medium">{lv.days_count}</td>
                      <td className="p-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-semibold capitalize ${
                            lv.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700'
                              : lv.status === 'rejected'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {lv.status}
                        </span>
                      </td>
                      {canManageHr && (
                        <td className="p-4 text-right space-x-1.5">
                          {lv.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleReviewLeave(lv.id, 'approved')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewLeave(lv.id, 'rejected')}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 cursor-pointer"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="p-4">Period</th>
                <th className="p-4">Pay Date</th>
                <th className="p-4">Gross Pay</th>
                <th className="p-4">PAYE (2200)</th>
                <th className="p-4">Pension (2300)</th>
                <th className="p-4">Net Disbursed</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payrollRuns.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-400">
                    No payroll runs yet. Set staff salaries under "HR &amp; Compensation", then click "Run Payroll".
                  </td>
                </tr>
              ) : (
                payrollRuns.map((run) => {
                  const totalPension = Number(run.total_employee_pension || 0) + Number(run.total_employer_pension || 0);
                  return (
                    <tr key={run.id} className="hover:bg-slate-50/70">
                      <td className="p-4 font-bold text-slate-900">{run.period_label}</td>
                      <td className="p-4 text-slate-600">{run.pay_date}</td>
                      <td className="p-4 font-medium">₦{Number(run.total_gross).toLocaleString()}</td>
                      <td className="p-4 text-slate-600">₦{Number(run.total_paye).toLocaleString()}</td>
                      <td className="p-4 text-slate-600">₦{totalPension.toLocaleString()}</td>
                      <td className="p-4 font-bold text-slate-900">₦{Number(run.total_net).toLocaleString()}</td>
                      <td className="p-4">
                        {run.status === 'paid' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Paid &amp; Posted
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold">Draft</span>
                        )}
                      </td>
                      <td className="p-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => void handleExportBankCsv(run)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" /> Bank CSV
                        </button>

                        {run.status === 'draft' && canManageHr && (
                          <Button type="button" onClick={() => void handlePayAndPostPayroll(run)}>
                            Approve &amp; Post to Ledger
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <AddStaffModal
        open={addStaffOpen}
        businessId={activeBusiness.id}
        branches={activeBusiness.branches}
        roles={roles}
        onClose={() => setAddStaffOpen(false)}
        onCreated={() => void loadData()}
      />

      <CustomRoleModal
        open={addRoleOpen}
        businessId={activeBusiness.id}
        onClose={() => setAddRoleOpen(false)}
        onCreated={() => void loadData()}
      />

      <RolePermissionsModal 
        open={Boolean(editingRole)} 
        businessId={activeBusiness.id} 
        role={editingRole} onClose={() => setEditingRole(null)} 
        onSaved={() => void loadData()} 
      />

      <HrProfileModal
        open={Boolean(editingProfile)}
        businessId={activeBusiness.id}
        branches={activeBusiness.branches}
        profile={editingProfile}
        onClose={() => setEditingProfile(null)}
        onSaved={() => void loadData()}
      />

      <RunPayrollModal
        open={runPayrollOpen}
        businessId={activeBusiness.id}
        branches={activeBusiness.branches}
        profiles={profiles}
        onClose={() => setRunPayrollOpen(false)}
        onCreated={() => void loadData()}
      />


      <AssignStaffRoleModal 
        open={Boolean(assigningMember)} 
        businessId={activeBusiness.id} 
        branches={activeBusiness.branches} 
        roles={roles} member={assigningMember} 
        onClose={() => setAssigningMember(null)} 
        onSaved={() => void loadData()} 
      />
    </div>
  );
}
