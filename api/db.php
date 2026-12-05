<?php
/**
 * AETHER ARCADE - Database Connection & Table Schema Bootstrap
 * Supports MySQL with automatic SQLite fallback for high reliability.
 */

class Database {
    private static ?PDO $pdo = null;

    public static function getConnection(): PDO {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        // MySQL Configuration (strictly validate schema identifier characters)
        $mysqlHost = getenv('DB_HOST') ?: '127.0.0.1';
        $mysqlPort = strval(intval(getenv('DB_PORT') ?: '3306'));
        $rawDbName = getenv('DB_NAME') ?: 'aether_arcade_db';
        $mysqlDb   = preg_match('/^[a-zA-Z0-9_]{1,64}$/', $rawDbName) ? $rawDbName : 'aether_arcade_db';
        $mysqlUser = getenv('DB_USER') ?: 'root';
        $mysqlPass = getenv('DB_PASS') ?: '';

        try {
            // Try MySQL connection
            $dsn = "mysql:host={$mysqlHost};port={$mysqlPort};dbname={$mysqlDb};charset=utf8mb4";
            $options = [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ];
            self::$pdo = new PDO($dsn, $mysqlUser, $mysqlPass, $options);
            self::initTables(self::$pdo, 'mysql');
            return self::$pdo;
        } catch (PDOException $e) {
            // Attempt to create MySQL database if it doesn't exist
            try {
                $rootDsn = "mysql:host={$mysqlHost};port={$mysqlPort};charset=utf8mb4";
                $rootPdo = new PDO($rootDsn, $mysqlUser, $mysqlPass, $options);
                $rootPdo->exec("CREATE DATABASE IF NOT EXISTS `{$mysqlDb}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
                self::$pdo = new PDO($dsn, $mysqlUser, $mysqlPass, $options);
                self::initTables(self::$pdo, 'mysql');
                return self::$pdo;
            } catch (Exception $e2) {
                // Fallback to SQLite
                $dataDir = __DIR__ . '/data';
                if (!is_dir($dataDir)) {
                    @mkdir($dataDir, 0750, true);
                }
                $htaccessPath = $dataDir . '/.htaccess';
                if (!file_exists($htaccessPath)) {
                    @file_put_contents($htaccessPath, "Require all denied\nDeny from all\n");
                }
                $sqlitePath = $dataDir . '/analytics.sqlite';
                self::$pdo = new PDO("sqlite:" . $sqlitePath);
                self::$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
                self::$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
                self::$pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
                @self::$pdo->exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
                self::initTables(self::$pdo, 'sqlite');
                return self::$pdo;
            }
        }
    }

    private static function initTables(PDO $pdo, string $driver): void {
        if ($driver === 'mysql') {
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS visitors (
                    visitor_id VARCHAR(64) PRIMARY KEY,
                    first_visit_at DATETIME NOT NULL,
                    last_visit_at DATETIME NOT NULL,
                    total_visits INT NOT NULL DEFAULT 1,
                    visitor_type VARCHAR(16) NOT NULL DEFAULT 'new',
                    platform VARCHAR(32) NOT NULL DEFAULT 'web',
                    device_info VARCHAR(255) DEFAULT '',
                    ip_address VARCHAR(45) DEFAULT '',
                    total_time_spent INT NOT NULL DEFAULT 0,
                    games_played INT NOT NULL DEFAULT 0,
                    highest_score INT NOT NULL DEFAULT 0,
                    highest_wave INT NOT NULL DEFAULT 1,
                    scrap_balance INT NOT NULL DEFAULT 0,
                    total_points_earned INT NOT NULL DEFAULT 0,
                    hangar_unlocks TEXT,
                    hangar_loadout TEXT,
                    INDEX idx_platform (platform),
                    INDEX idx_visitor_type (visitor_type),
                    INDEX idx_last_visit (last_visit_at),
                    INDEX idx_highest_score (highest_score)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

                CREATE TABLE IF NOT EXISTS visitor_sessions (
                    session_id VARCHAR(64) PRIMARY KEY,
                    visitor_id VARCHAR(64) NOT NULL,
                    platform VARCHAR(32) NOT NULL DEFAULT 'web',
                    start_time DATETIME NOT NULL,
                    last_heartbeat DATETIME NOT NULL,
                    duration_seconds INT NOT NULL DEFAULT 0,
                    games_started INT NOT NULL DEFAULT 0,
                    games_completed INT NOT NULL DEFAULT 0,
                    ip_address VARCHAR(45) DEFAULT '',
                    user_agent TEXT,
                    INDEX idx_visitor (visitor_id),
                    INDEX idx_start_time (start_time)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

                CREATE TABLE IF NOT EXISTS game_scores (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    session_id VARCHAR(64) DEFAULT '',
                    visitor_id VARCHAR(64) NOT NULL,
                    platform VARCHAR(32) NOT NULL DEFAULT 'web',
                    score INT NOT NULL DEFAULT 0,
                    highest_wave INT NOT NULL DEFAULT 1,
                    max_combo INT NOT NULL DEFAULT 1,
                    enemies_killed INT NOT NULL DEFAULT 0,
                    boss_kills INT NOT NULL DEFAULT 0,
                    ship_skin VARCHAR(32) DEFAULT 'cyan',
                    perks_used TEXT,
                    points_earned INT NOT NULL DEFAULT 0,
                    play_duration_seconds INT NOT NULL DEFAULT 0,
                    game_over_reason VARCHAR(64) DEFAULT 'hull_breach',
                    created_at DATETIME NOT NULL,
                    INDEX idx_visitor_id (visitor_id),
                    INDEX idx_score (score),
                    INDEX idx_created_at (created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            ");
        } else {
            // SQLite DDL
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS visitors (
                    visitor_id TEXT PRIMARY KEY,
                    first_visit_at TEXT NOT NULL,
                    last_visit_at TEXT NOT NULL,
                    total_visits INTEGER NOT NULL DEFAULT 1,
                    visitor_type TEXT NOT NULL DEFAULT 'new',
                    platform TEXT NOT NULL DEFAULT 'web',
                    device_info TEXT DEFAULT '',
                    ip_address TEXT DEFAULT '',
                    total_time_spent INTEGER NOT NULL DEFAULT 0,
                    games_played INTEGER NOT NULL DEFAULT 0,
                    highest_score INTEGER NOT NULL DEFAULT 0,
                    highest_wave INTEGER NOT NULL DEFAULT 1,
                    scrap_balance INTEGER NOT NULL DEFAULT 0,
                    total_points_earned INTEGER NOT NULL DEFAULT 0,
                    hangar_unlocks TEXT,
                    hangar_loadout TEXT
                );

                CREATE TABLE IF NOT EXISTS visitor_sessions (
                    session_id TEXT PRIMARY KEY,
                    visitor_id TEXT NOT NULL,
                    platform TEXT NOT NULL DEFAULT 'web',
                    start_time TEXT NOT NULL,
                    last_heartbeat TEXT NOT NULL,
                    duration_seconds INTEGER NOT NULL DEFAULT 0,
                    games_started INTEGER NOT NULL DEFAULT 0,
                    games_completed INTEGER NOT NULL DEFAULT 0,
                    ip_address TEXT DEFAULT '',
                    user_agent TEXT
                );

                CREATE TABLE IF NOT EXISTS game_scores (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT DEFAULT '',
                    visitor_id TEXT NOT NULL,
                    platform TEXT NOT NULL DEFAULT 'web',
                    score INTEGER NOT NULL DEFAULT 0,
                    highest_wave INTEGER NOT NULL DEFAULT 1,
                    max_combo INTEGER NOT NULL DEFAULT 1,
                    enemies_killed INTEGER NOT NULL DEFAULT 0,
                    boss_kills INTEGER NOT NULL DEFAULT 0,
                    ship_skin TEXT DEFAULT 'cyan',
                    perks_used TEXT,
                    points_earned INTEGER NOT NULL DEFAULT 0,
                    play_duration_seconds INTEGER NOT NULL DEFAULT 0,
                    game_over_reason TEXT DEFAULT 'hull_breach',
                    created_at TEXT NOT NULL
                );
            ");
        }
        self::ensureUpgradeColumns($pdo, $driver);
    }

    private static function ensureUpgradeColumns(PDO $pdo, string $driver): void {
        $columns = [
            ['visitors', 'scrap_balance', 'INT NOT NULL DEFAULT 0', 'INTEGER NOT NULL DEFAULT 0'],
            ['visitors', 'total_points_earned', 'INT NOT NULL DEFAULT 0', 'INTEGER NOT NULL DEFAULT 0'],
            ['visitors', 'hangar_unlocks', 'TEXT', 'TEXT'],
            ['visitors', 'hangar_loadout', 'TEXT', 'TEXT'],
            ['game_scores', 'points_earned', 'INT NOT NULL DEFAULT 0', 'INTEGER NOT NULL DEFAULT 0'],
        ];
        foreach ($columns as [$table, $col, $mysqlDef, $sqliteDef]) {
            if (!preg_match('/^[a-z_]+$/', $table) || !preg_match('/^[a-z_]+$/', $col)) {
                continue;
            }
            if ($driver === 'mysql') {
                $stmt = $pdo->prepare(
                    "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?"
                );
                $stmt->execute([$table, $col]);
                if ((int)$stmt->fetchColumn() === 0) {
                    $pdo->exec("ALTER TABLE `{$table}` ADD COLUMN `{$col}` {$mysqlDef}");
                }
            } else {
                $cols = $pdo->query("PRAGMA table_info({$table})")->fetchAll();
                $exists = false;
                foreach ($cols as $info) {
                    if (($info['name'] ?? '') === $col) {
                        $exists = true;
                        break;
                    }
                }
                if (!$exists) {
                    $pdo->exec("ALTER TABLE {$table} ADD COLUMN {$col} {$sqliteDef}");
                }
            }
        }
    }
}
