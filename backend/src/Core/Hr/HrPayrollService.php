<?php

declare(strict_types=1);

namespace App\Core\Hr;

use PDO;
use Ramsey\Uuid\Uuid;

final class HrPayrollService
{
    public function __construct(private PDO $pdo) {}

    /**
     * Calculates monthly statutory deductions (Nigerian Finance Act / PENCOM standard).
     */
    public function calculatePayItem(
        float $basicPay,
        float $allowances,
        float $bonuses,
        float $otherDeductions,
        bool $applyPaye,
        bool $applyPension
    ): array {
        $gross = round($basicPay + $allowances + $bonuses, 2);

        // PENCOM: 8% Employee + 10% Employer on Basic + Housing + Transport
        $pensionable = max(0.0, $basicPay + $allowances);
        $employeePension = $applyPension ? round($pensionable * 0.08, 2) : 0.0;
        $employerPension = $applyPension ? round($pensionable * 0.10, 2) : 0.0;

        // Simplified annualized Nigerian PITA progressive PAYE tax bands
        $payeMonthly = 0.0;
        if ($applyPaye && $gross > 0) {
            $annualGross = $gross * 12;
            $annualPension = $employeePension * 12;
            $cra = max(200000.0, $annualGross * 0.01) + ($annualGross * 0.20);
            $taxable = max(0.0, $annualGross - $annualPension - $cra);

            $bands = [
                [300000.0, 0.07],
                [300000.0, 0.11],
                [500000.0, 0.15],
                [500000.0, 0.19],
                [1600000.0, 0.21],
                [PHP_FLOAT_MAX, 0.24],
            ];
            $annualTax = 0.0;
            $remaining = $taxable;
            foreach ($bands as [$limit, $rate]) {
                if ($remaining <= 0) break;
                $chunk = min($remaining, $limit);
                $annualTax += $chunk * $rate;
                $remaining -= $chunk;
            }
            $payeMonthly = round($annualTax / 12, 2);
        }

        $netPay = round(max(0.0, $gross - $payeMonthly - $employeePension - $otherDeductions), 2);

        return [
            'gross_pay'        => $gross,
            'paye_tax'         => $payeMonthly,
            'employee_pension' => $employeePension,
            'employer_pension' => $employerPension,
            'net_pay'          => $netPay,
        ];
    }

    /**
     * Marks a draft payroll run as paid and posts balanced double-entry lines to General Ledger.
     */
    public function postPayrollToLedger(string $businessId, string $runId): string {
        $runStmt = $this->pdo->prepare("SELECT * FROM payroll_runs WHERE id = :id AND business_id = :bid LIMIT 1");
        $runStmt->execute([':id' => $runId, ':bid' => $businessId]);
        $run = $runStmt->fetch();
        if (!$run) {
            throw new \RuntimeException('Payroll run not found.');
        }
        if ($run['status'] === 'paid') {
            throw new \RuntimeException('Payroll run has already been paid and posted.');
        }

        $gross = (float) $run['total_gross'];
        $paye = (float) $run['total_paye'];
        $empPension = (float) $run['total_employee_pension'];
        $erPension = (float) $run['total_employer_pension'];
        $otherDed = (float) $run['total_other_deductions'];
        $net = (float) $run['total_net'];

        // Ensure liability accounts exist even on legacy businesses
        $this->ensurePayrollAccounts($businessId);

        $entryId = Uuid::uuid4()->toString();
        $postedAt = $run['pay_date'] . ' ' . gmdate('H:i:s');
        $memo = "Payroll Run ({$run['period_label']}) - Net Paid: ₦" . number_format($net, 2);

        $this->pdo->prepare("
            INSERT INTO journal_entries (id, business_id, branch_id, reference_type, reference_id, memo, posted_at)
            VALUES (:id, :bid, :brid, 'payroll', :rid, :memo, :at)
        ")->execute([
            ':id'   => $entryId,
            ':bid'  => $businessId,
            ':brid' => $run['branch_id'] ?: null,
            ':rid'  => $runId,
            ':memo' => substr($memo, 0, 250),
            ':at'   => $postedAt,
        ]);

        $lineStmt = $this->pdo->prepare("
            INSERT INTO journal_lines (id, journal_entry_id, account_code, debit, credit)
            VALUES (:id, :eid, :code, :dr, :cr)
        ");

        // 1. Debit 6000 (Staff Salaries & Wages) for Total Gross + Employer Pension (less non-statutory deductions)
        $totalSalaryExpense = round(($gross - $otherDed) + $erPension, 2);
        if ($totalSalaryExpense > 0) {
            $lineStmt->execute([
                ':id' => Uuid::uuid4()->toString(),
                ':eid' => $entryId,
                ':code' => '6000',
                ':dr' => $totalSalaryExpense,
                ':cr' => 0.0,
            ]);
        }

        // 2. Credit 1000/1010 (Cash/Bank) for Net Pay disbursed
        if ($net > 0) {
            $payCode = $run['payment_account_code'] === '1000' ? '1000' : '1010';
            $lineStmt->execute([
                ':id' => Uuid::uuid4()->toString(),
                ':eid' => $entryId,
                ':code' => $payCode,
                ':dr' => 0.0,
                ':cr' => $net,
            ]);
        }

        // 3. Credit 2200 (PAYE Tax Payable)
        if ($paye > 0) {
            $lineStmt->execute([
                ':id' => Uuid::uuid4()->toString(),
                ':eid' => $entryId,
                ':code' => '2200',
                ':dr' => 0.0,
                ':cr' => $paye,
            ]);
        }

        // 4. Credit 2300 (Pension Payable = Employee 8% + Employer 10%)
        $totalPension = round($empPension + $erPension, 2);
        if ($totalPension > 0) {
            $lineStmt->execute([
                ':id' => Uuid::uuid4()->toString(),
                ':eid' => $entryId,
                ':code' => '2300',
                ':dr' => 0.0,
                ':cr' => $totalPension,
            ]);
        }

        $this->pdo->prepare("
            UPDATE payroll_runs
            SET status = 'paid', journal_entry_id = :jeid, paid_at = NOW()
            WHERE id = :id
        ")->execute([':jeid' => $entryId, ':id' => $runId]);

        return $entryId;
    }

    private function ensurePayrollAccounts(string $businessId): void {
        $stmt = $this->pdo->prepare("
            INSERT IGNORE INTO chart_of_accounts (id, business_id, code, name, description, account_type)
            VALUES (:id, :bid, :code, :name, :desc, 'liability')
        ");
        $stmt->execute([
            ':id' => Uuid::uuid4()->toString(),
            ':bid' => $businessId,
            ':code' => '2200',
            ':name' => 'PAYE Tax Payable',
            ':desc' => 'Employee income tax withheld for remittance to State IRS',
        ]);
        $stmt->execute([
            ':id' => Uuid::uuid4()->toString(),
            ':bid' => $businessId,
            ':code' => '2300',
            ':name' => 'Pension & Statutory Deductions Payable',
            ':desc' => 'Employee and employer PENCOM pension contributions payable',
        ]);
    }
}
