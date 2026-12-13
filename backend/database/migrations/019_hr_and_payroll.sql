-- 019_hr_and_payroll.sql

CREATE TABLE IF NOT EXISTS `staff_hr_profiles` (
    `id` CHAR(36) NOT NULL PRIMARY KEY,
    `business_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NULL,
    `job_title` VARCHAR(100) NULL,
    `employment_type` ENUM('full_time', 'part_time', 'contract', 'casual') NOT NULL DEFAULT 'full_time',
    `pay_frequency` ENUM('monthly', 'daily') NOT NULL DEFAULT 'monthly',
    `base_salary` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `housing_allowance` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `transport_allowance` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `bank_name` VARCHAR(100) NULL,
    `account_number` VARCHAR(20) NULL,
    `account_name` VARCHAR(150) NULL,
    `tax_id` VARCHAR(50) NULL,
    `pension_pin` VARCHAR(50) NULL,
    `apply_paye` TINYINT(1) NOT NULL DEFAULT 0,
    `apply_pension` TINYINT(1) NOT NULL DEFAULT 0,
    `hire_date` DATE NULL,
    `employment_status` ENUM('active', 'on_leave', 'suspended', 'terminated') NOT NULL DEFAULT 'active',
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_hr_profile_biz_user` (`business_id`, `user_id`),
    CONSTRAINT `fk_hr_prof_business` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_hr_prof_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_hr_prof_branch` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `staff_leave_requests` (
    `id` CHAR(36) NOT NULL PRIMARY KEY,
    `business_id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NULL,
    `user_id` CHAR(36) NOT NULL,
    `leave_type` ENUM('annual', 'sick', 'casual', 'maternity', 'unpaid') NOT NULL DEFAULT 'annual',
    `start_date` DATE NOT NULL,
    `end_date` DATE NOT NULL,
    `days_count` DECIMAL(5, 1) NOT NULL DEFAULT 1.0,
    `reason` VARCHAR(255) NULL,
    `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    `reviewed_by_user_id` CHAR(36) NULL,
    `reviewed_at` TIMESTAMP NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `fk_leave_business` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_leave_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payroll_runs` (
    `id` CHAR(36) NOT NULL PRIMARY KEY,
    `business_id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NULL,
    `period_label` VARCHAR(60) NOT NULL,
    `pay_date` DATE NOT NULL,
    `payment_account_code` VARCHAR(20) NOT NULL DEFAULT '1010',
    `status` ENUM('draft', 'paid') NOT NULL DEFAULT 'draft',
    `total_gross` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `total_paye` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `total_employee_pension` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `total_employer_pension` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `total_other_deductions` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `total_net` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `journal_entry_id` CHAR(36) NULL,
    `created_by_user_id` CHAR(36) NOT NULL,
    `paid_at` TIMESTAMP NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `fk_payroll_business` FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_payroll_branch` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payroll_run_items` (
    `id` CHAR(36) NOT NULL PRIMARY KEY,
    `payroll_run_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `staff_name` VARCHAR(150) NOT NULL,
    `job_title` VARCHAR(100) NULL,
    `bank_name` VARCHAR(100) NULL,
    `account_number` VARCHAR(20) NULL,
    `days_worked` DECIMAL(5, 1) NOT NULL DEFAULT 30.0,
    `basic_pay` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `allowances` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `bonuses` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `gross_pay` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `paye_tax` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `employee_pension` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `employer_pension` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `other_deductions` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    `net_pay` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    CONSTRAINT `fk_pitem_run` FOREIGN KEY (`payroll_run_id`) REFERENCES `payroll_runs`(`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_pitem_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed Payroll Liability Accounts for existing businesses
INSERT IGNORE INTO `chart_of_accounts` (`id`, `business_id`, `code`, `name`, `description`, `account_type`)
SELECT UUID(), `id`, '2200', 'PAYE Tax Payable', 'Employee income tax withheld for remittance to State IRS', 'liability'
FROM `businesses`;

INSERT IGNORE INTO `chart_of_accounts` (`id`, `business_id`, `code`, `name`, `description`, `account_type`)
SELECT UUID(), `id`, '2300', 'Pension & Statutory Deductions Payable', 'Employee and employer PENCOM pension contributions payable', 'liability'
FROM `businesses`;


