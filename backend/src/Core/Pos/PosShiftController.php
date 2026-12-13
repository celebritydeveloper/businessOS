<?php

declare(strict_types=1);

namespace App\Core\Pos;

use App\Core\Auth\SessionAuthService;
use App\Core\Http\JsonResponder;
use App\Core\Security\AuditLogger;
use App\Core\Security\PermissionService;
use App\Core\Security\RateLimiter;
use PDO;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;

final class PosShiftController {
    public function __construct(
        private PDO $pdo,
        private AuditLogger $audit,
        private SessionAuthService $authService,
        private RateLimiter $rateLimiter,
        private PermissionService $perms
    ) {}


    public function listBranchCashiers(Request $request, Response $response, array $args): Response {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $businessId = (string) ($args['businessId'] ?? '');
        $branchId = (string) ($args['branchId'] ?? '');

        $stmt = $this->pdo->prepare("
            SELECT DISTINCT u.id, u.full_name, u.is_owner,
                   COALESCE(bro.name, IF(u.is_owner = 1, 'Account Owner', 'Staff')) AS role_name,
                   (u.pos_pin_hash IS NOT NULL AND u.pos_pin_hash <> '') AS has_pin
            FROM users u
            LEFT JOIN user_branch_roles ubr ON ubr.user_id = u.id AND ubr.branch_id = :brid
            LEFT JOIN business_roles bro ON bro.id = ubr.role_id
            WHERE u.account_id = :aid
              AND u.is_active = 1
              AND (u.is_owner = 1 OR ubr.branch_id = :brid2)
            ORDER BY u.full_name ASC
        ");
        $stmt->execute([':brid' => $branchId, ':aid' => $accountId, ':brid2' => $branchId]);

        $staff = array_map(static function (array $row): array {
            $row['has_pin'] = (bool) $row['has_pin'];
            return $row;
        }, $stmt->fetchAll());

        return JsonResponder::success($response, ['cashiers' => $staff]);
    }

    public function switchCashierByPin(Request $request, Response $response, array $args): Response {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $previousUserId = (string) $request->getAttribute('auth_user_id');
        $businessId = (string) ($args['businessId'] ?? '');
        $branchId = (string) ($args['branchId'] ?? '');
        $body = (array) ($request->getParsedBody() ?? []);

        $targetUserId = trim((string) ($body['user_id'] ?? ''));
        $pin = trim((string) ($body['pos_pin'] ?? ''));
        $isOwner = (bool) $request->getAttribute('auth_is_owner');

        if (!$this->isAuthorizedPosTerminal($request, $accountId, $previousUserId /* or $userId */, $isOwner, $businessId)) {
            return JsonResponder::error(
                $response,
                'POS Terminal is locked on this device. An Owner or Manager must sign in on this computer first to authorize POS access.',
                'POS_TERMINAL_LOCKED',
                403
            );
        }


        if ($targetUserId === '' || !preg_match('/^\d{4}$/', $pin)) {
            return JsonResponder::error($response, 'Select a staff member and enter their 4-digit POS PIN.', 'VALIDATION_ERROR', 422);
        }

        $ip = $request->getServerParams()['REMOTE_ADDR'] ?? '0.0.0.0';
        $pinRateKey = 'pos_pin:' . hash('sha256', "{$businessId}|{$targetUserId}|{$ip}");
        if ($this->rateLimiter->isLocked($pinRateKey)) {
            return JsonResponder::error(
                $response,
                'Too many incorrect PIN attempts. POS PIN switch is locked for 10 minutes.',
                'RATE_LIMITED',
                429
            );
        }


        $uStmt = $this->pdo->prepare("
            SELECT id, account_id, full_name, email, is_owner, pos_pin_hash, is_active
            FROM users
            WHERE id = :uid AND account_id = :aid AND is_active = 1
            LIMIT 1
        ");
        $uStmt->execute([':uid' => $targetUserId, ':aid' => $accountId]);
        $targetUser = $uStmt->fetch();

        if (!$targetUser || empty($targetUser['pos_pin_hash'])) {
            return JsonResponder::error($response, 'This staff member has not set a 4-digit POS PIN yet.', 'PIN_NOT_SET', 422);
        }

        if (!password_verify($pin, (string) $targetUser['pos_pin_hash'])) {
            $this->rateLimiter->hit($pinRateKey, 5, 600, 600);
            return JsonResponder::error($response, 'Incorrect 4-digit POS PIN.', 'INVALID_PIN', 401);
        }

        $this->rateLimiter->clear($pinRateKey);

        $targetIsOwner = (int) $targetUser['is_owner'] === 1;
        if (!$this->perms->hasPermission($targetUserId, $targetIsOwner, $businessId, 'pos.sell')) {
            return JsonResponder::error($response, 'Selected staff member does not have POS selling permission.', 'FORBIDDEN', 403);
        }

        $deviceId = $request->getHeaderLine('X-Device-ID') ?: 'pos-terminal';
        $userAgent = $request->getHeaderLine('User-Agent') ?: 'POS Browser';
        $ip = $request->getServerParams()['REMOTE_ADDR'] ?? '0.0.0.0';

        $tokens = $this->authService->issueSession($targetUser, $deviceId, 'POS Terminal Shift Switch', $ip, $userAgent);

        $this->audit->log($accountId, 'pos.cashier_switched', $targetUserId, $businessId, $branchId, 'user', $targetUserId, null, [
            'from_user_id' => $previousUserId,
            'to_user_name' => $targetUser['full_name'],
        ]);

        // Set updated HttpOnly refresh cookie so page reloads stay on the incoming cashier
        $isHttps = ($request->getUri()->getScheme() === 'https');
        $cookie = sprintf(
            'bos_refresh=%s; Path=/api/v1/auth; HttpOnly; SameSite=Lax; Max-Age=%d%s',
            $tokens['refresh_token'],
            60 * 60 * 24 * 30,
            $isHttps ? '; Secure' : ''
        );

        return JsonResponder::success($response->withAddedHeader('Set-Cookie', $cookie), [
            'access_token' => $tokens['access_token'],
            'cashier_name' => $targetUser['full_name'],
        ]);
    }

    public function resetPinWithPassword(Request $request, Response $response, array $args): Response  {
        $accountId = (string) $request->getAttribute('auth_account_id');
        $businessId = (string) ($args['businessId'] ?? '');
        $branchId = (string) ($args['branchId'] ?? '');
        $body = (array) ($request->getParsedBody() ?? []);

        $targetUserId = trim((string) ($body['user_id'] ?? ''));
        $loginPassword = (string) ($body['login_password'] ?? '');
        $newPin = trim((string) ($body['new_pos_pin'] ?? ''));
        if ($targetUserId === '' || $loginPassword === '' || !preg_match('/^\d{4}$/', $newPin)) {
            return JsonResponder::error($response, 'Select user, enter login password, and choose a 4-digit PIN.', 'VALIDATION_ERROR', 422);
        }

        $uStmt = $this->pdo->prepare("SELECT id, account_id, full_name, email, is_owner, password_hash FROM users WHERE id = :uid AND account_id = :aid AND is_active = 1 LIMIT 1");
        $uStmt->execute([':uid' => $targetUserId, ':aid' => $accountId]);
        $targetUser = $uStmt->fetch();

        if (!$targetUser || !password_verify($loginPassword, (string) $targetUser['password_hash'])) {
            return JsonResponder::error($response, 'Incorrect account login password.', 'INVALID_PASSWORD', 401);
        }
        if (!$this->perms->hasPermission($targetUserId, (int) $targetUser['is_owner'] === 1, $businessId, 'pos.sell')) {
            return JsonResponder::error($response, 'Selected staff member does not have POS selling permission.', 'FORBIDDEN', 403);
        }

        $this->pdo->prepare("UPDATE users SET pos_pin_hash = :pin WHERE id = :uid")->execute([':pin' => password_hash($newPin, PASSWORD_DEFAULT), ':uid' => $targetUserId]);
        return $this->issueSwitchSession($request, $response, $targetUser, $accountId, $businessId, $branchId, 'pos.pin_reset_on_terminal', []);
    }

    private function issueSwitchSession(Request $request, Response $response, array $user, string $accountId, string $businessId, string $branchId, string $action, array $meta): Response {
        $tokens = $this->authService->issueSession($user, $request->getHeaderLine('X-Device-ID') ?: 'pos-terminal', 'POS Terminal', $request->getServerParams()['REMOTE_ADDR'] ?? '0.0.0.0', $request->getHeaderLine('User-Agent') ?: 'POS Browser');
        $this->audit->log($accountId, $action, $user['id'], $businessId, $branchId, 'user', $user['id'], null, $meta);

        $isProd = (($_ENV['APP_ENV'] ?? getenv('APP_ENV') ?: 'local') !== 'local');
        $flags = $isProd ? '; Secure; SameSite=None' : '; SameSite=Lax';
        $cookie = "bos_refresh={$tokens['refresh_token']}; Path=/; HttpOnly; Max-Age=2592000{$flags}";

        return JsonResponder::success($response->withAddedHeader('Set-Cookie', $cookie), ['access_token' => $tokens['access_token'], 'cashier_name' => $user['full_name']]);
    }



    private function isAuthorizedPosTerminal(Request $request, string $accountId, string $userId, bool $isOwner, string $businessId): bool {
        if ($isOwner || $this->perms->hasPermission($userId, false, $businessId, 'staff.manage') || $this->perms->hasPermission($userId, false, $businessId, 'reports.view')) {
            return true;
        }
        $provided = trim($request->getHeaderLine('X-Terminal-Token'));
        $deviceId = trim($request->getHeaderLine('X-Device-ID'));
        if ($provided === '' || $deviceId === '') {
            return false;
        }
        $secret = (string) ($_ENV['JWT_SECRET'] ?? getenv('JWT_SECRET') ?: 'dev-secret');
        $expected = hash_hmac('sha256', "terminal:{$accountId}:{$deviceId}", $secret);
        return hash_equals($expected, $provided);
    }
}
