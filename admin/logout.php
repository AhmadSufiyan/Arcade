<?php
require_once __DIR__ . '/../api/security.php';
ad_start_secure_session();
ad_send_security_headers(true);

if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !ad_verify_csrf_token($_POST['csrf_token'] ?? '')) {
    header('Location: index.php');
    exit;
}

$_SESSION = [];
if (ini_get('session.use_cookies')) {
    $params = session_get_cookie_params();
    setcookie(
        session_name(),
        '',
        time() - 42000,
        $params['path'],
        $params['domain'],
        $params['secure'],
        $params['httponly']
    );
}
session_destroy();
header('Location: login.php');
exit;
