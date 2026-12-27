<?php
require_once __DIR__ . '/../api/security.php';
ad_start_secure_session();

// Strict Server-Side Access Control & Idle Session Timeout (30m)
if (!ad_touch_admin_session(1800)) {
    header('Location: login.php');
    exit;
}

$cspNonce = bin2hex(random_bytes(16));
ad_send_security_headers(true, $cspNonce);

$currentUser = htmlspecialchars($_SESSION['admin_user'] ?? 'admin', ENT_QUOTES, 'UTF-8');
$csrfToken = ad_get_csrf_token();
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>SOLDIER OF GALAXY // Command Center & Analytics</title>
  <link rel="icon" type="image/svg+xml" href="../assets/favicon.svg">
  <style>
    :root {
      --bg-dark: #070d1e;
      --bg-card: #0d1833;
      --bg-card-hover: #122246;
      --border-color: rgba(56, 242, 255, 0.22);
      --border-glow: rgba(56, 242, 255, 0.45);
      --cyan: #00ffff;
      --gold: #ffd700;
      --magenta: #ff3df2;
      --emerald: #10b981;
      --red: #ff385c;
      --text-main: #f1f5f9;
      --text-muted: #94a3b8;
      --font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", monospace, sans-serif;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      background-color: var(--bg-dark);
      color: var(--text-main);
      font-family: var(--font-family);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      overflow-x: hidden;
    }

    /* Ambient neon mesh background */
    body::before {
      content: '';
      
      position: fixed;
      inset: 0;
      background: radial-gradient(circle at 15% 15%, rgba(0, 255, 255, 0.04) 0%, transparent 40%),
                  radial-gradient(circle at 85% 85%, rgba(255, 61, 242, 0.04) 0%, transparent 40%);
      pointer-events: none;
      z-index: 0;
    }

    header {
      position: sticky;
      top: 0;
      background: rgba(7, 13, 30, 0.92);
      backdrop-filter: blur(14px);
      border-bottom: 1px solid var(--border-color);
      padding: 14px 28px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      z-index: 100;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-icon {
      font-size: 24px;
      filter: drop-shadow(0 0 8px var(--cyan));
    }

    .brand-title {
      font-size: 19px;
      font-weight: 800;
      letter-spacing: 1.5px;
      color: #fff;
    }

    .brand-subtitle {
      font-size: 11px;
      color: var(--cyan);
      letter-spacing: 1px;
      font-family: monospace;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .operator-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      background: rgba(0, 255, 255, 0.12);
      border: 1px solid rgba(0, 255, 255, 0.35);
      color: var(--cyan);
      font-size: 11px;
      font-weight: 700;
      font-family: monospace;
    }

    .live-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(16, 185, 129, 0.4);
      color: var(--emerald);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.5px;
    }

    .live-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--emerald);
      box-shadow: 0 0 8px var(--emerald);
      animation: pulse-dot 1.8s infinite;
    }

    @keyframes pulse-dot {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.4; transform: scale(0.85); }
    }

    .btn {
      background: rgba(56, 242, 255, 0.12);
      border: 1px solid var(--border-color);
      color: var(--text-main);
      padding: 8px 16px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.2s ease;
      text-decoration: none;
    }

    .btn:hover {
      background: rgba(56, 242, 255, 0.25);
      border-color: var(--cyan);
      box-shadow: 0 0 12px rgba(0, 255, 255, 0.3);
    }

    .btn-gold {
      background: rgba(255, 215, 0, 0.12);
      border-color: rgba(255, 215, 0, 0.35);
      color: var(--gold);
    }
    .btn-gold:hover {
      background: rgba(255, 215, 0, 0.22);
      border-color: var(--gold);
      box-shadow: 0 0 12px rgba(255, 215, 0, 0.3);
    }

    .btn-logout {
      background: rgba(255, 56, 92, 0.12);
      border-color: rgba(255, 56, 92, 0.35);
      color: var(--red);
    }
    .btn-logout:hover {
      background: rgba(255, 56, 92, 0.25);
      border-color: var(--red);
      box-shadow: 0 0 12px rgba(255, 56, 92, 0.35);
    }

    .container {
      max-width: 1440px;
      width: 100%;
      margin: 0 auto;
      padding: 24px;
      position: relative;
      z-index: 1;
      flex: 1;
    }

    /* KPI Grid */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 18px;
      margin-bottom: 28px;
    }

    .kpi-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 10px;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      position: relative;
      overflow: hidden;
      box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35);
      transition: transform 0.2s ease, border-color 0.2s ease;
    }

    .kpi-card:hover {
      transform: translateY(-2px);
      border-color: var(--border-glow);
    }

    .kpi-card::after {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 2px;
      background: linear-gradient(90deg, transparent, var(--cyan), transparent);
    }

    .kpi-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      color: var(--text-muted);
      font-size: 13px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.8px;
    }

    .kpi-value {
      font-size: 32px;
      font-weight: 800;
      letter-spacing: -0.5px;
      color: #fff;
      font-family: monospace;
    }

    .kpi-footer {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: var(--text-muted);
    }

    .badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 700;
      font-family: monospace;
      letter-spacing: 0.5px;
    }

    .badge-cyan { background: rgba(0, 255, 255, 0.15); color: var(--cyan); border: 1px solid rgba(0, 255, 255, 0.35); }
    .badge-gold { background: rgba(255, 215, 0, 0.15); color: var(--gold); border: 1px solid rgba(255, 215, 0, 0.35); }
    .badge-magenta { background: rgba(255, 61, 242, 0.15); color: var(--magenta); border: 1px solid rgba(255, 61, 242, 0.35); }
    .badge-green { background: rgba(16, 185, 129, 0.15); color: var(--emerald); border: 1px solid rgba(16, 185, 129, 0.35); }
    .badge-red { background: rgba(255, 56, 92, 0.15); color: var(--red); border: 1px solid rgba(255, 56, 92, 0.35); }

    /* Controls Bar & Tabs */
    .controls-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 14px;
      margin-bottom: 18px;
    }

    .tabs {
      display: flex;
      gap: 8px;
      border-bottom: 1px solid var(--border-color);
      padding-bottom: 2px;
    }

    .tab-btn {
      background: transparent;
      border: none;
      color: var(--text-muted);
      padding: 10px 18px;
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.8px;
      cursor: pointer;
      border-bottom: 2px solid transparent;
      transition: all 0.2s ease;
    }

    .tab-btn.active {
      color: var(--cyan);
      border-bottom-color: var(--cyan);
      text-shadow: 0 0 10px rgba(0, 255, 255, 0.5);
    }

    .filter-group {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .search-input, .select-input {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      color: var(--text-main);
      padding: 8px 14px;
      border-radius: 6px;
      font-size: 13px;
      outline: none;
      transition: border-color 0.2s;
    }

    .search-input:focus, .select-input:focus {
      border-color: var(--cyan);
      box-shadow: 0 0 8px rgba(0, 255, 255, 0.3);
    }

    /* Data Tables */
    .table-container {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 10px;
      overflow-x: auto;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
    }

    table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
      font-size: 13px;
    }

    th {
      background: rgba(4, 9, 23, 0.95);
      color: var(--cyan);
      font-weight: 700;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      padding: 14px 16px;
      border-bottom: 1px solid var(--border-color);
      white-space: nowrap;
    }

    td {
      padding: 12px 16px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.05);
      color: #e2e8f0;
      white-space: nowrap;
    }

    tr:hover td {
      background: var(--bg-card-hover);
    }

    .pagination {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 14px 20px;
      background: rgba(7, 13, 30, 0.7);
      border-top: 1px solid var(--border-color);
      font-size: 13px;
      color: var(--text-muted);
    }

    footer {
      border-top: 1px solid rgba(255, 255, 255, 0.06);
      padding: 18px 28px;
      text-align: center;
      color: var(--text-muted);
      font-size: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    @media (max-width: 768px) {
      header {
        flex-wrap: wrap;
        gap: 12px;
        padding: 12px 16px;
      }
      .header-actions {
        width: 100%;
        flex-wrap: wrap;
        gap: 8px;
      }
      .container {
        padding: 14px;
      }
      .kpi-grid {
        grid-template-columns: 1fr;
        gap: 12px;
      }
      .kpi-value {
        font-size: 26px;
      }
      .tabs {
        width: 100%;
        overflow-x: auto;
        white-space: nowrap;
      }
      .tab-btn {
        padding: 8px 12px;
        font-size: 12px;
      }
      .filter-group {
        width: 100%;
        flex-wrap: wrap;
      }
      .search-input, .select-input {
        flex: 1 1 140px;
        min-width: 0;
      }
      footer {
        padding: 14px 16px;
        justify-content: center;
      }
    }
  </style>
</head>
<body>

  <!-- Top Header Navigation -->
  <header>
    <div class="brand">
      <div class="brand-icon">⚛</div>
      <div>
        <div class="brand-title">SOLDIER OF GALAXY</div>
        <div class="brand-subtitle">COMMAND CENTER // ANALYTICS & TELEMETRY</div>
      </div>
    </div>
    <div class="header-actions">
      <div class="operator-badge">
        <span>👤 OPERATOR:</span>
        <strong style="color: #fff;"><?= $currentUser ?></strong>
      </div>
      <div class="live-badge" id="liveUsersBadge">
        <div class="live-dot"></div>
        <span id="liveUsersCount">0 LIVE PLAYERS</span>
      </div>
      <button class="btn btn-gold" id="btnExportCsv">📥 EXPORT CSV</button>
      <button class="btn" id="btnRefresh">🔄 REFRESH</button>
      <form method="POST" action="logout.php" style="margin:0;">
        <input type="hidden" name="csrf_token" value="<?= htmlspecialchars($csrfToken, ENT_QUOTES, 'UTF-8') ?>">
        <button type="submit" class="btn btn-logout" id="btnLogout">🔒 LOGOUT</button>
      </form>
    </div>
  </header>

  <!-- Main Analytics Container -->
  <main class="container">

    <!-- KPI Metric Cards -->
    <section class="kpi-grid">
      <!-- 1. Total Visitors -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span>👥 Total Visitors</span>
          <span class="badge badge-cyan" id="badgeVisitorSplit">0% NEW</span>
        </div>
        <div class="kpi-value" id="kpiTotalVisitors">0</div>
        <div class="kpi-footer">
          <span>Today: <strong id="kpiVisitorsToday" style="color: #fff;">0</strong></span>
          <span>•</span>
          <span>7 Days: <strong id="kpiVisitors7d" style="color: #fff;">0</strong></span>
        </div>
      </div>

      <!-- 2. New vs Repeated -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span>🔄 Visitor Loyalty</span>
          <span class="badge badge-green" id="badgeRepeatedRatio">REPEATED</span>
        </div>
        <div class="kpi-value">
          <span id="kpiNewCount" style="color: var(--cyan);">0</span>
          <span style="color: var(--text-muted); font-size: 20px;">/</span>
          <span id="kpiRepeatedCount" style="color: var(--gold);">0</span>
        </div>
        <div class="kpi-footer">
          <span><span style="color: var(--cyan);">●</span> New</span>
          <span><span style="color: var(--gold);">●</span> Repeated Visitors</span>
        </div>
      </div>

      <!-- 3. Active Time Spent -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span>⏱️ Total Time Spent</span>
          <span class="badge badge-gold">ACTIVE TIME</span>
        </div>
        <div class="kpi-value" id="kpiTotalTime">0m</div>
        <div class="kpi-footer">
          <span>Avg Session: <strong id="kpiAvgTime" style="color: #fff;">0m</strong></span>
        </div>
      </div>

      <!-- 4. Games Played & High Score -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span>🎮 Games Played</span>
          <span class="badge badge-magenta" id="badgeHighScore">HIGH: 0</span>
        </div>
        <div class="kpi-value" id="kpiTotalGames">0</div>
        <div class="kpi-footer">
          <span>Avg Run Score: <strong id="kpiAvgScore" style="color: #fff;">0</strong></span>
        </div>
      </div>

      <!-- 5. Platform Breakdown -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span>📱 Platforms</span>
          <span class="badge badge-cyan">DEVICES</span>
        </div>
        <div style="display: flex; gap: 10px; margin-top: 4px;">
          <div style="flex: 1;">
            <div style="font-size: 11px; color: var(--text-muted);">WEB</div>
            <div style="font-size: 18px; font-weight: 700; color: #fff;" id="kpiPlatformWeb">0</div>
          </div>
          <div style="flex: 1;">
            <div style="font-size: 11px; color: var(--text-muted);">APP (APK)</div>
            <div style="font-size: 18px; font-weight: 700; color: var(--gold);" id="kpiPlatformApp">0</div>
          </div>
          <div style="flex: 1;">
            <div style="font-size: 11px; color: var(--text-muted);">PWA</div>
            <div style="font-size: 18px; font-weight: 700; color: var(--magenta);" id="kpiPlatformPwa">0</div>
          </div>
        </div>
      </div>
    </section>

    <!-- Controls Row & Tabs -->
    <div class="controls-row">
      <div class="tabs">
        <button class="tab-btn active" data-tab="visitors">👥 VISITORS LIST</button>
        <button class="tab-btn" data-tab="scores">🏆 GAME RUNS & SCORES</button>
        <button class="tab-btn" data-tab="sessions">⏱️ ACTIVE SESSIONS</button>
        <button class="tab-btn" data-tab="funnel">📊 DIFFICULTY FUNNEL</button>
      </div>

      <div class="filter-group">
        <input type="text" id="searchInput" class="search-input" placeholder="Search ID / device / skin...">
        <select id="platformFilter" class="select-input">
          <option value="">All Platforms</option>
          <option value="web">Web Browser</option>
          <option value="android_app">Android App</option>
          <option value="pwa">PWA</option>
        </select>
        <select id="typeFilter" class="select-input">
          <option value="">All Visitors</option>
          <option value="new">New Visitors</option>
          <option value="repeated">Repeated Visitors</option>
        </select>
      </div>
    </div>

    <!-- Data Table Container -->
    <div class="table-container">
      <!-- 1. Visitors Table -->
      <table id="tableVisitors">
        <thead>
          <tr>
            <th>Visitor ID</th>
            <th>Type</th>
            <th>Platform</th>
            <th>Visits</th>
            <th>Total Time</th>
            <th>Games</th>
            <th>High Score</th>
            <th>Upgrade Pts</th>
            <th>Max Wave</th>
            <th>Device & Environment</th>
            <th>First Visit</th>
            <th>Last Active</th>
          </tr>
        </thead>
        <tbody id="visitorsTbody">
          <tr><td colspan="12" style="text-align: center; color: var(--text-muted);">Loading visitors data...</td></tr>
        </tbody>
      </table>

      <!-- 2. Game Scores Table -->
      <table id="tableScores" style="display: none;">
        <thead>
          <tr>
            <th>Date & Time</th>
            <th>Visitor ID</th>
            <th>Platform</th>
            <th>Final Score</th>
            <th>Upgrade Pts</th>
            <th>Highest Wave</th>
            <th>Max Combo</th>
            <th>Kills</th>
            <th>Boss Kills</th>
            <th>Chassis Skin</th>
            <th>Perks Chosen</th>
            <th>Play Duration</th>
            <th>Cause of Loss</th>
          </tr>
        </thead>
        <tbody id="scoresTbody">
          <tr><td colspan="13" style="text-align: center; color: var(--text-muted);">Loading scores data...</td></tr>
        </tbody>
      </table>

      <!-- 3. Sessions Table -->
      <table id="tableSessions" style="display: none;">
        <thead>
          <tr>
            <th>Session ID</th>
            <th>Visitor ID</th>
            <th>Platform</th>
            <th>Active Duration</th>
            <th>Games Played</th>
            <th>Started At</th>
            <th>Last Ping</th>
            <th>IP Address</th>
          </tr>
        </thead>
        <tbody id="sessionsTbody">
          <tr><td colspan="8" style="text-align: center; color: var(--text-muted);">Loading session telemetry...</td></tr>
        </tbody>
      </table>

      <!-- 4. Wave & Difficulty Drop-off Funnel Table -->
      <table id="tableFunnel" style="display: none;">
        <thead>
          <tr>
            <th>Wave Reached</th>
            <th>Total Runs Ended</th>
            <th>Share of Runs</th>
            <th>Avg Score</th>
            <th>Avg Survival</th>
            <th>Avg Boss Kills</th>
            <th>Boss / Doomsday Deaths</th>
          </tr>
        </thead>
        <tbody id="funnelTbody">
          <tr><td colspan="7" style="text-align: center; color: var(--text-muted);">Loading difficulty funnel...</td></tr>
        </tbody>
      </table>

      <div class="pagination">
        <span id="pageInfo">Showing 0 records</span>
        <div style="display: flex; gap: 8px;">
          <button class="btn" id="btnPrevPage">◀ PREV</button>
          <button class="btn" id="btnNextPage">NEXT ▶</button>
        </div>
      </div>
    </div>

  </main>

  <footer>
    <div>SOLDIER OF GALAXY (SOG) // SECURE DATABASE TELEMETRY SYSTEM</div>
    <div>APACHE 2.4 • PHP 8.2 • MYSQL / MARIADB</div>
  </footer>

  <script nonce="<?= htmlspecialchars($cspNonce, ENT_QUOTES, 'UTF-8') ?>">
    let activeTab = 'visitors';
    let currentOffset = 0;
    const pageLimit = 25;
    let autoRefreshTimer = null;

    function escapeHtml(val) {
      return String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    // Elements
    const btnRefresh = document.getElementById('btnRefresh');
    const btnExportCsv = document.getElementById('btnExportCsv');
    const searchInput = document.getElementById('searchInput');
    const platformFilter = document.getElementById('platformFilter');
    const typeFilter = document.getElementById('typeFilter');
    const btnPrevPage = document.getElementById('btnPrevPage');
    const btnNextPage = document.getElementById('btnNextPage');
    const pageInfo = document.getElementById('pageInfo');

    function formatDuration(sec) {
      sec = Math.round(Number(sec) || 0);
      if (sec < 60) return `${sec}s`;
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      if (m < 60) return `${m}m ${s}s`;
      const h = Math.floor(m / 60);
      const remM = m % 60;
      return `${h}h ${remM}m`;
    }

    async function apiRequest(endpoint, params = {}) {
      const url = new URL('../api/admin_api.php', window.location.href);
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== '') url.searchParams.set(k, v);
      }

      const res = await fetch(url.toString(), {
        credentials: 'same-origin'
      });

      if (res.status === 401) {
        window.location.href = 'login.php';
        throw new Error('Unauthorized');
      }
      return res.json();
    }

    async function loadSummary() {
      try {
        const json = await apiRequest('summary', { action: 'summary' });
        if (!json.success) return;
        const d = json.data;

        document.getElementById('kpiTotalVisitors').textContent = (d.total_visitors || 0).toLocaleString('en-IN');
        document.getElementById('kpiVisitorsToday').textContent = (d.visitors_today || 0).toLocaleString('en-IN');
        document.getElementById('kpiVisitors7d').textContent = (d.visitors_7d || 0).toLocaleString('en-IN');

        const newPct = d.total_visitors > 0 ? Math.round((d.new_visitors / d.total_visitors) * 100) : 0;
        document.getElementById('badgeVisitorSplit').textContent = `${newPct}% NEW`;

        document.getElementById('kpiNewCount').textContent = (d.new_visitors || 0).toLocaleString('en-IN');
        document.getElementById('kpiRepeatedCount').textContent = (d.repeated_visitors || 0).toLocaleString('en-IN');

        document.getElementById('kpiTotalTime').textContent = formatDuration(d.total_time_seconds);
        document.getElementById('kpiAvgTime').textContent = formatDuration(d.avg_time_seconds);

        document.getElementById('kpiTotalGames').textContent = (d.total_games || 0).toLocaleString('en-IN');
        document.getElementById('kpiAvgScore').textContent = (d.avg_score || 0).toLocaleString('en-IN');
        document.getElementById('badgeHighScore').textContent = `HIGH: ${(d.high_score || 0).toLocaleString('en-IN')}`;

        document.getElementById('kpiPlatformWeb').textContent = (d.platforms?.web || 0).toLocaleString('en-IN');
        document.getElementById('kpiPlatformApp').textContent = (d.platforms?.android_app || 0).toLocaleString('en-IN');
        document.getElementById('kpiPlatformPwa').textContent = (d.platforms?.pwa || 0).toLocaleString('en-IN');

        const liveUsers = d.active_live_users || 0;
        document.getElementById('liveUsersCount').textContent = `${liveUsers} LIVE PLAYER${liveUsers === 1 ? '' : 'S'}`;
      } catch (e) {
        console.error('Failed to load summary', e);
      }
    }

    function makeEmptyRow(colspan, message) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = colspan;
      td.style.textAlign = 'center';
      td.style.color = 'var(--text-muted)';
      td.textContent = message;
      tr.appendChild(td);
      return tr;
    }

    function makeCell(text, styleText = '') {
      const td = document.createElement('td');
      if (styleText) td.style.cssText = styleText;
      td.textContent = text;
      return td;
    }

    function makeBadgeCell(text, badgeClass, styleText = '') {
      const td = document.createElement('td');
      if (styleText) td.style.cssText = styleText;
      const span = document.createElement('span');
      span.className = `badge ${badgeClass}`;
      span.textContent = text;
      td.appendChild(span);
      return td;
    }

    function makeCodeCell(text, color = '') {
      const td = document.createElement('td');
      const code = document.createElement('code');
      if (color) code.style.color = color;
      code.textContent = text;
      td.appendChild(code);
      return td;
    }

    async function loadTableData() {
      const search = searchInput.value.trim();
      const platform = platformFilter.value;
      const type = typeFilter.value;

      if (activeTab === 'visitors') {
        const res = await apiRequest('visitors', {
          action: 'visitors',
          limit: pageLimit,
          offset: currentOffset,
          search,
          platform,
          type
        });

        const tbody = document.getElementById('visitorsTbody');
        if (!res.data || res.data.length === 0) {
          tbody.replaceChildren(makeEmptyRow(12, 'No matching visitor records found.'));
        } else {
          const rows = res.data.map(v => {
            const tr = document.createElement('tr');
            tr.appendChild(makeCodeCell(String(v.visitor_id || ''), 'var(--cyan)'));
            const vType = (v.visitor_type || 'new').toUpperCase();
            tr.appendChild(makeBadgeCell(vType, v.visitor_type === 'new' ? 'badge-cyan' : 'badge-gold'));
            const platLabel = v.platform === 'android_app' ? '📱 ANDROID' : v.platform === 'pwa' ? '⚡ PWA' : '🌐 WEB';
            const platClass = v.platform === 'android_app' ? 'badge-gold' : v.platform === 'pwa' ? 'badge-magenta' : 'badge-green';
            tr.appendChild(makeBadgeCell(platLabel, platClass));
            tr.appendChild(makeCell(String(Number(v.total_visits) || 0), 'font-weight:700;'));
            tr.appendChild(makeCell(formatDuration(v.total_time_spent), 'color:var(--gold);font-family:monospace;'));
            tr.appendChild(makeCell(String(Number(v.games_played) || 0)));
            tr.appendChild(makeCell((Number(v.highest_score) || 0).toLocaleString('en-IN'), 'color:var(--cyan);font-weight:700;'));
            tr.appendChild(makeCell(`⬡ ${(Number(v.scrap_balance) || 0).toLocaleString('en-IN')}`, 'color:var(--gold);font-weight:700;font-family:monospace;'));
            tr.appendChild(makeCell(`W${Number(v.highest_wave) || 1}`));
            const devTd = makeCell(String(v.device_info || 'Browser'), 'max-width:240px;overflow:hidden;text-overflow:ellipsis;');
            devTd.title = String(v.device_info || 'Browser');
            tr.appendChild(devTd);
            tr.appendChild(makeCell(String(v.first_visit_at || ''), 'font-size:11px;color:var(--text-muted);'));
            tr.appendChild(makeCell(String(v.last_visit_at || ''), 'font-size:11px;color:var(--emerald);font-weight:600;'));
            return tr;
          });
          tbody.replaceChildren(...rows);
        }
        updatePagination(res.total || 0);

      } else if (activeTab === 'scores') {
        const res = await apiRequest('scores', {
          action: 'scores',
          limit: pageLimit,
          offset: currentOffset,
          search,
          platform
        });

        const tbody = document.getElementById('scoresTbody');
        if (!res.data || res.data.length === 0) {
          tbody.replaceChildren(makeEmptyRow(13, 'No game score runs recorded yet.'));
        } else {
          const rows = res.data.map(s => {
            const tr = document.createElement('tr');
            tr.appendChild(makeCell(String(s.created_at || ''), 'font-size:11px;color:var(--text-muted);'));
            tr.appendChild(makeCodeCell(String(s.visitor_id || ''), 'var(--cyan)'));
            tr.appendChild(makeBadgeCell((s.platform || 'web').toUpperCase(), 'badge-green'));
            tr.appendChild(makeCell((Number(s.score) || 0).toLocaleString('en-IN'), 'color:var(--gold);font-size:15px;font-weight:700;font-family:monospace;'));
            tr.appendChild(makeCell(`+${(Number(s.points_earned) || 0).toLocaleString('en-IN')}`, 'color:var(--emerald);font-weight:700;font-family:monospace;'));
            tr.appendChild(makeBadgeCell(`WAVE ${Number(s.highest_wave) || 1}`, 'badge-cyan'));
            tr.appendChild(makeCell(`${Number(s.max_combo) || 1}x`, 'color:var(--magenta);font-weight:700;'));
            tr.appendChild(makeCell(String(Number(s.enemies_killed) || 0)));
            tr.appendChild(makeCell(String(Number(s.boss_kills) || 0)));
            tr.appendChild(makeBadgeCell((s.ship_skin || 'cyan').toUpperCase(), 'badge-gold'));
            tr.appendChild(makeCell(String(s.perks_used || 'None'), 'font-size:11px;max-width:180px;overflow:hidden;text-overflow:ellipsis;'));
            tr.appendChild(makeCell(formatDuration(s.play_duration_seconds)));
            tr.appendChild(makeCell(String(s.game_over_reason || 'hull_breach'), 'font-size:11px;color:var(--red);'));
            return tr;
          });
          tbody.replaceChildren(...rows);
        }
        updatePagination(res.total || 0);

      } else if (activeTab === 'sessions') {
        const res = await apiRequest('sessions', {
          action: 'sessions',
          limit: pageLimit,
          offset: currentOffset
        });

        const tbody = document.getElementById('sessionsTbody');
        if (!res.data || res.data.length === 0) {
          tbody.replaceChildren(makeEmptyRow(8, 'No active sessions found.'));
        } else {
          const rows = res.data.map(sess => {
            const tr = document.createElement('tr');
            tr.appendChild(makeCodeCell(String(sess.session_id || '')));
            tr.appendChild(makeCodeCell(String(sess.visitor_id || ''), 'var(--cyan)'));
            tr.appendChild(makeBadgeCell((sess.platform || 'web').toUpperCase(), 'badge-green'));
            tr.appendChild(makeCell(formatDuration(sess.duration_seconds), 'color:var(--gold);font-weight:700;'));
            tr.appendChild(makeCell(String(Number(sess.games_completed) || 0)));
            tr.appendChild(makeCell(String(sess.start_time || ''), 'font-size:11px;color:var(--text-muted);'));
            tr.appendChild(makeCell(String(sess.last_heartbeat || ''), 'font-size:11px;color:var(--emerald);'));
            tr.appendChild(makeCell(String(sess.ip_address || '::1'), 'font-size:11px;'));
            return tr;
          });
          tbody.replaceChildren(...rows);
        }
        updatePagination(res.total || 0);

      } else if (activeTab === 'funnel') {
        const res = await apiRequest('wave_funnel', { action: 'wave_funnel' });
        const tbody = document.getElementById('funnelTbody');
        if (!res.data || res.data.length === 0) {
          tbody.replaceChildren(makeEmptyRow(7, 'No wave funnel runs recorded yet.'));
          updatePagination(0);
        } else {
          const totalRuns = res.data.reduce((acc, r) => acc + (Number(r.runs) || 0), 0) || 1;
          const rows = res.data.map(w => {
            const runs = Number(w.runs) || 0;
            const sharePct = Math.round((runs / totalRuns) * 1000) / 10;
            const tr = document.createElement('tr');
            tr.appendChild(makeBadgeCell(`WAVE ${Number(w.wave) || 1}`, 'badge-cyan'));
            tr.appendChild(makeCell(runs.toLocaleString('en-IN'), 'font-weight:700;color:#fff;'));
            tr.appendChild(makeCell(`${sharePct}%`, 'color:var(--gold);font-family:monospace;'));
            tr.appendChild(makeCell((Number(w.avg_score) || 0).toLocaleString('en-IN'), 'color:var(--emerald);font-family:monospace;'));
            tr.appendChild(makeCell(formatDuration(w.avg_duration)));
            tr.appendChild(makeCell(String(Number(w.avg_boss_kills || 0).toFixed(2))));
            tr.appendChild(makeCell(String(Number(w.boss_deaths) || 0), 'color:var(--red);font-weight:700;'));
            return tr;
          });
          tbody.replaceChildren(...rows);
          updatePagination(res.data.length);
        }
      }
    }

    function updatePagination(total) {
      const from = total === 0 ? 0 : currentOffset + 1;
      const to = Math.min(total, currentOffset + pageLimit);
      pageInfo.textContent = `Showing ${from} - ${to} of ${total} records`;
      btnPrevPage.disabled = currentOffset === 0;
      btnNextPage.disabled = to >= total;
    }

    function switchTab(tab) {
      activeTab = tab;
      currentOffset = 0;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
      document.getElementById('tableVisitors').style.display = tab === 'visitors' ? '' : 'none';
      document.getElementById('tableScores').style.display = tab === 'scores' ? '' : 'none';
      document.getElementById('tableSessions').style.display = tab === 'sessions' ? '' : 'none';
      document.getElementById('tableFunnel').style.display = tab === 'funnel' ? '' : 'none';
      loadTableData();
    }

    function loadAllData() {
      loadSummary();
      loadTableData();
    }

    // Event Listeners
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    searchInput.addEventListener('input', () => { currentOffset = 0; loadTableData(); });
    platformFilter.addEventListener('change', () => { currentOffset = 0; loadTableData(); });
    typeFilter.addEventListener('change', () => { currentOffset = 0; loadTableData(); });

    btnPrevPage.addEventListener('click', () => {
      if (currentOffset > 0) {
        currentOffset = Math.max(0, currentOffset - pageLimit);
        loadTableData();
      }
    });

    btnNextPage.addEventListener('click', () => {
      currentOffset += pageLimit;
      loadTableData();
    });

    btnRefresh.addEventListener('click', loadAllData);

    btnExportCsv.addEventListener('click', () => {
      const target = activeTab === 'scores' ? 'scores' : 'visitors';
      const csrf = document.querySelector('input[name="csrf_token"]')?.value || '';
      window.location.href = `../api/admin_api.php?action=export_csv&target=${encodeURIComponent(target)}&csrf_token=${encodeURIComponent(csrf)}`;
    });

    // Auto-refresh every 15 seconds
    autoRefreshTimer = setInterval(loadAllData, 15000);

    // Initial load
    loadAllData();
  </script>
</body>
</html>
