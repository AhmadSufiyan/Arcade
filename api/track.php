<?php
/**
 * AETHER ARCADE - Telemetry & Event Ingestion API
 * Tracks visitors, sessions, active time spent, and game scores for Web & App.
 */

require_once __DIR__ . '/db.php';

header('Content-Type: application/json');

$rawInput = file_get_contents('php://input');
$data = json_decode($rawInput, true);

if (!is_array($data)) {
    $data = $_POST;
}

$action = $data['action'] ?? $_GET['action'] ?? '';
$ip = $_SERVER['HTTP_CF_CONNECTING_IP'] ?? $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? '';
// Clean multiple IPs if forwarded
if (strpos($ip, ',') !== false) {
    $ipParts = explode(',', $ip);
    $ip = trim($ipParts[0]);
}
$userAgent = $_SERVER['HTTP_USER_AGENT'] ?? '';

if (empty($action)) {
    echo json_encode(['success' => false, 'error' => 'Missing action parameter']);
    exit;
}

try {
    $pdo = Database::getConnection();

    switch ($action) {
        case 'visit': {
            $visitorId = trim($data['visitor_id'] ?? '');
            $sessionId = trim($data['session_id'] ?? '');
            $platform  = trim($data['platform'] ?? 'web');
            $deviceInfo = trim($data['device_info'] ?? '');

            if (empty($visitorId)) {
                $visitorId = 'usr_' . bin2hex(random_bytes(16));
            }
            if (empty($sessionId)) {
                $sessionId = 'ses_' . bin2hex(random_bytes(16));
            }

            // Check if existing visitor
            $stmt = $pdo->prepare("SELECT visitor_id, total_visits, visitor_type FROM visitors WHERE visitor_id = ?");
            $stmt->execute([$visitorId]);
            $existing = $stmt->fetch();

            $isNew = false;
            $now = date('Y-m-d H:i:s');

            if ($existing) {
                // Repeated visitor
                $upd = $pdo->prepare("
                    UPDATE visitors 
                    SET total_visits = total_visits + 1,
                        visitor_type = 'repeated',
                        last_visit_at = ?,
                        platform = ?,
                        device_info = COALESCE(NULLIF(?, ''), device_info),
                        ip_address = ?
                    WHERE visitor_id = ?
                ");
                $upd->execute([$now, $platform, $deviceInfo, $ip, $visitorId]);
            } else {
                // New visitor
                $isNew = true;
                $ins = $pdo->prepare("
                    INSERT INTO visitors 
                    (visitor_id, first_visit_at, last_visit_at, total_visits, visitor_type, platform, device_info, ip_address, total_time_spent, games_played, highest_score, highest_wave)
                    VALUES (?, ?, ?, 1, 'new', ?, ?, ?, 0, 0, 0, 1)
                ");
                $ins->execute([$visitorId, $now, $now, $platform, $deviceInfo, $ip]);
            }

            // Create new visitor session
            $sessIns = $pdo->prepare("
                INSERT INTO visitor_sessions 
                (session_id, visitor_id, platform, start_time, last_heartbeat, duration_seconds, games_started, games_completed, ip_address, user_agent)
                VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
            ");
            $sessIns->execute([$sessionId, $visitorId, $platform, $now, $now, $ip, substr($userAgent, 0, 500)]);

            echo json_encode([
                'success'    => true,
                'is_new'     => $isNew,
                'visitor_id' => $visitorId,
                'session_id' => $sessionId,
                'platform'   => $platform,
            ]);
            break;
        }

        case 'heartbeat': {
            $visitorId = trim($data['visitor_id'] ?? '');
            $sessionId = trim($data['session_id'] ?? '');
            $seconds   = max(1, min(120, intval($data['seconds'] ?? 20)));
            $now       = date('Y-m-d H:i:s');

            if (!empty($sessionId)) {
                $sessUpd = $pdo->prepare("
                    UPDATE visitor_sessions 
                    SET duration_seconds = duration_seconds + ?,
                        last_heartbeat = ?
                    WHERE session_id = ?
                ");
                $sessUpd->execute([$seconds, $now, $sessionId]);
            }

            if (!empty($visitorId)) {
                $visUpd = $pdo->prepare("
                    UPDATE visitors 
                    SET total_time_spent = total_time_spent + ?,
                        last_visit_at = ?
                    WHERE visitor_id = ?
                ");
                $visUpd->execute([$seconds, $now, $visitorId]);
            }

            echo json_encode([
                'success' => true,
                'tracked_seconds' => $seconds,
            ]);
            break;
        }

        case 'score': {
            $sessionId   = trim($data['session_id'] ?? '');
            $visitorId   = trim($data['visitor_id'] ?? '');
            $platform    = trim($data['platform'] ?? 'web');
            $score       = max(0, intval($data['score'] ?? 0));
            $wave        = max(1, intval($data['highest_wave'] ?? 1));
            $maxCombo    = max(1, intval($data['max_combo'] ?? 1));
            $kills       = max(0, intval($data['enemies_killed'] ?? 0));
            $bossKills   = max(0, intval($data['boss_kills'] ?? 0));
            $skin        = trim($data['ship_skin'] ?? 'cyan');
            $duration    = max(0, intval($data['play_duration_seconds'] ?? 0));
            $reason      = trim($data['game_over_reason'] ?? 'hull_breach');
            $now         = date('Y-m-d H:i:s');

            $perks = $data['perks_used'] ?? [];
            $perksStr = is_array($perks) ? implode(', ', $perks) : strval($perks);

            // Record game score run
            $scoreIns = $pdo->prepare("
                INSERT INTO game_scores 
                (session_id, visitor_id, platform, score, highest_wave, max_combo, enemies_killed, boss_kills, ship_skin, perks_used, play_duration_seconds, game_over_reason, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ");
            $scoreIns->execute([
                $sessionId, $visitorId, $platform, $score, $wave, $maxCombo,
                $kills, $bossKills, $skin, $perksStr, $duration, $reason, $now
            ]);
            $runId = $pdo->lastInsertId();

            // Update cumulative visitor stats
            if (!empty($visitorId)) {
                // If MySQL, use GREATEST(); if SQLite, use MAX()
                $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
                if ($driver === 'mysql') {
                    $visUpd = $pdo->prepare("
                        UPDATE visitors 
                        SET games_played = games_played + 1,
                            highest_score = GREATEST(highest_score, ?),
                            highest_wave = GREATEST(highest_wave, ?),
                            total_time_spent = total_time_spent + ?,
                            last_visit_at = ?
                        WHERE visitor_id = ?
                    ");
                } else {
                    $visUpd = $pdo->prepare("
                        UPDATE visitors 
                        SET games_played = games_played + 1,
                            highest_score = MAX(highest_score, ?),
                            highest_wave = MAX(highest_wave, ?),
                            total_time_spent = total_time_spent + ?,
                            last_visit_at = ?
                        WHERE visitor_id = ?
                    ");
                }
                $visUpd->execute([$score, $wave, $duration, $now, $visitorId]);
            }

            // Update session completed count
            if (!empty($sessionId)) {
                $sessUpd = $pdo->prepare("
                    UPDATE visitor_sessions 
                    SET games_completed = games_completed + 1,
                        last_heartbeat = ?
                    WHERE session_id = ?
                ");
                $sessUpd->execute([$now, $sessionId]);
            }

            echo json_encode([
                'success' => true,
                'run_id'  => $runId,
                'score'   => $score,
                'wave'    => $wave,
            ]);
            break;
        }

        default:
            echo json_encode(['success' => false, 'error' => 'Unknown action: ' . $action]);
            break;
    }

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
