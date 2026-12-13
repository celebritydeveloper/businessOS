import type { Branch } from '../../core/types';

export interface BusinessRoleItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  permissions: string[];
  is_system: number | boolean;
}

export interface StaffMemberItem {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_owner: number | boolean;
  is_active: number | boolean;
  has_pos_pin: number | boolean;
  branch_id: string | null;
  branch_name: string | null;
  role_slug: string | null;
  role_id: string | null;
  role_name: string | null;
}

export interface StaffAndRolesResponse {
  roles: BusinessRoleItem[];
  staff: StaffMemberItem[];
}

export interface PermissionOption {
  key: string;
  label: string;
}

export const AVAILABLE_PERMISSIONS: PermissionOption[] = [
  { key: 'dashboard.view', label: 'View Branch Dashboard & KPIs' },
  { key: 'pos.sell', label: 'POS Checkout & Sales' },
  { key: 'sales.view', label: 'View Sales & Reprint Receipts' },
  { key: 'farm.manage', label: 'Manage Livestock & Crop Cycles' },
  { key: 'projects.manage', label: 'Manage Creative Projects & Retainers' },
  { key: 'catalog.manage', label: 'Add / Edit Catalog Items' },
  { key: 'inventory.restock', label: 'Restock & Adjust Inventory' },
  { key: 'transfers.manage', label: 'Dispatch & Receive Stock Transfers' },
  { key: 'batches.manage', label: 'Pharmacy Batch & FEFO Expiry Control' },
  { key: 'staff.manage', label: 'Manage Staff & 4-Digit POS PINs' },
  { key: 'contacts.manage', label: 'Manage Customers, Credit & Suppliers' },
  { key: 'audit.view', label: 'View Activity Audit Logs' },
  { key: 'accounting.view', label: 'View Accounting, Trial Balance & P&L' },
  { key: 'billing.manage', label: 'Manage Subscription & Billing' },
  { key: 'settings.manage', label: 'Edit Business Branding & Settings' },
];

export interface AddStaffModalProps {
  open: boolean;
  businessId: string;
  branches: Branch[];
  roles: BusinessRoleItem[];
  onClose: () => void;
  onCreated: () => void;
}

export interface CustomRoleModalProps {
  open: boolean;
  businessId: string;
  onClose: () => void;
  onCreated: () => void;
}

export interface ActivityLogItem {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  ip_address: string | null;
  created_at: string;
  actor_name: string | null;
  actor_role?: string | null;
  branch_name: string | null;
}

export interface ActivityLogsResponse {
  logs: ActivityLogItem[];
}

export interface StaffTableProps {
  staff: StaffMemberItem[];
  onResetPin: (member: StaffMemberItem) => void;
  onToggleStatus: (member: StaffMemberItem) => void;
}


export interface HrProfileItem {
  user_id: string;
  full_name: string;
  email: string;
  is_owner: number | boolean;
  profile_id: string | null;
  branch_id: string | null;
  branch_name: string | null;
  job_title: string | null;
  employment_type: 'full_time' | 'part_time' | 'contract' | 'casual' | null;
  pay_frequency: 'monthly' | 'daily' | null;
  base_salary: string | number | null;
  housing_allowance: string | number | null;
  transport_allowance: string | number | null;
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  tax_id: string | null;
  pension_pin: string | null;
  apply_paye: number | boolean | null;
  apply_pension: number | boolean | null;
  hire_date: string | null;
  employment_status: 'active' | 'on_leave' | 'suspended' | 'terminated';
}

export interface LeaveRequestItem {
  id: string;
  user_id: string;
  staff_name: string;
  branch_name: string | null;
  leave_type: 'annual' | 'sick' | 'casual' | 'maternity' | 'unpaid';
  start_date: string;
  end_date: string;
  days_count: string | number;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export interface PayrollRunItem {
  id: string;
  branch_id: string | null;
  branch_name: string | null;
  period_label: string;
  pay_date: string;
  payment_account_code: string;
  status: 'draft' | 'paid';
  total_gross: string | number;
  total_paye: string | number;
  total_employee_pension: string | number;
  total_employer_pension: string | number;
  total_other_deductions: string | number;
  total_net: string | number;
  journal_entry_id: string | null;
  paid_at: string | null;
}

export interface HrOverviewResponse {
  can_manage_hr: boolean;
  profiles: HrProfileItem[];
  leaves: LeaveRequestItem[];
  payroll_runs: PayrollRunItem[];
}


export interface StaffTableProps {
  staff: StaffMemberItem[];
  onResetPin: (member: StaffMemberItem) => void;
  onToggleStatus: (member: StaffMemberItem) => void;
  onAssignRole: (member: StaffMemberItem) => void;
}


