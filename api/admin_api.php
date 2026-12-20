<?php
/**
 * AETHER ARCADE - Admin Analytics & Reporting API
 * Supplies aggregate metrics, filtered tables, and CSV exports for the Admin Panel.
 */

require_once __DIR__ . '/security.php';
require_once __DIR__ . '/db.php';

ad_start_secure_session();
ad_send_security_headers(true);
header('Content-Type: application/json; charset=utf-8');

$sessionAuth = ad_touch_admin_session(1800);

$action = $_GET['action'] ?? $_POST['action'] ?? 'summary';

if ($action === 'login') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'error' => 'Method not allowed']);
        exit;
    }

    $retryAfter = ad_check_login_rate_limit();
    if ($retryAfter !== null) {
        http_response_code(429);
        echo json_encode(['success' => false, 'error' => "Too many failed attempts. Retry in {$retryAfter}s"]);
        exit;
    }

    $raw = ad_read_json_body(16384);
    $submittedUser = trim(strval($_POST['username'] ?? $raw['username'] ?? (getenv('ADMIN_USER') ?: 'admin')));
    $submittedPass = trim(strval($_POST['password'] ?? $_POST['passcode'] ?? $raw['password'] ?? $raw['passcode'] ?? ''));

    if (ad_verify_admin_credentials($submittedUser, $submittedPass)) {
        ad_clear_failed_logins();
        session_regenerate_id(true);
        $_SESSION['admin_auth'] = true;
        $_SESSION['admin_user'] = $submittedUser;
        $_SESSION['ad_last_activity'] = time();
        $csrfToken = ad_get_csrf_token();
        echo json_encode(['success' => true, 'authenticated' => true, 'user' => $submittedUser, 'csrf_token' => $csrfToken]);
    } else {
        ad_record_failed_login();
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Invalid admin username or password']);
    }
    exit;
}

if ($action === 'logout') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'error' => 'Method not allowed']);
        exit;
    }
    $raw = ad_read_json_body(16384);
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? $_POST['csrf_token'] ?? $raw['csrf_token'] ?? '';
    if ($sessionAuth && !ad_verify_csrf_token($csrf)) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'Invalid CSRF token']);
        exit;
    }
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
    }
    session_destroy();
    echo json_encode(['success' => true]);
    exit;
}

// Authentication verification (never accept credentials in URL query parameters; rate-limit header auth attempts)
$headerPasscode = $_SERVER['HTTP_X_ADMIN_PASSCODE'] ?? '';
$headerRetryAfter = ($headerPasscode !== '' && !$sessionAuth) ? ad_check_login_rate_limit() : null;
if ($headerRetryAfter !== null) {
    http_response_code(429);
    echo json_encode(['success' => false, 'error' => "Too many failed attempts. Retry in {$headerRetryAfter}s"]);
    exit;
}
$headerValid = $headerPasscode !== '' && ad_verify_header_passcode($headerPasscode);
if ($headerPasscode !== '' && !$sessionAuth && !$headerValid) {
    ad_record_failed_login();
} elseif ($headerValid) {
    ad_clear_failed_logins();
}
$isAuthenticated = $sessionAuth || $headerValid;
if (!$isAuthenticated) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'Unauthorized. Please login to the Admin Portal.']);
    exit;
}

try {
    $pdo = Database::getConnection();

    switch ($action) {
        case 'summary': {
            // Aggregate summary metrics
            $totalVisitors = (int)$pdo->query("SELECT COUNT(*) FROM visitors")->fetchColumn();
            $newVisitors = (int)$pdo->query("SELECT COUNT(*) FROM visitors WHERE visitor_type = 'new'")->fetchColumn();
            $repeatedVisitors = (int)$pdo->query("SELECT COUNT(*) FROM visitors WHERE visitor_type = 'repeated' OR total_visits > 1")->fetchColumn();

            // Visitors today
            $today = date('Y-m-d 00:00:00');
            $stmtToday = $pdo->prepare("SELECT COUNT(*) FROM visitors WHERE last_visit_at >= ?");
            $stmtToday->execute([$today]);
            $visitorsToday = (int)$stmtToday->fetchColumn();

            // Visitors last 7 days
            $sevenDaysAgo = date('Y-m-d 00:00:00', strtotime('-7 days'));
            $stmt7d = $pdo->prepare("SELECT COUNT(*) FROM visitors WHERE last_visit_at >= ?");
            $stmt7d->execute([$sevenDaysAgo]);
            $visitors7d = (int)$stmt7d->fetchColumn();

            // Total time spent across all visitors
            $totalSeconds = (int)$pdo->query("SELECT COALESCE(SUM(total_time_spent), 0) FROM visitors")->fetchColumn();
            $avgSeconds = $totalVisitors > 0 ? round($totalSeconds / $totalVisitors) : 0;

            // Total games played and high score
            $totalGames = (int)$pdo->query("SELECT COUNT(*) FROM game_scores")->fetchColumn();
            $highScore = (int)$pdo->query("SELECT COALESCE(MAX(score), 0) FROM game_scores")->fetchColumn();
            $avgScore = (int)$pdo->query("SELECT COALESCE(ROUND(AVG(score)), 0) FROM game_scores")->fetchColumn();

            // Platform breakdown
            $platforms = $pdo->query("SELECT platform, COUNT(*) as count FROM visitors GROUP BY platform")->fetchAll();
            $platformData = ['web' => 0, 'android_app' => 0, 'pwa' => 0];
            foreach ($platforms as $p) {
                $platformData[$p['platform']] = (int)$p['count'];
            }

            // Active sessions in last 3 minutes (real-time active players)
            $activeThreshold = date('Y-m-d H:i:s', strtotime('-3 minutes'));
            $activeStmt = $pdo->prepare("SELECT COUNT(*) FROM visitor_sessions WHERE last_heartbeat >= ?");
            $activeStmt->execute([$activeThreshold]);
            $activeLiveUsers = (int)$activeStmt->fetchColumn();

            // Daily chart trend (last 7 days)
            $trend = [];
            for ($i = 6; $i >= 0; $i--) {
                $dStart = date('Y-m-d 00:00:00', strtotime("-{$i} days"));
                $dEnd = date('Y-m-d 23:59:59', strtotime("-{$i} days"));
                $label = date('D (M j)', strtotime("-{$i} days"));

                $tVisStmt = $pdo->prepare("SELECT COUNT(*) FROM visitors WHERE last_visit_at BETWEEN ? AND ?");
                $tVisStmt->execute([$dStart, $dEnd]);
                $visCount = (int)$tVisStmt->fetchColumn();

                $tGameStmt = $pdo->prepare("SELECT COUNT(*) FROM game_scores WHERE created_at BETWEEN ? AND ?");
                $tGameStmt->execute([$dStart, $dEnd]);
                $gameCount = (int)$tGameStmt->fetchColumn();

                $trend[] = [
                    'date'     => date('Y-m-d', strtotime("-{$i} days")),
                    'label'    => $label,
                    'visitors' => $visCount,
                    'games'    => $gameCount,
                ];
            }

            echo json_encode([
                'success' => true,
                'data' => [
                    'total_visitors'    => $totalVisitors,
                    'new_visitors'      => $newVisitors,
                    'repeated_visitors' => $repeatedVisitors,
                    'visitors_today'    => $visitorsToday,
                    'visitors_7d'       => $visitors7d,
                    'total_time_seconds'=> $totalSeconds,
                    'avg_time_seconds'  => $avgSeconds,
                    'total_games'       => $totalGames,
                    'high_score'        => $highScore,
                    'avg_score'         => $avgScore,
                    'active_live_users' => $activeLiveUsers,
                    'platforms'         => $platformData,
                    'trend_7d'          => $trend,
                ]
            ]);
            break;
        }

        case 'visitors': {
            $limit = max(10, min(200, intval($_GET['limit'] ?? 50)));
            $offset = max(0, intval($_GET['offset'] ?? 0));
            $platform = trim($_GET['platform'] ?? '');
            $type = trim($_GET['type'] ?? '');
            $search = trim($_GET['search'] ?? '');
            $sort = trim($_GET['sort'] ?? 'last_visit_at');
            $dir = strtoupper(trim($_GET['dir'] ?? 'DESC')) === 'ASC' ? 'ASC' : 'DESC';

            $validSorts = ['last_visit_at', 'first_visit_at', 'total_visits', 'total_time_spent', 'highest_score', 'highest_wave', 'games_played', 'scrap_balance', 'total_points_earned'];
            if (!in_array($sort, $validSorts)) $sort = 'last_visit_at';

            $where = [];
            $params = [];

            if (!empty($platform)) {
                $where[] = "platform = ?";
                $params[] = $platform;
            }
            if ($type === 'new') {
                $where[] = "visitor_type = 'new'";
            } elseif ($type === 'repeated') {
                $where[] = "(visitor_type = 'repeated' OR total_visits > 1)";
            }
            if (!empty($search)) {
                $escaped = ad_escape_like($search);
                $where[] = "(visitor_id LIKE ? ESCAPE '\\\\' OR device_info LIKE ? ESCAPE '\\\\' OR ip_address LIKE ? ESCAPE '\\\\')";
                $params[] = "%{$escaped}%";
                $params[] = "%{$escaped}%";
                $params[] = "%{$escaped}%";
            }

            $whereSql = count($where) > 0 ? "WHERE " . implode(" AND ", $where) : "";

            // Total count for pagination
            $countStmt = $pdo->prepare("SELECT COUNT(*) FROM visitors {$whereSql}");
            $countStmt->execute($params);
            $totalCount = (int)$countStmt->fetchColumn();

            // Fetch records with bound LIMIT / OFFSET parameters
            $stmt = $pdo->prepare("SELECT * FROM visitors {$whereSql} ORDER BY {$sort} {$dir} LIMIT ? OFFSET ?");
            $idx = 1;
            foreach ($params as $pVal) {
                $stmt->bindValue($idx++, $pVal, PDO::PARAM_STR);
            }
            $stmt->bindValue($idx++, $limit, PDO::PARAM_INT);
            $stmt->bindValue($idx++, $offset, PDO::PARAM_INT);
            $stmt->execute();
            $records = $stmt->fetchAll();

            echo json_encode([
                'success' => true,
                'total'   => $totalCount,
                'limit'   => $limit,
                'offset'  => $offset,
                'data'    => $records,
            ]);
            break;
        }

        case 'scores': {
            $limit = max(10, min(200, intval($_GET['limit'] ?? 50)));
            $offset = max(0, intval($_GET['offset'] ?? 0));
            $platform = trim($_GET['platform'] ?? '');
            $search = trim($_GET['search'] ?? '');

            $where = [];
            $params = [];

            if (!empty($platform)) {
                $where[] = "platform = ?";
                $params[] = $platform;
            }
            if (!empty($search)) {
                $escaped = ad_escape_like($search);
                $where[] = "(visitor_id LIKE ? ESCAPE '\\\\' OR session_id LIKE ? ESCAPE '\\\\' OR ship_skin LIKE ? ESCAPE '\\\\')";
                $params[] = "%{$escaped}%";
                $params[] = "%{$escaped}%";
                $params[] = "%{$escaped}%";
            }

            $whereSql = count($where) > 0 ? "WHERE " . implode(" AND ", $where) : "";

            $countStmt = $pdo->prepare("SELECT COUNT(*) FROM game_scores {$whereSql}");
            $countStmt->execute($params);
            $totalCount = (int)$countStmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT * FROM game_scores {$whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?");
            $idx = 1;
            foreach ($params as $pVal) {
                $stmt->bindValue($idx++, $pVal, PDO::PARAM_STR);
            }
            $stmt->bindValue($idx++, $limit, PDO::PARAM_INT);
            $stmt->bindValue($idx++, $offset, PDO::PARAM_INT);
            $stmt->execute();
            $records = $stmt->fetchAll();

            echo json_encode([
                'success' => true,
                'total'   => $totalCount,
                'limit'   => $limit,
                'offset'  => $offset,
                'data'    => $records,
            ]);
            break;
        }

        case 'sessions': {
            $limit = max(10, min(200, intval($_GET['limit'] ?? 50)));
            $offset = max(0, intval($_GET['offset'] ?? 0));

            $countStmt = $pdo->query("SELECT COUNT(*) FROM visitor_sessions");
            $totalCount = (int)$countStmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT * FROM visitor_sessions ORDER BY start_time DESC LIMIT ? OFFSET ?");
            $stmt->bindValue(1, $limit, PDO::PARAM_INT);
            $stmt->bindValue(2, $offset, PDO::PARAM_INT);
            $stmt->execute();
            $records = $stmt->fetchAll();

            echo json_encode([
                'success' => true,
                'total'   => $totalCount,
                'data'    => $records,
            ]);
            break;
        }

        case 'wave_funnel': {
            $funnelStmt = $pdo->query(
                "SELECT highest_wave AS wave, COUNT(*) AS runs, ROUND(AVG(score)) AS avg_score, " .
                "ROUND(AVG(play_duration_seconds)) AS avg_duration, ROUND(AVG(boss_kills), 2) AS avg_boss_kills, " .
                "SUM(CASE WHEN game_over_reason LIKE '%BOSS%' OR game_over_reason LIKE '%DOOMSDAY%' THEN 1 ELSE 0 END) AS boss_deaths " .
                "FROM game_scores GROUP BY highest_wave ORDER BY highest_wave ASC LIMIT 100"
            );
            $waves = $funnelStmt ? $funnelStmt->fetchAll() : [];

            $reasonsStmt = $pdo->query(
                "SELECT COALESCE(NULLIF(game_over_reason, ''), 'hull_breach') AS reason, COUNT(*) AS count " .
                "FROM game_scores GROUP BY reason ORDER BY count DESC LIMIT 12"
            );
            $reasons = $reasonsStmt ? $reasonsStmt->fetchAll() : [];

            echo json_encode([
                'success' => true,
                'total'   => count($waves),
                'data'    => $waves,
                'reasons' => $reasons,
            ]);
            break;
        }

        case 'export_csv': {
            $csvCsrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? $_POST['csrf_token'] ?? $_GET['csrf_token'] ?? '';
            if ($sessionAuth && !ad_verify_csrf_token($csvCsrf)) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Invalid CSRF token for export']);
                exit;
            }
            $type = ($_GET['target'] ?? 'visitors') === 'scores' ? 'scores' : 'visitors';
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="arcade_' . $type . '_' . date('Y-m-d') . '.csv"');
            $output = fopen('php://output', 'w');

            if ($type === 'scores') {
                fputcsv($output, ['ID', 'Date Time', 'Visitor ID', 'Platform', 'Score', 'Points Earned', 'Wave', 'Max Combo', 'Kills', 'Boss Kills', 'Ship Skin', 'Perks Used', 'Duration (s)', 'Reason']);
                $stmt = $pdo->query("SELECT id, created_at, visitor_id, platform, score, points_earned, highest_wave, max_combo, enemies_killed, boss_kills, ship_skin, perks_used, play_duration_seconds, game_over_reason FROM game_scores ORDER BY created_at DESC LIMIT 10000");
                while ($row = $stmt->fetch()) {
                    fputcsv($output, array_map('ad_csv_safe', $row));
                }
            } else {
                fputcsv($output, ['Visitor ID', 'Visitor Type', 'Platform', 'Total Visits', 'Total Time (s)', 'Games Played', 'High Score', 'Upgrade Points', 'Total Points Earned', 'High Wave', 'Hangar Unlocks', 'Device Info', 'IP Address', 'First Visit', 'Last Visit']);
                $stmt = $pdo->query("SELECT visitor_id, visitor_type, platform, total_visits, total_time_spent, games_played, highest_score, scrap_balance, total_points_earned, highest_wave, hangar_unlocks, device_info, ip_address, first_visit_at, last_visit_at FROM visitors ORDER BY last_visit_at DESC LIMIT 10000");
                while ($row = $stmt->fetch()) {
                    fputcsv($output, array_map('ad_csv_safe', $row));
                }
            }
            fclose($output);
            exit;
        }

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Unknown admin action']);
            break;
    }

} catch (Exception $e) {
    error_log('[AETHER_ADMIN_API_ERROR] ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Internal telemetry error']);
}
