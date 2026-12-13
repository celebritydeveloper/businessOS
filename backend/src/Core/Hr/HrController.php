<?php

declare(strict_types=1);

namespace App\Core\Hr;

use App\Core\Http\JsonResponder;
use App\Core\Security\AuditLogger;
use App\Core\Security\PermissionService;
use PDO;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Ramsey\Uuid\Uuid;

final class HrController {
    public function __construct(
        private PDO $pdo,
        private HrPayrollService $payrollService,
        private AuditLogger $audit,
        private PermissionService $perms
    ) {}

    public function getOverview(Request $request, Response $response, array $args): Response {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $userId = (string) $request->getAttribute('auth_user_id');
        $isOwner = (bool) $request->getAttribute('auth_is_owner');
        $businessId = (string) ($args['businessId'] ?? '');

        if (!$this->verifyBusiness($businessId, $accountId)) {
            return JsonResponder::error($response, 'Business not found.', 'NOT_FOUND', 404);
        }

        $canManage = $this->perms->hasPermission($userId, $isOwner, $businessId, 'staff.manage');

        // 1. Staff members + HR profiles
        $staffStmt = $this->pdo->prepare("
            SELECT DISTINCT
                u.id AS user_id,
                u.full_name,
                u.email,
                u.is_owner,
                hp.id AS profile_id,
                hp.branch_id,
                br.name AS branch_name,
                hp.job_title,
                hp.employment_type,
                hp.pay_frequency,
                hp.base_salary,
                hp.housing_allowance,
                hp.transport_allowance,
                hp.bank_name,
                hp.account_number,
                hp.account_name,
                hp.tax_id,
                hp.pension_pin,
                hp.apply_paye,
                hp.apply_pension,
                hp.hire_date,
                COALESCE(hp.employment_status, 'active') AS employment_status
            FROM users u
            INNER JOIN user_branch_roles ubr ON ubr.user_id = u.id
            INNER JOIN branches b ON b.id = ubr.branch_id AND b.business_id = :bid
            LEFT JOIN staff_hr_profiles hp ON hp.user_id = u.id AND hp.business_id = :bid2
            LEFT JOIN branches br ON br.id = hp.branch_id
            WHERE u.account_id = :aid
            ORDER BY u.is_owner DESC, u.full_name ASC
        ");
        $staffStmt->execute([':bid' => $businessId, ':bid2' => $businessId, ':aid' => $accountId]);
        $profiles = $staffStmt->fetchAll();

        if (!$canManage) {
            // Non-managers only see their own compensation details
            $profiles = array_values(array_filter($profiles, fn($p) => $p['user_id'] === $userId));
        }

        // 2. Leave requests (Managers see all; staff see their own)
        $leaveSql = "
            SELECT lr.*, u.full_name AS staff_name, br.name AS branch_name
            FROM staff_leave_requests lr
            INNER JOIN users u ON u.id = lr.user_id
            LEFT JOIN branches br ON br.id = lr.branch_id
            WHERE lr.business_id = :bid
        ";
        $leaveParams = [':bid' => $businessId];
        if (!$canManage) {
            $leaveSql .= " AND lr.user_id = :uid";
            $leaveParams[':uid'] = $userId;
        }
        $leaveSql .= " ORDER BY lr.created_at DESC LIMIT 100";
        $leaveStmt = $this->pdo->prepare($leaveSql);
        $leaveStmt->execute($leaveParams);
        $leaves = $leaveStmt->fetchAll();

        // 3. Payroll runs (Managers / Accounting only)
        $runs = [];
        if ($canManage || $this->perms->hasPermission($userId, $isOwner, $businessId, 'accounting.view')) {
            $runStmt = $this->pdo->prepare("
                SELECT pr.*, br.name AS branch_name
                FROM payroll_runs pr
                LEFT JOIN branches br ON br.id = pr.branch_id
                WHERE pr.business_id = :bid
                ORDER BY pr.pay_date DESC, pr.created_at DESC
                LIMIT 50
            ");
            $runStmt->execute([':bid' => $businessId]);
            $runs = $runStmt->fetchAll();
        }

        return JsonResponder::success($response, [
            'can_manage_hr' => $canManage,
            'profiles'      => $profiles,
            'leaves'        => $leaves,
            'payroll_runs'  => $runs,
        ]);
    }

    public function upsertProfile(Request $request, Response $response, array $args): Response {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $userId = (string) $request->getAttribute('auth_user_id');
        $isOwner = (bool) $request->getAttribute('auth_is_owner');
        $businessId = (string) ($args['businessId'] ?? '');
        $targetUserId = (string) ($args['staffUserId'] ?? '');
        $body = (array) ($request->getParsedBody() ?? []);

        if (!$this->verifyBusiness($businessId, $accountId)) {
            return JsonResponder::error($response, 'Business not found.', 'NOT_FOUND', 404);
        }
        if (!$this->perms->hasPermission($userId, $isOwner, $businessId, 'staff.manage')) {
            return JsonResponder::error($response, 'You do not have permission to manage HR profiles.', 'FORBIDDEN', 403);
        }

        $empType = in_array(($body['employment_type'] ?? ''), ['full_time', 'part_time', 'contract', 'casual'], true)
            ? $body['employment_type']
            : 'full_time';
        $payFreq = ($body['pay_frequency'] ?? 'monthly') === 'daily' ? 'daily' : 'monthly';
        $status = in_array(($body['employment_status'] ?? ''), ['active', 'on_leave', 'suspended', 'terminated'], true)
            ? $body['employment_status']
            : 'active';

        $baseSalary = max(0.0, round((float) ($body['base_salary'] ?? 0), 2));
        $housing = max(0.0, round((float) ($body['housing_allowance'] ?? 0), 2));
        $transport = max(0.0, round((float) ($body['transport_allowance'] ?? 0), 2));
        $branchId = trim((string) ($body['branch_id'] ?? '')) ?: null;
        $jobTitle = trim((string) ($body['job_title'] ?? '')) ?: null;
        $bankName = trim((string) ($body['bank_name'] ?? '')) ?: null;
        $accountNumber = trim((string) ($body['account_number'] ?? '')) ?: null;
        $accountName = trim((string) ($body['account_name'] ?? '')) ?: null;
        $taxId = trim((string) ($body['tax_id'] ?? '')) ?: null;
        $pensionPin = trim((string) ($body['pension_pin'] ?? '')) ?: null;
        $applyPaye = !empty($body['apply_paye']) ? 1 : 0;
        $applyPension = !empty($body['apply_pension']) ? 1 : 0;
        $hireDate = trim((string) ($body['hire_date'] ?? '')) ?: null;

        $profileId = Uuid::uuid4()->toString();
        $stmt = $this->pdo->prepare("
            INSERT INTO staff_hr_profiles (
                id, business_id, user_id, branch_id, job_title, employment_type, pay_frequency,
                base_salary, housing_allowance, transport_allowance, bank_name, account_number,
                account_name, tax_id, pension_pin, apply_paye, apply_pension, hire_date, employment_status
            ) VALUES (
                :id, :bid, :uid, :brid, :title, :etype, :pfreq,
                :base, :housing, :transport, :bname, :acctnum,
                :acctname, :tid, :ppin, :paye, :pension, :hdate, :status
            )
            ON DUPLICATE KEY UPDATE
                branch_id = VALUES(branch_id),
                job_title = VALUES(job_title),
                employment_type = VALUES(employment_type),
                pay_frequency = VALUES(pay_frequency),
                base_salary = VALUES(base_salary),
                housing_allowance = VALUES(housing_allowance),
                transport_allowance = VALUES(transport_allowance),
                bank_name = VALUES(bank_name),
                account_number = VALUES(account_number),
                account_name = VALUES(account_name),
                tax_id = VALUES(tax_id),
                pension_pin = VALUES(pension_pin),
                apply_paye = VALUES(apply_paye),
                apply_pension = VALUES(apply_pension),
                hire_date = VALUES(hire_date),
                employment_status = VALUES(employment_status)
        ");
        $stmt->execute([
            ':id'        => $profileId,
            ':bid'       => $businessId,
            ':uid'       => $targetUserId,
            ':brid'      => $branchId,
            ':title'     => $jobTitle ? substr($jobTitle, 0, 100) : null,
            ':etype'     => $empType,
            ':pfreq'     => $payFreq,
            ':base'      => $baseSalary,
            ':housing'   => $housing,
            ':transport' => $transport,
            ':bname'     => $bankName ? substr($bankName, 0, 100) : null,
            ':acctnum'   => $accountNumber ? substr($accountNumber, 0, 20) : null,
            ':acctname'  => $accountName ? substr($accountName, 0, 150) : null,
            ':tid'       => $taxId ? substr($taxId, 0, 50) : null,
            ':ppin'      => $pensionPin ? substr($pensionPin, 0, 50) : null,
            ':paye'      => $applyPaye,
            ':pension'   => $applyPension,
            ':hdate'     => $hireDate,
            ':status'    => $status,
        ]);

        $this->audit->log($accountId, 'hr.profile_updated', $userId, $businessId, $branchId, 'user', $targetUserId, null, [
            'base_salary' => $baseSalary,
            'status'      => $status,
        ]);

        return JsonResponder::success($response, ['saved' => true]);
    }

    public function requestLeave(Request $request, Response $response, array $args): Response {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $userId = (string) $request->getAttribute('auth_user_id');
        $isOwner = (bool) $request->getAttribute('auth_is_owner');
        $businessId = (string) ($args['businessId'] ?? '');
        $body = (array) ($request->getParsedBody() ?? []);

        if (!$this->verifyBusiness($businessId, $accountId)) {
            return JsonResponder::error($response, 'Business not found.', 'NOT_FOUND', 404);
        }

        $canManage = $this->perms->hasPermission($userId, $isOwner, $businessId, 'staff.manage');
        $targetUserId = ($canManage && !empty($body['user_id'])) ? trim((string) $body['user_id']) : $userId;

        $leaveType = in_array(($body['leave_type'] ?? ''), ['annual', 'sick', 'casual', 'maternity', 'unpaid'], true)
            ? $body['leave_type']
            : 'annual';
        $startDate = trim((string) ($body['start_date'] ?? ''));
        $endDate = trim((string) ($body['end_date'] ?? ''));
        $daysCount = max(0.5, round((float) ($body['days_count'] ?? 1), 1));
        $reason = trim((string) ($body['reason'] ?? '')) ?: null;
        $branchId = trim((string) ($body['branch_id'] ?? '')) ?: null;

        if ($startDate === '' || $endDate === '') {
            return JsonResponder::error($response, 'Start date and end date are required.', 'VALIDATION_ERROR', 422);
        }

        $leaveId = Uuid::uuid4()->toString();
        $this->pdo->prepare("
            INSERT INTO staff_leave_requests (id, business_id, branch_id, user_id, leave_type, start_date, end_date, days_count, reason, status)
            VALUES (:id, :bid, :brid, :uid, :ltype, :sdate, :edate, :days, :reason, 'pending')
        ")->execute([
            ':id'     => $leaveId,
            ':bid'    => $businessId,
            ':brid'   => $branchId,
            ':uid'    => $targetUserId,
            ':ltype'  => $leaveType,
            ':sdate'  => $startDate,
            ':edate'  => $endDate,
            ':days'   => $daysCount,
            ':reason' => $reason ? substr($reason, 0, 255) : null,
        ]);

        return JsonResponder::success($response, ['leave_id' => $leaveId], 201);
    }

    public function reviewLeave(Request $request, Response $response, array $args): Response {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $userId = (string) $request->getAttribute('auth_user_id');
        $isOwner = (bool) $request->getAttribute('auth_is_owner');
        $businessId = (string) ($args['businessId'] ?? '');
        $leaveId = (string) ($args['leaveId'] ?? '');
        $body = (array) ($request->getParsedBody() ?? []);

        if (!$this->verifyBusiness($businessId, $accountId)) {
            return JsonResponder::error($response, 'Business not found.', 'NOT_FOUND', 404);
        }
        if (!$this->perms->hasPermission($userId, $isOwner, $businessId, 'staff.manage')) {
            return JsonResponder::error($response, 'Only managers can approve or reject leave.', 'FORBIDDEN', 403);
        }

        $status = ($body['status'] ?? '') === 'approved' ? 'approved' : 'rejected';
        $this->pdo->prepare("
            UPDATE staff_leave_requests
            SET status = :status, reviewed_by_user_id = :uid, reviewed_at = NOW()
            WHERE id = :id AND business_id = :bid
        ")->execute([
            ':status' => $status,
            ':uid'    => $userId,
            ':id'     => $leaveId,
            ':bid'    => $businessId,
        ]);

        return JsonResponder::success($response, ['status' => $status]);
    }

    public function createPayrollRun(Request $request, Response $response, array $args): Response {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $userId = (string) $request->getAttribute('auth_user_id');
        $isOwner = (bool) $request->getAttribute('auth_is_owner');
        $businessId = (string) ($args['businessId'] ?? '');
        $body = (array) ($request->getParsedBody() ?? []);

        if (!$this->verifyBusiness($businessId, $accountId)) {
            return JsonResponder::error($response, 'Business not found.', 'NOT_FOUND', 404);
        }
        if (!$this->perms->hasPermission($userId, $isOwner, $businessId, 'staff.manage')) {
            return JsonResponder::error($response, 'You do not have permission to run payroll.', 'FORBIDDEN', 403);
        }

        $periodLabel = trim((string) ($body['period_label'] ?? gmdate('F Y')));
        $payDate = trim((string) ($body['pay_date'] ?? gmdate('Y-m-d')));
        $branchId = trim((string) ($body['branch_id'] ?? '')) ?: null;
        $paymentCode = ($body['payment_account_code'] ?? '1010') === '1000' ? '1000' : '1010';
        $customItems = is_array($body['items'] ?? null) ? $body['items'] : [];

        if (empty($customItems)) {
            return JsonResponder::error($response, 'At least one staff member must be included in the payroll run.', 'VALIDATION_ERROR', 422);
        }

        $runId = Uuid::uuid4()->toString();
        $totGross = 0.0;
        $totPaye = 0.0;
        $totEmpPension = 0.0;
        $totErPension = 0.0;
        $totOtherDed = 0.0;
        $totNet = 0.0;

        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare("
                INSERT INTO payroll_runs (
                    id, business_id, branch_id, period_label, pay_date, payment_account_code, status, created_by_user_id
                ) VALUES (:id, :bid, :brid, :plabel, :pdate, :pcode, 'draft', :uid)
            ")->execute([
                ':id'     => $runId,
                ':bid'    => $businessId,
                ':brid'   => $branchId,
                ':plabel' => substr($periodLabel, 0, 60),
                ':pdate'  => $payDate,
                ':pcode'  => $paymentCode,
                ':uid'    => $userId,
            ]);

            $itemStmt = $this->pdo->prepare("
                INSERT INTO payroll_run_items (
                    id, payroll_run_id, user_id, staff_name, job_title, bank_name, account_number,
                    days_worked, basic_pay, allowances, bonuses, gross_pay, paye_tax,
                    employee_pension, employer_pension, other_deductions, net_pay
                ) VALUES (
                    :id, :rid, :uid, :sname, :jtitle, :bname, :acct,
                    :days, :basic, :allow, :bonus, :gross, :paye,
                    :emppen, :erpen, :otherded, :net
                )
            ");

            foreach ($customItems as $row) {
                $staffUid = trim((string) ($row['user_id'] ?? ''));
                $staffName = trim((string) ($row['staff_name'] ?? 'Staff'));
                if ($staffUid === '') continue;

                $daysWorked = max(0.0, round((float) ($row['days_worked'] ?? 30), 1));
                $basicPay = max(0.0, round((float) ($row['basic_pay'] ?? 0), 2));
                $allowances = max(0.0, round((float) ($row['allowances'] ?? 0), 2));
                $bonuses = max(0.0, round((float) ($row['bonuses'] ?? 0), 2));
                $otherDed = max(0.0, round((float) ($row['other_deductions'] ?? 0), 2));
                $applyPaye = !empty($row['apply_paye']);
                $applyPension = !empty($row['apply_pension']);

                $calc = $this->payrollService->calculatePayItem(
                    $basicPay,
                    $allowances,
                    $bonuses,
                    $otherDed,
                    $applyPaye,
                    $applyPension
                );

                $itemStmt->execute([
                    ':id'       => Uuid::uuid4()->toString(),
                    ':rid'      => $runId,
                    ':uid'      => $staffUid,
                    ':sname'    => substr($staffName, 0, 150),
                    ':jtitle'   => !empty($row['job_title']) ? substr((string) $row['job_title'], 0, 100) : null,
                    ':bname'    => !empty($row['bank_name']) ? substr((string) $row['bank_name'], 0, 100) : null,
                    ':acct'     => !empty($row['account_number']) ? substr((string) $row['account_number'], 0, 20) : null,
                    ':days'     => $daysWorked,
                    ':basic'    => $basicPay,
                    ':allow'    => $allowances,
                    ':bonus'    => $bonuses,
                    ':gross'    => $calc['gross_pay'],
                    ':paye'     => $calc['paye_tax'],
                    ':emppen'   => $calc['employee_pension'],
                    ':erpen'    => $calc['employer_pension'],
                    ':otherded' => $otherDed,
                    ':net'      => $calc['net_pay'],
                ]);

                $totGross += $calc['gross_pay'];
                $totPaye += $calc['paye_tax'];
                $totEmpPension += $calc['employee_pension'];
                $totErPension += $calc['employer_pension'];
                $totOtherDed += $otherDed;
                $totNet += $calc['net_pay'];
            }

            $this->pdo->prepare("
                UPDATE payroll_runs SET
                    total_gross = :gross,
                    total_paye = :paye,
                    total_employee_pension = :emppen,
                    total_employer_pension = :erpen,
                    total_other_deductions = :otherded,
                    total_net = :net
                WHERE id = :id
            ")->execute([
                ':gross'    => round($totGross, 2),
                ':paye'     => round($totPaye, 2),
                ':emppen'   => round($totEmpPension, 2),
                ':erpen'    => round($totErPension, 2),
                ':otherded' => round($totOtherDed, 2),
                ':net'      => round($totNet, 2),
                ':id'       => $runId,
            ]);

            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            return JsonResponder::error($response, $e->getMessage(), 'PAYROLL_ERROR', 422);
        }

        $this->audit->log($accountId, 'hr.payroll_created', $userId, $businessId, $branchId, 'payroll_run', $runId, null, [
            'period'    => $periodLabel,
            'total_net' => round($totNet, 2),
        ]);

        return JsonResponder::success($response, ['payroll_run_id' => $runId], 201);
    }

    public function getPayrollRunDetail(Request $request, Response $response, array $args): Response  {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $userId = (string) $request->getAttribute('auth_user_id');
        $isOwner = (bool) $request->getAttribute('auth_is_owner');
        $businessId = (string) ($args['businessId'] ?? '');
        $runId = (string) ($args['runId'] ?? '');

        if (!$this->verifyBusiness($businessId, $accountId)) {
            return JsonResponder::error($response, 'Business not found.', 'NOT_FOUND', 404);
        }
        if (
            !$this->perms->hasPermission($userId, $isOwner, $businessId, 'staff.manage')
            && !$this->perms->hasPermission($userId, $isOwner, $businessId, 'accounting.view')
        ) {
            return JsonResponder::error($response, 'Access denied.', 'FORBIDDEN', 403);
        }

        $runStmt = $this->pdo->prepare("SELECT * FROM payroll_runs WHERE id = :id AND business_id = :bid LIMIT 1");
        $runStmt->execute([':id' => $runId, ':bid' => $businessId]);
        $run = $runStmt->fetch();
        if (!$run) {
            return JsonResponder::error($response, 'Payroll run not found.', 'NOT_FOUND', 404);
        }

        $itemsStmt = $this->pdo->prepare("SELECT * FROM payroll_run_items WHERE payroll_run_id = :rid ORDER BY staff_name ASC");
        $itemsStmt->execute([':rid' => $runId]);

        return JsonResponder::success($response, [
            'run'   => $run,
            'items' => $itemsStmt->fetchAll(),
        ]);
    }

    public function approveAndPayPayroll(Request $request, Response $response, array $args): Response {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $userId = (string) $request->getAttribute('auth_user_id');
        $isOwner = (bool) $request->getAttribute('auth_is_owner');
        $businessId = (string) ($args['businessId'] ?? '');
        $runId = (string) ($args['runId'] ?? '');

        if (!$this->verifyBusiness($businessId, $accountId)) {
            return JsonResponder::error($response, 'Business not found.', 'NOT_FOUND', 404);
        }
        if (
            !$this->perms->hasPermission($userId, $isOwner, $businessId, 'staff.manage')
            && !$this->perms->hasPermission($userId, $isOwner, $businessId, 'accounting.view')
        ) {
            return JsonResponder::error($response, 'Permission denied.', 'FORBIDDEN', 403);
        }

        $this->pdo->beginTransaction();
        try {
            $entryId = $this->payrollService->postPayrollToLedger($businessId, $runId);
            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            return JsonResponder::error($response, $e->getMessage(), 'PAYROLL_POST_ERROR', 422);
        }

        $this->audit->log($accountId, 'hr.payroll_paid', $userId, $businessId, null, 'payroll_run', $runId, null, [
            'journal_entry_id' => $entryId,
        ]);

        return JsonResponder::success($response, ['status' => 'paid', 'journal_entry_id' => $entryId]);
    }

    private function verifyBusiness(string $businessId, string $accountId): bool {
        $stmt = $this->pdo->prepare("SELECT id FROM businesses WHERE id = :bid AND account_id = :aid AND is_active = 1 LIMIT 1");
        $stmt->execute([':bid' => $businessId, ':aid' => $accountId]);
        return (bool) $stmt->fetch();
    }
}
