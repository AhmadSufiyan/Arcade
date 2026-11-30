<?php
/**
 * AETHER ARCADE - Admin Analytics & Reporting API
 * Supplies aggregate metrics, filtered tables, and CSV exports for the Admin Panel.
 */

session_start();
require_once __DIR__ . '/db.php';

header('Content-Type: application/json');

// Configuration
$ADMIN_USER = getenv('ADMIN_USER') ?: 'admin';
$ADMIN_PASSCODE = getenv('ADMIN_PASSCODE') ?: 'admin2026';

// Check Auth
$authPasscode = $_SERVER['HTTP_X_ADMIN_PASSCODE'] ?? $_POST['passcode'] ?? $_GET['passcode'] ?? '';
$sessionAuth = !empty($_SESSION['admin_auth']) || (!empty($_SESSION['admin_authenticated']) && $_SESSION['admin_authenticated'] === $ADMIN_PASSCODE);

$action = $_GET['action'] ?? $_POST['action'] ?? 'summary';

if ($action === 'login') {
    $raw = json_decode(file_get_contents('php://input'), true) ?? [];
    $submittedUser = trim($_POST['username'] ?? $raw['username'] ?? '');
    $submittedPass = trim($_POST['password'] ?? $_POST['passcode'] ?? $raw['password'] ?? $raw['passcode'] ?? '');

    $valid = false;
    if (!empty($submittedUser)) {
        if ($submittedUser === $ADMIN_USER && $submittedPass === $ADMIN_PASSCODE) {
            $valid = true;
        }
    } else if ($submittedPass === $ADMIN_PASSCODE) {
        $valid = true;
    }

    if ($valid) {
        $_SESSION['admin_auth'] = true;
        $_SESSION['admin_user'] = !empty($submittedUser) ? $submittedUser : $ADMIN_USER;
        $_SESSION['admin_authenticated'] = $ADMIN_PASSCODE;
        echo json_encode(['success' => true, 'authenticated' => true, 'user' => $_SESSION['admin_user']]);
    } else {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Invalid admin username or password']);
    }
    exit;
}

if ($action === 'logout') {
    unset($_SESSION['admin_auth'], $_SESSION['admin_authenticated'], $_SESSION['admin_user']);
    session_destroy();
    echo json_encode(['success' => true]);
    exit;
}

// Authentication verification
$isAuthenticated = $sessionAuth || ($authPasscode === $ADMIN_PASSCODE);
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

            $validSorts = ['last_visit_at', 'first_visit_at', 'total_visits', 'total_time_spent', 'highest_score', 'highest_wave', 'games_played'];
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
                $where[] = "(visitor_id LIKE ? OR device_info LIKE ? OR ip_address LIKE ?)";
                $params[] = "%{$search}%";
                $params[] = "%{$search}%";
                $params[] = "%{$search}%";
            }

            $whereSql = count($where) > 0 ? "WHERE " . implode(" AND ", $where) : "";

            // Total count for pagination
            $countStmt = $pdo->prepare("SELECT COUNT(*) FROM visitors {$whereSql}");
            $countStmt->execute($params);
            $totalCount = (int)$countStmt->fetchColumn();

            // Fetch records
            $stmt = $pdo->prepare("SELECT * FROM visitors {$whereSql} ORDER BY {$sort} {$dir} LIMIT {$limit} OFFSET {$offset}");
            $stmt->execute($params);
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
                $where[] = "(visitor_id LIKE ? OR session_id LIKE ? OR ship_skin LIKE ?)";
                $params[] = "%{$search}%";
                $params[] = "%{$search}%";
                $params[] = "%{$search}%";
            }

            $whereSql = count($where) > 0 ? "WHERE " . implode(" AND ", $where) : "";

            $countStmt = $pdo->prepare("SELECT COUNT(*) FROM game_scores {$whereSql}");
            $countStmt->execute($params);
            $totalCount = (int)$countStmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT * FROM game_scores {$whereSql} ORDER BY created_at DESC LIMIT {$limit} OFFSET {$offset}");
            $stmt->execute($params);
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

        case 'export_csv': {
            $type = $_GET['target'] ?? 'visitors';
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename=arcade_' . $type . '_' . date('Y-m-d') . '.csv');
            $output = fopen('php://output', 'w');

            if ($type === 'scores') {
                fputcsv($output, ['ID', 'Date Time', 'Visitor ID', 'Platform', 'Score', 'Wave', 'Max Combo', 'Kills', 'Boss Kills', 'Ship Skin', 'Perks Used', 'Duration (s)', 'Reason']);
                $stmt = $pdo->query("SELECT id, created_at, visitor_id, platform, score, highest_wave, max_combo, enemies_killed, boss_kills, ship_skin, perks_used, play_duration_seconds, game_over_reason FROM game_scores ORDER BY created_at DESC");
                while ($row = $stmt->fetch()) {
                    fputcsv($output, $row);
                }
            } else {
                fputcsv($output, ['Visitor ID', 'Visitor Type', 'Platform', 'Total Visits', 'Total Time (s)', 'Games Played', 'High Score', 'High Wave', 'Device Info', 'IP Address', 'First Visit', 'Last Visit']);
                $stmt = $pdo->query("SELECT visitor_id, visitor_type, platform, total_visits, total_time_spent, games_played, highest_score, highest_wave, device_info, ip_address, first_visit_at, last_visit_at FROM visitors ORDER BY last_visit_at DESC");
                while ($row = $stmt->fetch()) {
                    fputcsv($output, $row);
                }
            }
            fclose($output);
            exit;
        }

        default:
            echo json_encode(['success' => false, 'error' => 'Unknown admin action: ' . $action]);
            break;
    }

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
