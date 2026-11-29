<?php

declare(strict_types=1);

namespace App\Core\Security;

use RuntimeException;

final class EnvGuard {
    public static function validateProductionEnvironment(): void {
        $env = strtolower(trim((string) ($_ENV['APP_ENV'] ?? getenv('APP_ENV') ?: 'local')));
        if ($env !== 'production') {
            return;
        }

        $jwtSecret = trim((string) ($_ENV['JWT_SECRET'] ?? getenv('JWT_SECRET') ?: ''));
        $weakSecrets = ['', 'dev-secret', 'secret', 'changeme', 'your-secret-key'];
        if (strlen($jwtSecret) < 32 || in_array(strtolower($jwtSecret), $weakSecrets, true)) {
            throw new RuntimeException('FATAL: JWT_SECRET must be at least 32 random characters in production.');
        }

        $frontendUrl = trim((string) ($_ENV['FRONTEND_URL'] ?? getenv('FRONTEND_URL') ?: ''));
        if ($frontendUrl === '' || str_contains($frontendUrl, 'localhost')) {
            throw new RuntimeException('FATAL: FRONTEND_URL must be set to your live HTTPS domain in production.');
        }

        $dbPass = trim((string) ($_ENV['DB_PASSWORD'] ?? getenv('DB_PASSWORD') ?: ''));
        if ($dbPass === '') {
            throw new RuntimeException('FATAL: DB_PASSWORD cannot be empty in production.');
        }
    }
}
