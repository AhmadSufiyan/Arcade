<?php
/**
 * AETHER ARCADE - Telemetry & Event Ingestion API
 * Tracks visitors, sessions, active time spent, and game scores for Web & App.
 */

require_once __DIR__ . '/security.php';
require_once __DIR__ . '/db.php';

ad_send_security_headers(true);
header('Content-Type: application/json; charset=utf-8');

// Allow Capacitor WebView origins, this app's Render frontend, or explicit ALLOWED_ORIGIN
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowedOrigins = ['capacitor://localhost', 'https://localhost', 'http://localhost', 'http://127.0.0.1'];
$envAllowed = getenv('ALLOWED_ORIGIN');
if ($envAllowed) {
    foreach (explode(',', $envAllowed) as $extraOrigin) {
        $trimmedOrigin = trim($extraOrigin);
        if ($trimmedOrigin !== '') $allowedOrigins[] = $trimmedOrigin;
    }
}
$isRenderOrigin = (bool) preg_match('/^https:\/\/aether-drift(?:-[a-z0-9-]+)?\.onrender\.com$/i', $origin);
if ($origin !== '' && ($isRenderOrigin || in_array($origin, $allowedOrigins, true))) {
    header("Access-Control-Allow-Origin: {$origin}");
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'Method not allowed']);
    exit;
}

$rawInput = file_get_contents('php://input', false, null, 0, 16385);
if ($rawInput !== false && strlen($rawInput) > 16384) {
    http_response_code(413);
    echo json_encode(['success' => false, 'error' => 'Payload too large']);
    exit;
}

$data = json_decode($rawInput ?: '', true);
if (!is_array($data)) {
    $data = $_POST;
}

$action = trim(strval($data['action'] ?? ''));
$ip = ad_client_ip();
$userAgent = preg_replace('/[\x00-\x1F\x7F]/', '', $_SERVER['HTTP_USER_AGENT'] ?? '');

$rateRetry = ad_ip_rate_limit_check('telemetry', $ip, 90, 60, 30, true);
if ($rateRetry !== null) {
    http_response_code(429);
    echo json_encode(['success' => false, 'error' => "Rate limit exceeded. Retry in {$rateRetry}s"]);
    exit;
}

if ($action === '') {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Missing action parameter']);
    exit;
}

try {
    $pdo = Database::getConnection();

    switch ($action) {
        case 'visit': {
            $visitorId  = ad_sanitize_id(strval($data['visitor_id'] ?? ''));
            $sessionId  = ad_sanitize_id(strval($data['session_id'] ?? ''));
            $platform   = ad_sanitize_platform(strval($data['platform'] ?? 'web'));
            $deviceInfo = mb_substr(trim(strval($data['device_info'] ?? '')), 0, 180);

            if ($visitorId === '') {
                $visitorId = 'usr_' . bin2hex(random_bytes(16));
            }
            if ($sessionId === '') {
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
            $visitorId = ad_sanitize_id(strval($data['visitor_id'] ?? ''));
            $sessionId = ad_sanitize_id(strval($data['session_id'] ?? ''));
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
            $sessionId   = ad_sanitize_id(strval($data['session_id'] ?? ''));
            $visitorId   = ad_sanitize_id(strval($data['visitor_id'] ?? ''));
            $platform    = ad_sanitize_platform(strval($data['platform'] ?? 'web'));
            $score       = max(0, min(999999999, intval($data['score'] ?? 0)));
            $wave        = max(1, min(999, intval($data['highest_wave'] ?? 1)));
            $maxCombo    = max(1, min(9999, intval($data['max_combo'] ?? 1)));
            $kills       = max(0, min(1000000, intval($data['enemies_killed'] ?? 0)));
            $bossKills   = max(0, min(10000, intval($data['boss_kills'] ?? 0)));
            $skin        = mb_substr(preg_replace('/[^a-zA-Z0-9_-]/', '', strval($data['ship_skin'] ?? 'cyan')) ?: 'cyan', 0, 32);
            $duration    = max(0, min(86400, intval($data['play_duration_seconds'] ?? 0)));
            $rawReason   = preg_replace('/[^a-zA-Z0-9_ -]/', '', trim(strval($data['game_over_reason'] ?? 'hull_breach')));
            $reason      = mb_substr($rawReason ?: 'hull_breach', 0, 64);
            $now         = date('Y-m-d H:i:s');

            $perks = $data['perks_used'] ?? [];
            $perksArr = is_array($perks) ? array_slice($perks, 0, 20) : [$perks];
            $perksClean = array_map(fn($p) => mb_substr(preg_replace('/[^a-zA-Z0-9_ -]/', '', strval($p)), 0, 32), $perksArr);
            $perksStr = mb_substr(implode(', ', array_filter($perksClean)), 0, 255);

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
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Unknown action']);
            break;
    }

} catch (Exception $e) {
    error_log('[AETHER_TRACK_API_ERROR] ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Internal telemetry error']);
}
