<?php
/**
 * AETHER ARCADE - Shared Backend Security Utilities
 * Session hardening, security headers, credential verification, CSRF, rate limiting, and sanitization.
 */

function ad_is_https(): bool {
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    if (isset($_SERVER['SERVER_PORT']) && intval($_SERVER['SERVER_PORT']) === 443) {
        return true;
    }
    if (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower($_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https') {
        return true;
    }
    return false;
}

function ad_is_local_request(): bool {
    $remote = $_SERVER['REMOTE_ADDR'] ?? '';
    return in_array($remote, ['127.0.0.1', '::1', 'localhost'], true);
}

function ad_start_secure_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    @ini_set('session.use_strict_mode', '1');
    @ini_set('session.use_only_cookies', '1');
    @ini_set('session.cookie_httponly', '1');

    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'domain'   => '',
        'secure'   => ad_is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function ad_send_security_headers(bool $noStore = false, ?string $scriptNonce = null): void {
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');

    if ($scriptNonce !== null) {
        $csp = "default-src 'self'; "
             . "script-src 'self' 'nonce-{$scriptNonce}'; "
             . "style-src 'self' 'unsafe-inline'; "
             . "img-src 'self' data:; "
             . "connect-src 'self'; "
             . "object-src 'none'; "
             . "base-uri 'self'; "
             . "frame-ancestors 'none'; "
             . "form-action 'self'";
        header("Content-Security-Policy: {$csp}");
    }

    if ($noStore) {
        header('Cache-Control: no-store, no-cache, must-revalidate, private');
        header('Pragma: no-cache');
        header('Expires: 0');
    }
}

function ad_get_csrf_token(): string {
    if (empty($_SESSION['ad_csrf_token'])) {
        $_SESSION['ad_csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['ad_csrf_token'];
}

function ad_verify_csrf_token(?string $token): bool {
    if (empty($_SESSION['ad_csrf_token']) || !is_string($token) || $token === '') {
        return false;
    }
    return hash_equals($_SESSION['ad_csrf_token'], $token);
}

function ad_using_default_credentials(): bool {
    $envPass = getenv('ADMIN_PASSCODE');
    $envHash = getenv('ADMIN_PASSWORD_HASH');
    return empty($envPass) && empty($envHash);
}

function ad_verify_admin_credentials(string $user, string $pass): bool {
    $expectedUser = getenv('ADMIN_USER') ?: 'admin';
    if (!hash_equals($expectedUser, $user)) {
        return false;
    }

    $envHash = getenv('ADMIN_PASSWORD_HASH');
    if (!empty($envHash)) {
        return password_verify($pass, $envHash);
    }

    $envPass = getenv('ADMIN_PASSCODE');
    if (!empty($envPass)) {
        return hash_equals($envPass, $pass);
    }

    // Never allow hardcoded fallback credentials outside localhost development
    if (!ad_is_local_request()) {
        return false;
    }

    return hash_equals('admin2026', $pass);
}

function ad_verify_header_passcode(string $passcode): bool {
    if ($passcode === '') {
        return false;
    }
    $envHash = getenv('ADMIN_PASSWORD_HASH');
    if (!empty($envHash)) {
        return password_verify($passcode, $envHash);
    }
    $envPass = getenv('ADMIN_PASSCODE');
    if (!empty($envPass)) {
        return hash_equals($envPass, $passcode);
    }
    if (!ad_is_local_request()) {
        return false;
    }
    return hash_equals('admin2026', $passcode);
}

function ad_check_login_rate_limit(): ?int {
    $lockedUntil = intval($_SESSION['ad_login_lock_until'] ?? 0);
    $now = time();
    if ($lockedUntil > $now) {
        return $lockedUntil - $now;
    }
    return null;
}

function ad_record_failed_login(): void {
    $attempts = intval($_SESSION['ad_login_attempts'] ?? 0) + 1;
    $_SESSION['ad_login_attempts'] = $attempts;
    if ($attempts >= 5) {
        $_SESSION['ad_login_lock_until'] = time() + 60;
        $_SESSION['ad_login_attempts'] = 0;
    }
}

function ad_clear_failed_logins(): void {
    unset($_SESSION['ad_login_attempts'], $_SESSION['ad_login_lock_until']);
}

function ad_csv_safe($val): string {
    $str = strval($val ?? '');
    if ($str !== '' && preg_match('/^[=+\-@\t\r]/', $str)) {
        return "'" . $str;
    }
    return $str;
}

function ad_sanitize_id(string $id): string {
    $clean = trim($id);
    if ($clean !== '' && preg_match('/^[a-zA-Z0-9_-]{4,64}$/', $clean)) {
        return $clean;
    }
    return '';
}

function ad_sanitize_platform(string $platform): string {
    $p = strtolower(trim($platform));
    return in_array($p, ['web', 'pwa', 'android_app'], true) ? $p : 'web';
}

function ad_client_ip(): string {
    $remote = $_SERVER['REMOTE_ADDR'] ?? '';
    if (filter_var($remote, FILTER_VALIDATE_IP)) {
        return $remote;
    }
    return '0.0.0.0';
}
