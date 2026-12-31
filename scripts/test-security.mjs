import fs from 'node:fs';
import path from 'node:path';
import { createVmLoader } from './_vm-loader.mjs';

const loadMod = createVmLoader();

const root = process.cwd();

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`Security audit failed: ${msg}`);
  }
}

function readText(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function walkJsFiles(dirRel) {
  const results = [];
  const full = path.join(root, dirRel);
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const nextRel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkJsFiles(nextRel));
    } else if (entry.name.endsWith('.js')) {
      results.push(nextRel);
    }
  }
  return results;
}

async function run() {
  // 1. Frontend JS safety scan: disallow eval, new Function, document.write, innerHTML
  const jsFiles = walkJsFiles('src');
  assert(jsFiles.length >= 20, 'Expected at least 20 source JS files');
  for (const rel of jsFiles) {
    const code = readText(rel);
    assert(!/\beval\s*\(/.test(code), `Disallowed eval() in ${rel}`);
    assert(!/\bnew\s+Function\s*\(/.test(code), `Disallowed new Function() in ${rel}`);
    assert(!/\bdocument\.write\s*\(/.test(code), `Disallowed document.write() in ${rel}`);
    assert(!/\.innerHTML\s*=/.test(code), `Disallowed .innerHTML assignment in ${rel}`);
  }

  // 2. Admin UI XSS safety: disallow dynamic innerHTML usage
  const adminIndex = readText('admin/index.php');
  assert(!/\.innerHTML\s*=/.test(adminIndex), 'Expected admin/index.php to use safe DOM nodes instead of innerHTML');
  assert(adminIndex.includes('ad_touch_admin_session'), 'Expected admin/index.php to enforce idle session timeout');
  assert(adminIndex.includes('noindex, nofollow'), 'Expected admin/index.php to set robots noindex');

  const adminLogin = readText('admin/login.php');
  assert(adminLogin.includes('noindex, nofollow'), 'Expected admin/login.php to set robots noindex');
  assert(adminLogin.includes('ad_verify_csrf_token'), 'Expected admin/login.php to verify CSRF token');

  // 3. PHP backend security controls
  const secPhp = readText('api/security.php');
  assert(secPhp.includes('ad_ip_rate_limit_check'), 'Expected IP-backed persistent rate limiting in api/security.php');
  assert(secPhp.includes('ad_touch_admin_session'), 'Expected admin idle timeout in api/security.php');
  assert(secPhp.includes('Strict-Transport-Security'), 'Expected HSTS header in api/security.php');
  assert(secPhp.includes('Cross-Origin-Opener-Policy'), 'Expected COOP header in api/security.php');
  assert(secPhp.includes('HTTP_X_FORWARDED_FOR') && secPhp.includes('ad_escape_like'), 'Expected proxy spoof guard & LIKE wildcard escaping in api/security.php');

  const trackPhp = readText('api/track.php');
  assert(trackPhp.includes("ad_ip_rate_limit_check('telemetry'"), 'Expected telemetry rate limit in api/track.php');
  assert(!trackPhp.includes('/^https:\\/\\/[a-z0-9-]+\\.onrender\\.com$/i'), 'Expected strict app-specific Render CORS origin regex in api/track.php');
  assert(trackPhp.includes('ad_hangar_catalog') && trackPhp.includes('ad_sanitize_unlocks'), 'Expected server-side Hangar catalog validation in api/track.php');
  assert(trackPhp.includes('$spentCost') && trackPhp.includes('sanity check'), 'Expected Hangar balance deduction & score sanity checks in api/track.php');

  const adminApiPhp = readText('api/admin_api.php');
  assert(adminApiPhp.includes('ad_touch_admin_session'), 'Expected idle timeout check in api/admin_api.php');
  assert(adminApiPhp.includes('PDO::PARAM_INT'), 'Expected bound integer pagination parameters in api/admin_api.php');
  assert(adminApiPhp.includes('$headerRetryAfter'), 'Expected header passcode rate-limiting in api/admin_api.php');
  assert(adminApiPhp.includes('ad_verify_csrf_token($csvCsrf)') && adminApiPhp.includes('ad_escape_like'), 'Expected CSRF verification on export_csv & LIKE escaping in api/admin_api.php');

  const dbPhp = readText('api/db.php');
  assert(dbPhp.includes('ATTR_EMULATE_PREPARES'), 'Expected native prepared statements enabled in api/db.php');
  assert(dbPhp.includes('preg_match(\'/^[a-zA-Z0-9_]{1,64}$/\''), 'Expected strict DB_NAME identifier validation in api/db.php');
  assert(dbPhp.includes('scrap_balance') && dbPhp.includes('ensureUpgradeColumns'), 'Expected persistent upgrade points columns and migration in api/db.php');

  // 4. Web hosting headers & static bundle isolation
  const htaccess = readText('.htaccess');
  assert(htaccess.includes('Cross-Origin-Opener-Policy'), 'Expected COOP header in .htaccess');
  assert(htaccess.includes('connect-src \'self\' https://raw.githubusercontent.com https://soldier-of-galaxy.onrender.com'), 'Expected restricted outbound CSP origins');
  assert(htaccess.includes('Strict-Transport-Security'), 'Expected HSTS header in .htaccess');

  const apiHtaccess = readText('api/.htaccess');
  assert(apiHtaccess.includes('db\\.php|security\\.php'), 'Expected api/.htaccess to deny direct requests to db.php and security.php');

  const renderYaml = readText('render.yaml');
  assert(renderYaml.includes('Strict-Transport-Security'), 'Expected HSTS header in render.yaml');
  assert(renderYaml.includes('Cross-Origin-Opener-Policy'), 'Expected COOP header in render.yaml');

  const syncScript = readText('scripts/sync-www.mjs');
  assert(syncScript.includes('assertSafeBundle'), 'Expected bundle leak check in scripts/sync-www.mjs');

  // 5. Android manifest, WebView, Capacitor & ProGuard hardening
  const manifest = readText('android/app/src/main/AndroidManifest.xml');
  assert(manifest.includes('android:allowBackup="false"'), 'Expected android:allowBackup="false" in AndroidManifest.xml');
  assert(manifest.includes('android:usesCleartextTraffic="false"'), 'Expected android:usesCleartextTraffic="false" in AndroidManifest.xml');
  assert(!manifest.includes('REQUEST_INSTALL_PACKAGES'), 'Expected Play Store base AndroidManifest.xml not to declare REQUEST_INSTALL_PACKAGES');
  assert(manifest.includes('com.android.vending.BILLING'), 'Expected Play Billing permission in AndroidManifest.xml');

  const capConfig = JSON.parse(readText('capacitor.config.json'));
  assert(capConfig.android?.allowMixedContent === false, 'Expected allowMixedContent: false in capacitor.config.json');
  assert(capConfig.android?.webContentsDebuggingEnabled === false, 'Expected webContentsDebuggingEnabled: false in capacitor.config.json');
  assert(capConfig.server?.androidScheme === 'https', 'Expected androidScheme: https in capacitor.config.json');

  const mainActivity = readText('android/app/src/main/java/com/soldierofgalaxy/sog/MainActivity.java');
  assert(mainActivity.includes('setAllowFileAccess(false)'), 'Expected WebView file access disabled in MainActivity.java');
  assert(mainActivity.includes('setAllowUniversalAccessFromFileURLs(false)'), 'Expected universal file URL access disabled in MainActivity.java');
  assert(mainActivity.includes('MIXED_CONTENT_NEVER_ALLOW'), 'Expected MIXED_CONTENT_NEVER_ALLOW in MainActivity.java');

  const proguard = readText('android/app/proguard-rules.pro');
  assert(proguard.includes('@android.webkit.JavascriptInterface'), 'Expected JavascriptInterface keep rule in proguard-rules.pro');

  // 5a. Native app-update trust boundary: browser builds never offer native updates,
  // remote manifest fields are validated, and APK fallbacks are repository-scoped.
  const gameEntry = readText('src/main.js');
  assert(gameEntry.includes("if (!isNativeAppPlatform()) return { status: 'web' };"), 'Expected app update checks to be Android/native-only');
  assert(gameEntry.includes("candidate.hostname === 'github.com'") && gameEntry.includes("candidate.pathname.startsWith('/AhmadSufiyan/Arcade/releases/download/')"), 'Expected strict trusted GitHub release URL validation');
  assert(gameEntry.includes('Number.isSafeInteger(remoteCode)') && gameEntry.includes('Number.isSafeInteger(minSupportedCode)'), 'Expected update manifest version fields to be validated');
  assert(gameEntry.includes('Boolean(manifestUpdateInfo?.mandatory)'), 'Expected mandatory-update state to reach native updater');
  assert(mainActivity.includes('trustedReleaseUrl') && mainActivity.includes('github.com'), 'Expected native bridge to independently restrict APK fallback URLs');
  assert(mainActivity.includes('isTrustedOtaEntryUrl') && mainActivity.includes('Blocked Zip-Slip'), 'Expected native OTA updater to enforce host allowlist & Zip-Slip protection');
  assert(mainActivity.includes('requestCode != REQ_APP_UPDATE') && mainActivity.includes('emitUpdateEvent("canceled", "user")'), 'Expected Play update flow result and cancellation handling');
  assert(/int type = mandatory\s*\? AppUpdateType\.IMMEDIATE/.test(mainActivity), 'Expected mandatory Play updates to use immediate flow');

  const versionManifest = JSON.parse(readText('version.json'));
  const gradle = readText('android/app/build.gradle');
  assert(versionManifest.versionCode === 13 && versionManifest.versionName === '1.2.38', 'Expected release manifest version 13 / 1.2.38');
  assert(gradle.includes('versionCode 13') && gradle.includes('versionName "1.2.38"'), 'Expected Android Gradle version to match release manifest');
  assert(gradle.includes('IS_PLAY_DISTRIBUTION') && mainActivity.includes('BuildConfig.IS_PLAY_DISTRIBUTION'), 'Expected Play Store distribution flavor isolation from sideload self-update/OTA paths');

  // 6. Storage.importSaveData hardening runtime checks
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] || null,
  };
  const { Storage } = (await loadMod('src/engine/Storage.js')).namespace;

  // Reject oversized save string
  const huge = 'A'.repeat(300000);
  assert(Storage.importSaveData(huge).ok === false, 'Expected oversized save payload to be rejected');

  // Ignore prototype pollution & disallowed keys
  const maliciousPayload = JSON.stringify({
    app: 'aether-drift',
    version: 2,
    data: {
      __proto__: '{"polluted":true}',
      constructor: 'evil',
      arbitrary_key: 'should_ignore',
      aether_drift_scrap_v1: '150',
    },
  });
  const impRes = Storage.importSaveData(maliciousPayload);
  assert(impRes.ok === true && impRes.count === 1, `Expected only valid aether_drift_* key imported, got count=${impRes.count}`);
  assert(!map.has('arbitrary_key') && !map.has('constructor'), 'Expected non-allowlisted keys to be ignored');

  // Reject corrupted JSON inside structured save value
  const corruptPayload = JSON.stringify({
    app: 'aether-drift',
    data: { aether_drift_campaign_v1: '{broken-json' },
  });
  assert(Storage.importSaveData(corruptPayload).ok === false, 'Expected corrupted JSON save value to fail safely');

  const indexHtml = readText('index.html');
  assert(indexHtml.includes('id="splashScreen"') && !/\<style\b/i.test(indexHtml), 'Expected CSP-safe external stylesheet splashScreen in index.html');

  console.log('TEST PASSED: security hardening & code safety');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
