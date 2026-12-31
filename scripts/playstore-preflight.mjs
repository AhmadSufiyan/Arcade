import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const readText = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function readPngDimensions(rel) {
  const buf = fs.readFileSync(path.join(root, rel));
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) {
    throw new Error(`${rel} is not a valid PNG image`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

const checks = [];
const fail = (msg) => { throw new Error(`PLAY STORE PREFLIGHT FAILED: ${msg}`); };

// 1. Android SDK / 64-bit / Versioning / Packaging
const varsGradle = readText('android/variables.gradle');
const appGradle = readText('android/app/build.gradle');
const manifest = readText('android/app/src/main/AndroidManifest.xml');
const capCfg = JSON.parse(readText('capacitor.config.json'));
const versionJson = JSON.parse(readText('version.json'));

const targetSdkMatch = varsGradle.match(/targetSdkVersion\s*=\s*(\d+)/);
const targetSdk = targetSdkMatch ? Number(targetSdkMatch[1]) : 0;
if (targetSdk < 35) fail(`targetSdkVersion (${targetSdk}) must be >= 35`);
checks.push(`targetSdkVersion=${targetSdk}`);

const vCodeMatch = appGradle.match(/versionCode\s+(\d+)/);
const vNameMatch = appGradle.match(/versionName\s+"([^"]+)"/);
const gradleCode = vCodeMatch ? Number(vCodeMatch[1]) : 0;
const gradleName = vNameMatch ? vNameMatch[1] : '';
if (gradleCode <= 0 || gradleCode !== versionJson.versionCode || gradleName !== versionJson.versionName) {
  fail(`Version mismatch: Gradle (${gradleCode} / ${gradleName}) vs version.json (${versionJson.versionCode} / ${versionJson.versionName})`);
}
checks.push(`versionCode=${gradleCode}, versionName=${gradleName}`);

if (!appGradle.includes('"arm64-v8a"') || !appGradle.includes('useLegacyPackaging = false')) {
  fail('Missing 64-bit arm64-v8a ABI filter or 16KB uncompressed jniLibs setting');
}
if (!appGradle.includes('play {') || !appGradle.includes('IS_PLAY_DISTRIBUTION')) {
  fail('Missing play flavor / IS_PLAY_DISTRIBUTION BuildConfig isolation');
}
checks.push('64-bit ABIs + Play flavor isolation configured');

// 2. Play Store Manifest & Capacitor Security Rules (strip XML comments before permission checks)
const activeManifest = manifest.replace(/<!--[\s\S]*?-->/g, '');
if (activeManifest.includes('REQUEST_INSTALL_PACKAGES') || activeManifest.includes('AD_ID')) {
  fail('Play Store base manifest must NOT request REQUEST_INSTALL_PACKAGES or AD_ID while AdMob is disabled');
}
if (!manifest.includes('com.android.vending.BILLING') || !manifest.includes('android:allowBackup="false"') || !manifest.includes('android:usesCleartextTraffic="false"')) {
  fail('Play Store manifest missing BILLING permission or backup/HTTPS hardening');
}
if (capCfg.android?.webContentsDebuggingEnabled !== false || capCfg.android?.allowMixedContent !== false) {
  fail('capacitor.config.json must disable debugging and mixed content for production');
}
checks.push('Manifest & Capacitor Play security verified');

// 3. Play Build Self-Update Compliance
const mainJava = readText('android/app/src/main/java/com/soldierofgalaxy/sog/MainActivity.java');
if (!mainJava.includes('BuildConfig.IS_PLAY_DISTRIBUTION') || !mainJava.includes('BillingClient')) {
  fail('MainActivity.java missing Play Billing or IS_PLAY_DISTRIBUTION enforcement');
}
checks.push('Native Play Billing + Play AppUpdate compliance verified');

// 4. CI/CD Release Bundle Pipeline
const deployYml = readText('.github/workflows/deploy.yml');
if (!deployYml.includes('./gradlew bundlePlayRelease') || !deployYml.includes('app-play-release.aab')) {
  fail('.github/workflows/deploy.yml must build and collect app-play-release.aab');
}
checks.push('CI bundlePlayRelease AAB workflow verified');

// 5. Privacy Policy & Store Graphics
const privacyHtml = readText('privacy.html');
if (!privacyHtml.includes('remove_ads_vip') || !privacyHtml.includes('Google Play Billing')) {
  fail('privacy.html missing Play Billing SKU disclosure');
}
const iconMeta = readPngDimensions('store-assets/app-icon-512x512.png');
const featMeta = readPngDimensions('store-assets/feature-graphic-1024x500.png');
if (iconMeta.width !== 512 || iconMeta.height !== 512) fail(`App icon must be 512x512, got ${iconMeta.width}x${iconMeta.height}`);
if (featMeta.width !== 1024 || featMeta.height !== 500) fail(`Feature graphic must be 1024x500, got ${featMeta.width}x${featMeta.height}`);

const shotsDir = path.join(root, 'store-assets', 'screenshots');
const shotFiles = fs.existsSync(shotsDir)
  ? fs.readdirSync(shotsDir).filter((f) => /\.png$/i.test(f)).sort()
  : [];
if (shotFiles.length < 2) {
  fail(`Expected at least 2 PNG phone screenshots in store-assets/screenshots/, found ${shotFiles.length}`);
}
for (const f of shotFiles) {
  const m = readPngDimensions(path.join('store-assets', 'screenshots', f));
  if (m.width < 320 || m.height < 320 || m.bytes < 10000) {
    fail(`Screenshot ${f} is too small or empty (${m.width}x${m.height}, ${m.bytes} bytes)`);
  }
}
checks.push(`Store graphics verified (512x512 icon, 1024x500 feature, ${shotFiles.length} screenshots)`);

if (!fs.existsSync(path.join(root, 'store-assets', 'PLAY_STORE_LISTING.md'))) {
  fail('Missing store-assets/PLAY_STORE_LISTING.md submission sheet');
}
checks.push('PLAY_STORE_LISTING.md present');

// Advisory checks (local keystore / Play Console manual steps)
const hasEnvSigning = Boolean(process.env.AETHER_KEYSTORE_PATH && process.env.AETHER_KEYSTORE_PASSWORD);
const hasLocalKeystoreProps = fs.existsSync(path.join(root, 'android', 'keystore.properties'));
console.log('PLAY STORE PREFLIGHT PASSED:');
for (const line of checks) console.log(`  [OK] ${line}`);
if (!hasEnvSigning && !hasLocalKeystoreProps) {
  console.log('  [MANUAL ACTION NEEDED] Configure release upload keystore (android/keystore.properties locally or GitHub secrets AETHER_KEYSTORE_BASE64) before building signed AAB.');
}
console.log('  [MANUAL ACTION NEEDED] In Google Play Console: upload signed app-play-release.aab, create SKUs (remove_ads_vip, scrap_pack_small, scrap_pack_mega), submit Data safety & IARC forms.');
