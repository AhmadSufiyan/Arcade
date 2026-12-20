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
$isRenderOrigin = (bool) preg_match('/^https:\/\/(?:aether-drift|soldier-of-galaxy)(?:-[a-z0-9-]+)?\.onrender\.com$/i', $origin);
if ($origin !== '' && ($isRenderOrigin || in_array($origin, $allowedOrigins, true))) {
    header("Access-Control-Allow-Origin: {$origin}");
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET' && trim(strval($_GET['action'] ?? '')) === 'leaderboard') {
    $ip = ad_client_ip();
    $rateRetry = ad_ip_rate_limit_check('leaderboard', $ip, 60, 60, 20, true);
    if ($rateRetry !== null) {
        http_response_code(429);
        echo json_encode(['success' => false, 'error' => "Rate limit exceeded. Retry in {$rateRetry}s"]);
        exit;
    }
    try {
        $limit = max(1, min(50, intval($_GET['limit'] ?? 20)));
        $pdo = Database::getConnection();
        $stmt = $pdo->prepare("
            SELECT visitor_id, platform, MAX(score) AS score, MAX(highest_wave) AS wave, MAX(max_combo) AS max_combo
            FROM game_scores
            WHERE score > 0
            GROUP BY visitor_id, platform
            ORDER BY score DESC
            LIMIT ?
        ");
        $stmt->bindValue(1, $limit, PDO::PARAM_INT);
        $stmt->execute();
        $rows = [];
        foreach ($stmt->fetchAll() as $row) {
            $cleanId = preg_replace('/[^A-Za-z0-9]/', '', strval($row['visitor_id'] ?? ''));
            $tag = strtoupper(substr($cleanId !== '' ? $cleanId : 'SOG', -3));
            $tag = str_pad($tag, 3, '0', STR_PAD_LEFT);
            $rows[] = [
                'initials' => $tag,
                'score'    => max(0, intval($row['score'] ?? 0)),
                'wave'     => max(1, intval($row['wave'] ?? 1)),
                'combo'    => max(1, intval($row['max_combo'] ?? 1)),
                'platform' => ad_sanitize_platform(strval($row['platform'] ?? 'web')),
            ];
        }
        echo json_encode(['success' => true, 'leaderboard' => $rows]);
    } catch (Exception $e) {
        error_log('[SOG_LEADERBOARD_ERROR] ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Leaderboard unavailable']);
    }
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

function ad_hangar_catalog(): array {
    return [
        'standard' => ['cat' => 'weapons', 'cost' => 0],
        'heavy_cannon' => ['cat' => 'weapons', 'cost' => 9000],
        'twin_linked' => ['cat' => 'weapons', 'cost' => 11000],
        'spread_shot' => ['cat' => 'weapons', 'cost' => 13000],
        'rail_lance' => ['cat' => 'weapons', 'cost' => 17500],
        'standard_phase' => ['cat' => 'dash', 'cost' => 0],
        'afterimage' => ['cat' => 'dash', 'cost' => 7500],
        'blink' => ['cat' => 'dash', 'cost' => 12000],
        'capacitor_dash' => ['cat' => 'dash', 'cost' => 14000],
        'orb_attractor' => ['cat' => 'passives', 'cost' => 6000],
        'combo_stabilizer' => ['cat' => 'passives', 'cost' => 8000],
        'emergency_repair' => ['cat' => 'passives', 'cost' => 10000],
        'threat_scanner' => ['cat' => 'passives', 'cost' => 9000],
        'heat_sink' => ['cat' => 'passives', 'cost' => 11000],
        'standard_atom' => ['cat' => 'atomCore', 'cost' => 0],
        'wide_burst' => ['cat' => 'atomCore', 'cost' => 10000],
        'focused_singularity' => ['cat' => 'atomCore', 'cost' => 13500],
        'chain_reaction' => ['cat' => 'atomCore', 'cost' => 16000],
    ];
}

function ad_sanitize_unlocks($raw): array {
    $catalog = ad_hangar_catalog();
    $defaults = ['standard', 'standard_phase', 'standard_atom'];
    $arr = is_array($raw) ? $raw : (is_string($raw) ? (json_decode($raw, true) ?: []) : []);
    $clean = [];
    foreach ($arr as $id) {
        $key = trim(strval($id));
        if (isset($catalog[$key]) && !in_array($key, $clean, true)) {
            $clean[] = $key;
        }
    }
    foreach ($defaults as $def) {
        if (!in_array($def, $clean, true)) {
            array_unshift($clean, $def);
        }
    }
    return $clean;
}

function ad_sanitize_loadout($raw, array $unlocked): array {
    $catalog = ad_hangar_catalog();
    $arr = is_array($raw) ? $raw : (is_string($raw) ? (json_decode($raw, true) ?: []) : []);
    $w = trim(strval($arr['weapon'] ?? 'standard'));
    $d = trim(strval($arr['dash'] ?? 'standard_phase'));
    $a = trim(strval($arr['atomCore'] ?? 'standard_atom'));
    $pList = is_array($arr['passives'] ?? null) ? $arr['passives'] : [];

    $weapon = (isset($catalog[$w]) && $catalog[$w]['cat'] === 'weapons' && in_array($w, $unlocked, true)) ? $w : 'standard';
    $dash = (isset($catalog[$d]) && $catalog[$d]['cat'] === 'dash' && in_array($d, $unlocked, true)) ? $d : 'standard_phase';
    $atomCore = (isset($catalog[$a]) && $catalog[$a]['cat'] === 'atomCore' && in_array($a, $unlocked, true)) ? $a : 'standard_atom';
    $passives = [];
    foreach ($pList as $p) {
        $pk = trim(strval($p));
        if (isset($catalog[$pk]) && $catalog[$pk]['cat'] === 'passives' && in_array($pk, $unlocked, true) && !in_array($pk, $passives, true)) {
            $passives[] = $pk;
            if (count($passives) >= 2) break;
        }
    }
    return [
        'weapon' => $weapon,
        'dash' => $dash,
        'passives' => $passives,
        'atomCore' => $atomCore,
    ];
}

function ad_fetch_visitor_profile(PDO $pdo, string $visitorId): array {
    $stmt = $pdo->prepare("SELECT visitor_id, highest_score, highest_wave, scrap_balance, total_points_earned, hangar_unlocks, hangar_loadout FROM visitors WHERE visitor_id = ?");
    $stmt->execute([$visitorId]);
    $row = $stmt->fetch();
    $unlocks = ad_sanitize_unlocks($row['hangar_unlocks'] ?? []);
    $loadout = ad_sanitize_loadout($row['hangar_loadout'] ?? [], $unlocks);
    return [
        'visitor_id' => $visitorId,
        'scrap_balance' => max(0, intval($row['scrap_balance'] ?? 0)),
        'total_points_earned' => max(0, intval($row['total_points_earned'] ?? 0)),
        'highest_score' => max(0, intval($row['highest_score'] ?? 0)),
        'highest_wave' => max(1, intval($row['highest_wave'] ?? 1)),
        'hangar_unlocks' => $unlocks,
        'hangar_loadout' => $loadout,
    ];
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
                    (visitor_id, first_visit_at, last_visit_at, total_visits, visitor_type, platform, device_info, ip_address, total_time_spent, games_played, highest_score, highest_wave, scrap_balance, total_points_earned, hangar_unlocks, hangar_loadout)
                    VALUES (?, ?, ?, 1, 'new', ?, ?, ?, 0, 0, 0, 1, 0, 0, ?, ?)
                ");
                $defUnlocks = json_encode(['standard', 'standard_phase', 'standard_atom']);
                $defLoadout = json_encode(['weapon' => 'standard', 'dash' => 'standard_phase', 'passives' => [], 'atomCore' => 'standard_atom']);
                $ins->execute([$visitorId, $now, $now, $platform, $deviceInfo, $ip, $defUnlocks, $defLoadout]);
            }

            // Create new visitor session
            $sessIns = $pdo->prepare("
                INSERT INTO visitor_sessions 
                (session_id, visitor_id, platform, start_time, last_heartbeat, duration_seconds, games_started, games_completed, ip_address, user_agent)
                VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
            ");
            $sessIns->execute([$sessionId, $visitorId, $platform, $now, $now, $ip, substr($userAgent, 0, 500)]);

            $profile = ad_fetch_visitor_profile($pdo, $visitorId);
            echo json_encode([
                'success'    => true,
                'is_new'     => $isNew,
                'visitor_id' => $visitorId,
                'session_id' => $sessionId,
                'platform'   => $platform,
                'profile'    => $profile,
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

            // Sanity-validate telemetry integrity before crediting upgrade points
            if (($score > 5000 && $duration < 5) || ($wave > 5 && $duration < 10)) {
                http_response_code(422);
                echo json_encode(['success' => false, 'error' => 'Run telemetry failed sanity check']);
                break;
            }
            if (!empty($visitorId)) {
                $scoreRate = ad_ip_rate_limit_check('score_' . $visitorId, $ip, 15, 60, 30, true);
                if ($scoreRate !== null) {
                    http_response_code(429);
                    echo json_encode(['success' => false, 'error' => "Score submission rate limit exceeded. Retry in {$scoreRate}s"]);
                    break;
                }
            }

            // Compute strictly bounded server-validated upgrade points earned from run score & progress
            $basePoints = intval(floor($score / 100)) + max(1, $wave) * 15 + ($maxCombo >= 8 ? 50 : 0);
            $serverMaxPoints = intval(floor($score / 100)) + $wave * 40 + $bossKills * 60 + 250;
            $rawClientPoints = isset($data['points_earned']) ? intval($data['points_earned']) : $basePoints;
            $pointsEarned = max(0, min($serverMaxPoints, $rawClientPoints));

            // Record game score run
            $scoreIns = $pdo->prepare("
                INSERT INTO game_scores 
                (session_id, visitor_id, platform, score, highest_wave, max_combo, enemies_killed, boss_kills, ship_skin, perks_used, points_earned, play_duration_seconds, game_over_reason, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ");
            $scoreIns->execute([
                $sessionId, $visitorId, $platform, $score, $wave, $maxCombo,
                $kills, $bossKills, $skin, $perksStr, $pointsEarned, $duration, $reason, $now
            ]);
            $runId = $pdo->lastInsertId();

            // Update cumulative visitor stats & credit upgrade points balance
            if (!empty($visitorId)) {
                $chk = $pdo->prepare("SELECT visitor_id FROM visitors WHERE visitor_id = ?");
                $chk->execute([$visitorId]);
                if (!$chk->fetch()) {
                    $defUnlocks = json_encode(['standard', 'standard_phase', 'standard_atom']);
                    $defLoadout = json_encode(['weapon' => 'standard', 'dash' => 'standard_phase', 'passives' => [], 'atomCore' => 'standard_atom']);
                    $pdo->prepare("
                        INSERT INTO visitors (visitor_id, first_visit_at, last_visit_at, total_visits, visitor_type, platform, device_info, ip_address, total_time_spent, games_played, highest_score, highest_wave, scrap_balance, total_points_earned, hangar_unlocks, hangar_loadout)
                        VALUES (?, ?, ?, 1, 'new', ?, '', ?, 0, 0, 0, 1, 0, 0, ?, ?)
                    ")->execute([$visitorId, $now, $now, $platform, $ip, $defUnlocks, $defLoadout]);
                }

                // If MySQL, use GREATEST(); if SQLite, use MAX()
                $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
                if ($driver === 'mysql') {
                    $visUpd = $pdo->prepare("
                        UPDATE visitors 
                        SET games_played = games_played + 1,
                            highest_score = GREATEST(highest_score, ?),
                            highest_wave = GREATEST(highest_wave, ?),
                            scrap_balance = scrap_balance + ?,
                            total_points_earned = total_points_earned + ?,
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
                            scrap_balance = scrap_balance + ?,
                            total_points_earned = total_points_earned + ?,
                            total_time_spent = total_time_spent + ?,
                            last_visit_at = ?
                        WHERE visitor_id = ?
                    ");
                }
                $visUpd->execute([$score, $wave, $pointsEarned, $pointsEarned, $duration, $now, $visitorId]);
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

            $profile = !empty($visitorId) ? ad_fetch_visitor_profile($pdo, $visitorId) : null;
            echo json_encode([
                'success'       => true,
                'run_id'        => $runId,
                'score'         => $score,
                'wave'          => $wave,
                'points_earned' => $pointsEarned,
                'profile'       => $profile,
            ]);
            break;
        }

        case 'get_profile': {
            $visitorId = ad_sanitize_id(strval($data['visitor_id'] ?? ''));
            if ($visitorId === '') {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Missing visitor_id']);
                break;
            }
            $profile = ad_fetch_visitor_profile($pdo, $visitorId);
            echo json_encode(['success' => true, 'profile' => $profile]);
            break;
        }

        case 'unlock_upgrade': {
            $visitorId = ad_sanitize_id(strval($data['visitor_id'] ?? ''));
            $moduleId  = trim(strval($data['module_id'] ?? ''));
            $catalog   = ad_hangar_catalog();
            if ($visitorId === '' || !isset($catalog[$moduleId])) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Invalid visitor_id or module_id']);
                break;
            }
            $cost = intval($catalog[$moduleId]['cost']);
            $pdo->beginTransaction();
            try {
                $profile = ad_fetch_visitor_profile($pdo, $visitorId);
                $unlocks = $profile['hangar_unlocks'];
                if (!in_array($moduleId, $unlocks, true)) {
                    if ($cost > 0) {
                        $deductStmt = $pdo->prepare("UPDATE visitors SET scrap_balance = scrap_balance - ? WHERE visitor_id = ? AND scrap_balance >= ?");
                        $deductStmt->execute([$cost, $visitorId, $cost]);
                        if ($deductStmt->rowCount() === 0) {
                            $pdo->rollBack();
                            http_response_code(409);
                            echo json_encode(['success' => false, 'error' => 'Insufficient upgrade points', 'profile' => $profile]);
                            break;
                        }
                    }
                    $unlocks[] = $moduleId;
                }
                $loadout = isset($data['hangar_loadout'])
                    ? ad_sanitize_loadout($data['hangar_loadout'], $unlocks)
                    : $profile['hangar_loadout'];
                $upd = $pdo->prepare("UPDATE visitors SET hangar_unlocks = ?, hangar_loadout = ?, last_visit_at = ? WHERE visitor_id = ?");
                $upd->execute([json_encode($unlocks), json_encode($loadout), date('Y-m-d H:i:s'), $visitorId]);
                $pdo->commit();
                echo json_encode(['success' => true, 'profile' => ad_fetch_visitor_profile($pdo, $visitorId)]);
            } catch (Exception $txErr) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $txErr;
            }
            break;
        }

        case 'sync_upgrades': {
            $visitorId = ad_sanitize_id(strval($data['visitor_id'] ?? ''));
            $platform  = ad_sanitize_platform(strval($data['platform'] ?? 'web'));
            if ($visitorId === '') {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Missing visitor_id']);
                break;
            }
            $now = date('Y-m-d H:i:s');
            $chk = $pdo->prepare("SELECT visitor_id FROM visitors WHERE visitor_id = ?");
            $chk->execute([$visitorId]);
            if (!$chk->fetch()) {
                $defUnlocks = json_encode(['standard', 'standard_phase', 'standard_atom']);
                $defLoadout = json_encode(['weapon' => 'standard', 'dash' => 'standard_phase', 'passives' => [], 'atomCore' => 'standard_atom']);
                $pdo->prepare("
                    INSERT INTO visitors (visitor_id, first_visit_at, last_visit_at, total_visits, visitor_type, platform, device_info, ip_address, total_time_spent, games_played, highest_score, highest_wave, scrap_balance, total_points_earned, hangar_unlocks, hangar_loadout)
                    VALUES (?, ?, ?, 1, 'new', ?, '', ?, 0, 0, 0, 1, 0, 0, ?, ?)
                ")->execute([$visitorId, $now, $now, $platform, $ip, $defUnlocks, $defLoadout]);
            }

            $syncRate = ad_ip_rate_limit_check('sync_' . $visitorId, $ip, 10, 300, 120, true);
            if ($syncRate !== null) {
                http_response_code(429);
                echo json_encode(['success' => false, 'error' => "Upgrade sync throttled. Retry in {$syncRate}s"]);
                break;
            }

            $pendingPoints = max(0, min(5000, intval($data['pending_points'] ?? 0)));
            $clientUnlocks = ad_sanitize_unlocks($data['hangar_unlocks'] ?? []);
            $catalog = ad_hangar_catalog();

            $pdo->beginTransaction();
            try {
                $current = ad_fetch_visitor_profile($pdo, $visitorId);
                $availBalance = max(0, intval($current['scrap_balance'])) + $pendingPoints;
                $mergedUnlocks = $current['hangar_unlocks'];
                $spentCost = 0;

                // Only permit adding new paid Hangar unlocks if available scrap balance covers their server catalog cost
                foreach ($clientUnlocks as $modId) {
                    if (!in_array($modId, $mergedUnlocks, true) && isset($catalog[$modId])) {
                        $modCost = max(0, intval($catalog[$modId]['cost'] ?? 0));
                        if (($availBalance - $spentCost) >= $modCost) {
                            $spentCost += $modCost;
                            $mergedUnlocks[] = $modId;
                        }
                    }
                }

                $netDelta = $pendingPoints - $spentCost;
                $mergedLoadout = isset($data['hangar_loadout'])
                    ? ad_sanitize_loadout($data['hangar_loadout'], $mergedUnlocks)
                    : $current['hangar_loadout'];

                $upd = $pdo->prepare("
                    UPDATE visitors
                    SET scrap_balance = MAX(0, scrap_balance + ?),
                        total_points_earned = total_points_earned + ?,
                        hangar_unlocks = ?,
                        hangar_loadout = ?,
                        last_visit_at = ?
                    WHERE visitor_id = ?
                ");
                $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
                if ($driver === 'mysql') {
                    $upd = $pdo->prepare("
                        UPDATE visitors
                        SET scrap_balance = GREATEST(0, CAST(scrap_balance AS SIGNED) + ?),
                            total_points_earned = total_points_earned + ?,
                            hangar_unlocks = ?,
                            hangar_loadout = ?,
                            last_visit_at = ?
                        WHERE visitor_id = ?
                    ");
                }
                $upd->execute([
                    $netDelta,
                    $pendingPoints,
                    json_encode($mergedUnlocks),
                    json_encode($mergedLoadout),
                    $now,
                    $visitorId,
                ]);
                $pdo->commit();
                echo json_encode(['success' => true, 'profile' => ad_fetch_visitor_profile($pdo, $visitorId)]);
            } catch (Exception $syncErr) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $syncErr;
            }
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
