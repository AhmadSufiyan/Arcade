<?php
require_once __DIR__ . '/../api/security.php';
ad_start_secure_session();
$cspNonce = bin2hex(random_bytes(16));
ad_send_security_headers(true, $cspNonce);

$error = '';

// If already authenticated, redirect straight to dashboard
if (!empty($_SESSION['admin_auth']) && $_SESSION['admin_auth'] === true) {
    header('Location: index.php');
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $csrf = $_POST['csrf_token'] ?? '';
    $retryAfter = ad_check_login_rate_limit();

    if (!ad_verify_csrf_token($csrf)) {
        $error = 'Security token expired. Refresh and try again.';
    } elseif ($retryAfter !== null) {
        $error = "Too many failed attempts. Please wait {$retryAfter}s.";
    } else {
        $user = trim($_POST['username'] ?? '');
        $pass = trim($_POST['password'] ?? '');

        if (ad_verify_admin_credentials($user, $pass)) {
            ad_clear_failed_logins();
            session_regenerate_id(true);
            $_SESSION['admin_auth'] = true;
            $_SESSION['admin_user'] = $user;
            $_SESSION['ad_last_activity'] = time();
            ad_get_csrf_token();
            header('Location: index.php');
            exit;
        } else {
            ad_record_failed_login();
            $error = 'Invalid Username or Password. Access Denied.';
        }
    }
}

$csrfToken = ad_get_csrf_token();
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>AETHER DRIFT // Restricted Admin Login</title>
  <link rel="icon" type="image/svg+xml" href="../assets/favicon.svg">
  <style>
    :root {
      --bg-dark: #070d1e;
      --bg-card: #0d1833;
      --border-color: rgba(56, 242, 255, 0.28);
      --border-glow: rgba(56, 242, 255, 0.6);
      --cyan: #00ffff;
      --gold: #ffd700;
      --magenta: #ff3df2;
      --red: #ff385c;
      --text-main: #f1f5f9;
      --text-muted: #94a3b8;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      background-color: var(--bg-dark);
      color: var(--text-main);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace, sans-serif;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      padding: 20px;
      position: relative;
      overflow: hidden;
    }

    /* Ambient cybernetic background glow */
    body::before {
      content: '';
      position: absolute;
      width: 600px;
      height: 600px;
      background: radial-gradient(circle, rgba(0, 255, 255, 0.08) 0%, transparent 70%);
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      pointer-events: none;
    }

    .login-card {
      background: rgba(13, 24, 51, 0.92);
      backdrop-filter: blur(16px);
      border: 1px solid var(--border-color);
      border-radius: 14px;
      width: 100%;
      max-width: 420px;
      padding: 38px 32px;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.6), 0 0 30px rgba(0, 255, 255, 0.12);
      position: relative;
      z-index: 10;
    }

    .login-card::after {
      content: '';
      position: absolute;
      top: 0;
      left: 10%;
      right: 10%;
      height: 2px;
      background: linear-gradient(90deg, transparent, var(--cyan), transparent);
    }

    .card-header {
      text-align: center;
      margin-bottom: 28px;
    }

    .shield-icon {
      font-size: 38px;
      margin-bottom: 12px;
      display: inline-block;
      filter: drop-shadow(0 0 12px var(--cyan));
      animation: float-icon 3s ease-in-out infinite;
    }

    @keyframes float-icon {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-4px); }
    }

    .card-title {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: 2px;
      color: #fff;
    }

    .card-subtitle {
      font-size: 11px;
      color: var(--cyan);
      letter-spacing: 1.2px;
      font-family: monospace;
      margin-top: 6px;
    }

    .form-group {
      margin-bottom: 18px;
    }

    label {
      display: block;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      color: var(--text-muted);
      margin-bottom: 8px;
      font-family: monospace;
    }

    .form-input {
      width: 100%;
      background: rgba(4, 9, 23, 0.85);
      border: 1px solid var(--border-color);
      color: #fff;
      padding: 12px 16px;
      border-radius: 8px;
      font-size: 14px;
      outline: none;
      transition: all 0.2s ease;
      font-family: monospace;
    }

    .form-input:focus {
      border-color: var(--cyan);
      box-shadow: 0 0 14px rgba(0, 255, 255, 0.35);
      background: rgba(4, 9, 23, 0.95);
    }

    .error-banner {
      background: rgba(255, 56, 92, 0.15);
      border: 1px solid rgba(255, 56, 92, 0.4);
      color: var(--red);
      padding: 10px 14px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 18px;
      text-align: center;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }

    .btn-login {
      width: 100%;
      background: linear-gradient(135deg, var(--cyan), #00b4d8);
      color: #040917;
      border: none;
      padding: 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 1.5px;
      text-transform: uppercase;
      cursor: pointer;
      transition: all 0.25s ease;
      box-shadow: 0 0 20px rgba(0, 255, 255, 0.3);
      margin-top: 8px;
    }

    .btn-login:hover {
      transform: translateY(-2px);
      box-shadow: 0 0 28px rgba(0, 255, 255, 0.55);
      filter: brightness(1.1);
    }

    .card-footer {
      text-align: center;
      margin-top: 24px;
      font-size: 11px;
      color: var(--text-muted);
      font-family: monospace;
    }

    .badge-secure {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(0, 255, 255, 0.08);
      border: 1px solid rgba(0, 255, 255, 0.25);
      color: var(--cyan);
      font-size: 10px;
      letter-spacing: 0.5px;
      margin-top: 10px;
    }

    @media (max-width: 480px) {
      body {
        padding: 14px;
      }
      .login-card {
        padding: 26px 20px;
      }
      .card-title {
        font-size: 19px;
      }
    }
  </style>
</head>
<body>

  <div class="login-card">
    <div class="card-header">
      <div class="shield-icon">🔒</div>
      <h1 class="card-title">AETHER COMMAND</h1>
      <div class="card-subtitle">RESTRICTED ADMIN ACCESS // PRIVATE GATEWAY</div>
    </div>

    <?php if (!empty($error)): ?>
      <div class="error-banner">
        <span>⚠</span>
        <span><?= htmlspecialchars($error) ?></span>
      </div>
    <?php endif; ?>

    <form method="POST" action="login.php">
      <input type="hidden" name="csrf_token" value="<?= htmlspecialchars($csrfToken, ENT_QUOTES, 'UTF-8') ?>">
      <div class="form-group">
        <label for="username">Admin Username</label>
        <input type="text" id="username" name="username" class="form-input" placeholder="admin" required autocomplete="username" autofocus>
      </div>

      <div class="form-group">
        <label for="password">Security Passcode / Password</label>
        <input type="password" id="password" name="password" class="form-input" placeholder="••••••••" required autocomplete="current-password">
      </div>

      <button type="submit" class="btn-login">AUTHENTICATE & ENTER</button>
    </form>

    <div class="card-footer">
      <div>SESSION CONTROLLED • ENCRYPTED TELEMETRY</div>
      <div class="badge-secure">
        <span>●</span>
        <span>ACCESS RESTRICTED TO SYSTEM OPERATOR</span>
      </div>
    </div>
  </div>

</body>
</html>
