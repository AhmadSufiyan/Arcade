package com.soldierofgalaxy.sog;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.BridgeActivity;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

public class MainActivity extends BridgeActivity {
    private static final Set<String> ALLOWED_SKUS = Collections.unmodifiableSet(
        new HashSet<>(Arrays.asList("remove_ads_vip", "scrap_pack_small", "scrap_pack_mega"))
    );
    private static final Set<String> CONSUMABLE_SKUS = Collections.unmodifiableSet(
        new HashSet<>(Arrays.asList("scrap_pack_small", "scrap_pack_mega"))
    );

    private long lastBackDispatchMs = 0L;
    private long lastBgEventMs = 0L;
    private long lastFgEventMs = 0L;
    private boolean restoredFromBackground = false;
    private BillingClient billingClient = null;
    private volatile boolean billingReady = false;
    private static final int REQ_APP_UPDATE = 7102;
    private static final int REQ_UNKNOWN_APP_SOURCES = 7103;
    private static final int REQ_INSTALL_APK = 7104;
    private AppUpdateManager appUpdateManager = null;
    private AppUpdateInfo pendingAppUpdateInfo = null;
    private final ExecutorService updateDownloadExecutor = Executors.newSingleThreadExecutor();
    private volatile boolean apkDownloadInFlight = false;
    private volatile File pendingDownloadedApk = null;
    private final InstallStateUpdatedListener appUpdateListener = state -> {
        if (state == null) return;
        int status = state.installStatus();
        if (status == InstallStatus.DOWNLOADING) {
            long loaded = Math.max(0L, state.bytesDownloaded());
            long totalBytes = Math.max(0L, state.totalBytesToDownload());
            double frac = totalBytes > 0L
                ? Math.min(1.0, Math.max(0.0, (double) loaded / (double) totalBytes))
                : 0.0;
            int pct = (int) Math.round(frac * 100.0);
            String metaJson = String.format(
                java.util.Locale.US,
                "{bytesLoaded:%d,bytesTotal:%d,progress:%.4f}",
                loaded,
                totalBytes,
                frac
            );
            emitUpdateEvent("downloading", String.valueOf(pct), metaJson);
        } else if (status == InstallStatus.DOWNLOADED) {
            emitUpdateEvent("downloaded", "ready", "{progress:1}");
        } else if (status == InstallStatus.INSTALLED) {
            emitUpdateEvent("installed", "done", null);
        } else if (status == InstallStatus.CANCELED || status == InstallStatus.FAILED) {
            emitUpdateEvent("failed", String.valueOf(status), "{progress:0}");
        }
    };

    private final PurchasesUpdatedListener purchasesUpdatedListener = (billingResult, purchases) -> {
        if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (Purchase p : purchases) {
                handlePurchaseRecord(p, false);
            }
        } else if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.USER_CANCELED) {
            emitBillingEvent("cancelled", "", "User cancelled purchase");
        } else {
            emitBillingEvent("error", "", "Billing response " + billingResult.getResponseCode());
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        this.restoredFromBackground = (savedInstanceState != null);
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        enableImmersiveFullscreen();

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            boolean isDebugBuild = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            WebView.setWebContentsDebuggingEnabled(isDebugBuild);

            WebSettings settings = webView.getSettings();
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setAllowFileAccessFromFileURLs(false);
            settings.setAllowUniversalAccessFromFileURLs(false);
            settings.setGeolocationEnabled(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

            webView.addJavascriptInterface(new NativeBridge(), "__AETHER_NATIVE__");
            webView.addJavascriptInterface(new PlayBillingBridge(), "__AETHER_BILLING__");
        }

        initPlayBilling();
        initPlayAppUpdate();

        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    handleBackAction();
                }
            }
        );
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event != null && event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled()) {
                handleBackAction();
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBackAction();
    }

    private void handleBackAction() {
        long now = SystemClock.uptimeMillis();
        if (now - this.lastBackDispatchMs < 180L) {
            return;
        }
        this.lastBackDispatchMs = now;
        runOnUiThread(() -> {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().evaluateJavascript(
                    "(function(){if(typeof window.__AETHER_HANDLE_BACK__==='function'){return String(Boolean(window.__AETHER_HANDLE_BACK__()));}if(window.Capacitor&&typeof window.Capacitor.triggerEvent==='function'){window.Capacitor.triggerEvent('aetherBackPressed','window');return 'event';}window.dispatchEvent(new Event('aetherBackPressed'));return 'event';})();",
                    result -> {
                        if (result == null || "\"false\"".equals(result) || "null".equals(result)) {
                            showNativeExitDialog();
                        }
                    }
                );
            } else {
                showNativeExitDialog();
            }
        });
    }

    private void showNativeExitDialog() {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        new AlertDialog.Builder(this)
            .setTitle("CONFIRM EXIT")
            .setMessage("Are you sure you want to exit Soldier Of Galaxy? Your progress is saved.")
            .setNegativeButton("CANCEL", (dialog, which) -> dialog.dismiss())
            .setPositiveButton("EXIT", (dialog, which) -> finishAffinity())
            .show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_UNKNOWN_APP_SOURCES) {
            File queued = pendingDownloadedApk;
            if (queued != null && queued.exists()) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getPackageManager().canRequestPackageInstalls()) {
                    installDownloadedApk(queued);
                } else {
                    emitUpdateEvent("downloaded", "ready", "{progress:1}");
                }
            }
            return;
        }
        if (requestCode == REQ_INSTALL_APK) {
            if (resultCode == RESULT_CANCELED) {
                emitUpdateEvent("downloaded", "ready", "{progress:1}");
            }
            return;
        }
        if (requestCode != REQ_APP_UPDATE) return;

        if (resultCode == RESULT_CANCELED) {
            emitUpdateEvent("canceled", "user");
        } else if (resultCode != RESULT_OK) {
            emitUpdateEvent("failed", String.valueOf(resultCode));
        }
        checkForPlayUpdate();
    }

    private void notifyWebBackground() {
        long now = SystemClock.uptimeMillis();
        if (now - this.lastBgEventMs < 250L) return;
        this.lastBgEventMs = now;
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.triggerWindowJSEvent("aetherAppBackground");
        }
    }

    private void notifyWebForeground() {
        long now = SystemClock.uptimeMillis();
        if (now - this.lastFgEventMs < 250L) return;
        this.lastFgEventMs = now;
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.onResume();
            webView.resumeTimers();
            this.bridge.triggerWindowJSEvent("aetherAppForeground");
        }
    }

    @Override
    public void onPause() {
        notifyWebBackground();
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        enableImmersiveFullscreen();
        checkForPlayUpdate();
        notifyWebForeground();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
            notifyWebForeground();
        } else {
            // Pause & suspend audio promptly when incoming call / system sheet steals window focus
            notifyWebBackground();
        }
    }

    private void enableImmersiveFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        View decorView = getWindow().getDecorView();
        decorView.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }

    private class NativeBridge {
        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(() -> finishAffinity());
        }

        @JavascriptInterface
        public boolean isRestoredSession() {
            return restoredFromBackground;
        }

        @JavascriptInterface
        public boolean isPlayStoreBuild() {
            return BuildConfig.IS_PLAY_DISTRIBUTION;
        }

        @JavascriptInterface
        public String getAppVersionInfo() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                long vCode = Build.VERSION.SDK_INT >= 28 ? pInfo.getLongVersionCode() : pInfo.versionCode;
                String vName = pInfo.versionName != null ? pInfo.versionName : "1.0.0";
                String safeName = vName.replaceAll("[^a-zA-Z0-9._-]", "");
                return "{\"versionCode\":" + vCode + ",\"versionName\":\"" + safeName + "\"}";
            } catch (Exception e) {
                return "{\"versionCode\":1,\"versionName\":\"1.0.0\"}";
            }
        }

        @JavascriptInterface
        public void checkForAppUpdate() {
            runOnUiThread(MainActivity.this::checkForPlayUpdate);
        }

        @JavascriptInterface
        public void triggerAppUpdate() {
            runOnUiThread(() -> launchPlayUpdateFlow(null, false));
        }

        @JavascriptInterface
        public void triggerAppUpdate(String fallbackUrl) {
            runOnUiThread(() -> launchPlayUpdateFlow(fallbackUrl, false));
        }

        @JavascriptInterface
        public void triggerAppUpdate(String fallbackUrl, boolean mandatory) {
            runOnUiThread(() -> launchPlayUpdateFlow(fallbackUrl, mandatory));
        }

        @JavascriptInterface
        public void triggerOtaUpdate(String otaUrl, int webVersionCode, String mirrorUrl) {
            runOnUiThread(() -> startInAppOtaUpdate(otaUrl, webVersionCode, mirrorUrl));
        }

        @JavascriptInterface
        public void setOrientationLock(String mode) {
            runOnUiThread(() -> {
                if ("landscape".equalsIgnoreCase(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                } else if ("portrait".equalsIgnoreCase(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                }
            });
        }
    }

    private void initPlayAppUpdate() {
        try {
            appUpdateManager = AppUpdateManagerFactory.create(getApplicationContext());
            appUpdateManager.registerListener(appUpdateListener);
            checkForPlayUpdate();
        } catch (Exception ignored) {
            appUpdateManager = null;
        }
    }

    private void checkForPlayUpdate() {
        if (appUpdateManager == null) return;
        try {
            appUpdateManager.getAppUpdateInfo().addOnSuccessListener(info -> {
                if (info == null) return;
                pendingAppUpdateInfo = info;
                if (info.installStatus() == InstallStatus.DOWNLOADED) {
                    emitUpdateEvent("downloaded", "ready");
                } else if (info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE) {
                    emitUpdateEvent("available", String.valueOf(info.availableVersionCode()));
                } else if (info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS) {
                    try {
                        appUpdateManager.startUpdateFlowForResult(
                            info,
                            MainActivity.this,
                            AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(),
                            REQ_APP_UPDATE
                        );
                    } catch (Exception ignored) {}
                }
            }).addOnFailureListener(ignored -> {});
        } catch (Exception ignored) {}
    }

    private void launchPlayUpdateFlow(String fallbackUrl, boolean mandatory) {
        if (appUpdateManager != null && pendingAppUpdateInfo != null) {
            try {
                if (pendingAppUpdateInfo.installStatus() == InstallStatus.DOWNLOADED) {
                    appUpdateManager.completeUpdate();
                    return;
                }
                if (pendingAppUpdateInfo.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE) {
                    int type = mandatory
                        ? AppUpdateType.IMMEDIATE
                        : (pendingAppUpdateInfo.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)
                            ? AppUpdateType.FLEXIBLE
                            : AppUpdateType.IMMEDIATE);
                    appUpdateManager.startUpdateFlowForResult(
                        pendingAppUpdateInfo,
                        MainActivity.this,
                        AppUpdateOptions.newBuilder(type).build(),
                        REQ_APP_UPDATE
                    );
                    return;
                }
            } catch (Exception ignored) {}
        }
        if (!BuildConfig.IS_PLAY_DISTRIBUTION && fallbackUrl != null) {
            try {
                Uri fallbackUri = Uri.parse(fallbackUrl);
                String host = fallbackUri.getHost();
                String path = fallbackUri.getEncodedPath();
                boolean trustedReleaseUrl =
                    "https".equalsIgnoreCase(fallbackUri.getScheme())
                    && "github.com".equalsIgnoreCase(host)
                    && (fallbackUri.getPort() == -1 || fallbackUri.getPort() == 443)
                    && fallbackUri.getUserInfo() == null
                    && path != null
                    && path.startsWith("/AhmadSufiyan/Arcade/releases/download/")
                    && path.toLowerCase(java.util.Locale.ROOT).endsWith(".apk")
                    && fallbackUri.getQuery() == null
                    && fallbackUri.getFragment() == null;
                if (trustedReleaseUrl) {
                    File readyApk = pendingDownloadedApk;
                    if (readyApk != null && readyApk.exists() && isDownloadedApkValid(readyApk)) {
                        emitUpdateEvent("downloaded", "ready", "{progress:1}");
                        installDownloadedApk(readyApk);
                    } else {
                        startInAppApkDownload(fallbackUri.toString());
                    }
                    return;
                }
            } catch (Exception ignored) {}
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + getPackageName())));
        } catch (Exception e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + getPackageName())));
            } catch (Exception ignored) {}
        }
    }

    private boolean isTrustedApkDownloadHost(String host) {
        if (host == null) return false;
        String lower = host.toLowerCase(java.util.Locale.ROOT);
        return "github.com".equals(lower)
            || "objects.githubusercontent.com".equals(lower)
            || "release-assets.githubusercontent.com".equals(lower)
            || "github-releases.githubusercontent.com".equals(lower);
    }

    private boolean isDownloadedApkValid(File apkFile) {
        if (apkFile == null || !apkFile.isFile() || apkFile.length() < 100_000L) {
            return false;
        }
        try {
            PackageInfo archiveInfo = getPackageManager().getPackageArchiveInfo(apkFile.getAbsolutePath(), 0);
            if (archiveInfo == null || !getPackageName().equals(archiveInfo.packageName)) {
                return false;
            }
            PackageInfo installedInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
            long archiveCode = Build.VERSION.SDK_INT >= 28 ? archiveInfo.getLongVersionCode() : archiveInfo.versionCode;
            long installedCode = Build.VERSION.SDK_INT >= 28 ? installedInfo.getLongVersionCode() : installedInfo.versionCode;
            return archiveCode >= installedCode;
        } catch (Exception e) {
            return false;
        }
    }

    private void startInAppApkDownload(final String initialUrl) {
        if (apkDownloadInFlight) return;
        apkDownloadInFlight = true;
        emitUpdateEvent("downloading", "0", "{bytesLoaded:0,bytesTotal:0,progress:0}");
        updateDownloadExecutor.execute(() -> {
            HttpURLConnection conn = null;
            File updatesDir = new File(getCacheDir(), "updates");
            File partFile = new File(updatesDir, "soldier-of-galaxy-update.apk.part");
            File finalFile = new File(updatesDir, "soldier-of-galaxy-update.apk");
            try {
                if (!updatesDir.exists()) {
                    updatesDir.mkdirs();
                }
                if (partFile.exists()) {
                    partFile.delete();
                }

                String currentUrl = initialUrl;
                boolean connectedOk = false;
                for (int hop = 0; hop < 6; hop++) {
                    URL url = new URL(currentUrl);
                    if (!"https".equalsIgnoreCase(url.getProtocol())
                        || url.getUserInfo() != null
                        || !isTrustedApkDownloadHost(url.getHost())) {
                        throw new SecurityException("Untrusted update host");
                    }
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream");
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_PERM
                        || code == HttpURLConnection.HTTP_MOVED_TEMP
                        || code == HttpURLConnection.HTTP_SEE_OTHER
                        || code == 307
                        || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (loc == null || loc.isEmpty()) {
                            throw new IllegalStateException("Empty redirect location");
                        }
                        URL resolved = new URL(url, loc);
                        currentUrl = resolved.toString();
                        continue;
                    }
                    if (code != HttpURLConnection.HTTP_OK) {
                        throw new IllegalStateException("HTTP " + code);
                    }
                    connectedOk = true;
                    break;
                }
                if (conn == null || !connectedOk) {
                    throw new IllegalStateException("Too many redirects");
                }

                long rawLen = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                    ? conn.getContentLengthLong()
                    : (long) conn.getContentLength();
                long totalBytes = Math.max(0L, rawLen);
                long loaded = 0L;
                long lastEmitMs = 0L;
                byte[] buf = new byte[16384];
                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(partFile)) {
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                        loaded += read;
                        long nowMs = SystemClock.uptimeMillis();
                        if (nowMs - lastEmitMs >= 120L) {
                            lastEmitMs = nowMs;
                            double frac = totalBytes > 0L
                                ? Math.min(0.99, Math.max(0.0, (double) loaded / (double) totalBytes))
                                : 0.0;
                            int pct = (int) Math.round(frac * 100.0);
                            String metaJson = String.format(
                                java.util.Locale.US,
                                "{bytesLoaded:%d,bytesTotal:%d,progress:%.4f}",
                                loaded,
                                totalBytes,
                                frac
                            );
                            emitUpdateEvent("downloading", String.valueOf(pct), metaJson);
                        }
                    }
                    out.flush();
                }

                if (!isDownloadedApkValid(partFile)) {
                    throw new IllegalStateException("Invalid APK package");
                }
                if (finalFile.exists()) {
                    finalFile.delete();
                }
                if (!partFile.renameTo(finalFile)) {
                    throw new IllegalStateException("Could not stage APK");
                }
                pendingDownloadedApk = finalFile;
                apkDownloadInFlight = false;
                emitUpdateEvent("downloaded", "ready", "{progress:1}");
                runOnUiThread(() -> installDownloadedApk(finalFile));
            } catch (Exception e) {
                apkDownloadInFlight = false;
                if (partFile.exists()) {
                    partFile.delete();
                }
                emitUpdateEvent("failed", "download", "{progress:0}");
            } finally {
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Exception ignored) {}
                }
            }
        });
    }

    private void installDownloadedApk(File apkFile) {
        if (apkFile == null || !apkFile.exists()) {
            emitUpdateEvent("failed", "missing_apk", "{progress:0}");
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                new AlertDialog.Builder(this)
                    .setTitle("ALLOW APP UPDATE")
                    .setMessage("Enable 'Allow from this source' on the next screen, then press Back to finish updating Soldier Of Galaxy.")
                    .setNegativeButton("LATER", (d, w) -> emitUpdateEvent("downloaded", "ready", "{progress:1}"))
                    .setPositiveButton("CONTINUE", (d, w) -> {
                        Intent permIntent = new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName())
                        );
                        startActivityForResult(permIntent, REQ_UNKNOWN_APP_SOURCES);
                    })
                    .show();
                return;
            }
            Uri apkUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", apkFile);
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
            installIntent.putExtra(Intent.EXTRA_RETURN_RESULT, true);
            startActivityForResult(installIntent, REQ_INSTALL_APK);
        } catch (Exception e) {
            emitUpdateEvent("failed", "install_launch", "{progress:1}");
        }
    }

    private boolean isTrustedOtaHost(String host) {
        if (host == null) return false;
        String lower = host.toLowerCase(java.util.Locale.ROOT);
        return "soldier-of-galaxy.onrender.com".equals(lower) || isTrustedApkDownloadHost(lower);
    }

    private boolean isTrustedOtaEntryUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return false;
        try {
            Uri u = Uri.parse(rawUrl);
            String host = u.getHost();
            String path = u.getEncodedPath();
            boolean validPort = (u.getPort() == -1 || u.getPort() == 443);
            if (!"https".equalsIgnoreCase(u.getScheme()) || !validPort || u.getUserInfo() != null || path == null || u.getQuery() != null || u.getFragment() != null) {
                return false;
            }
            if ("soldier-of-galaxy.onrender.com".equalsIgnoreCase(host)) {
                return "/ota-bundle.zip".equals(path);
            }
            if ("github.com".equalsIgnoreCase(host)) {
                return path.startsWith("/AhmadSufiyan/Arcade/releases/download/") && path.toLowerCase(java.util.Locale.ROOT).endsWith("/ota-bundle.zip");
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    private void deleteDirectoryRecursively(File node) {
        if (node == null || !node.exists()) return;
        File[] children = node.listFiles();
        if (children != null) {
            for (File c : children) {
                deleteDirectoryRecursively(c);
            }
        }
        node.delete();
    }

    private void downloadHttpsToFile(String initialUrl, File outFile, boolean allowRenderHost) throws Exception {
        HttpURLConnection conn = null;
        try {
            String currentUrl = initialUrl;
            boolean connectedOk = false;
            for (int hop = 0; hop < 6; hop++) {
                URL url = new URL(currentUrl);
                boolean hostAllowed = allowRenderHost
                    ? isTrustedOtaHost(url.getHost())
                    : isTrustedApkDownloadHost(url.getHost());
                if (!"https".equalsIgnoreCase(url.getProtocol()) || url.getUserInfo() != null || !hostAllowed) {
                    throw new SecurityException("Untrusted OTA host");
                }
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(allowRenderHost ? 20000 : 15000);
                conn.setReadTimeout(30000);
                int code = conn.getResponseCode();
                if (code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (loc == null || loc.isEmpty()) throw new IllegalStateException("Empty redirect location");
                    currentUrl = new URL(url, loc).toString();
                    continue;
                }
                if (code != HttpURLConnection.HTTP_OK) {
                    throw new IllegalStateException("HTTP " + code);
                }
                connectedOk = true;
                break;
            }
            if (conn == null || !connectedOk) {
                throw new IllegalStateException("Too many redirects");
            }
            long rawLen = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                ? conn.getContentLengthLong()
                : (long) conn.getContentLength();
            long totalBytes = Math.max(0L, rawLen);
            long loaded = 0L;
            long lastEmitMs = 0L;
            byte[] buf = new byte[16384];
            try (InputStream in = new BufferedInputStream(conn.getInputStream());
                 FileOutputStream out = new FileOutputStream(outFile)) {
                int read;
                while ((read = in.read(buf)) != -1) {
                    out.write(buf, 0, read);
                    loaded += read;
                    long nowMs = SystemClock.uptimeMillis();
                    if (nowMs - lastEmitMs >= 110L) {
                        lastEmitMs = nowMs;
                        double frac = totalBytes > 0L
                            ? Math.min(0.95, Math.max(0.0, (double) loaded / (double) totalBytes))
                            : 0.0;
                        int pct = (int) Math.round(frac * 100.0);
                        String metaJson = String.format(
                            java.util.Locale.US,
                            "{bytesLoaded:%d,bytesTotal:%d,progress:%.4f}",
                            loaded,
                            totalBytes,
                            frac
                        );
                        emitUpdateEvent("downloading", String.valueOf(pct), metaJson);
                    }
                }
                out.flush();
            }
        } finally {
            if (conn != null) {
                try {
                    conn.disconnect();
                } catch (Exception ignored) {}
            }
        }
    }

    private void startInAppOtaUpdate(final String primaryUrl, final int webVersionCode, final String mirrorUrl) {
        if (BuildConfig.IS_PLAY_DISTRIBUTION) {
            emitUpdateEvent("failed", "play_store_managed", "{progress:0}");
            return;
        }
        if (apkDownloadInFlight) return;
        if (webVersionCode <= 0 || (!isTrustedOtaEntryUrl(primaryUrl) && !isTrustedOtaEntryUrl(mirrorUrl))) {
            emitUpdateEvent("failed", "invalid_ota", "{progress:0}");
            return;
        }
        apkDownloadInFlight = true;
        emitUpdateEvent("downloading", "0", "{bytesLoaded:0,bytesTotal:0,progress:0}");
        updateDownloadExecutor.execute(() -> {
            File updatesDir = new File(getCacheDir(), "updates");
            File zipPart = new File(updatesDir, "ota-bundle.zip.part");
            File otaRoot = new File(getFilesDir(), "ota-www");
            File stagingDir = new File(otaRoot, "staging-" + webVersionCode);
            File finalDir = new File(otaRoot, "v" + webVersionCode);
            try {
                if (!updatesDir.exists()) updatesDir.mkdirs();
                if (!otaRoot.exists()) otaRoot.mkdirs();
                if (zipPart.exists()) zipPart.delete();
                deleteDirectoryRecursively(stagingDir);

                Exception lastErr = null;
                boolean downloaded = false;
                for (String candidateUrl : new String[] { primaryUrl, mirrorUrl }) {
                    if (!isTrustedOtaEntryUrl(candidateUrl)) continue;
                    try {
                        downloadHttpsToFile(candidateUrl, zipPart, true);
                        downloaded = true;
                        break;
                    } catch (Exception ex) {
                        lastErr = ex;
                        if (zipPart.exists()) zipPart.delete();
                    }
                }
                if (!downloaded) {
                    throw lastErr != null ? lastErr : new IllegalStateException("OTA download failed");
                }

                stagingDir.mkdirs();
                String stagingCanon = stagingDir.getCanonicalPath();
                int entryCount = 0;
                long totalExtracted = 0L;
                byte[] buf = new byte[16384];
                try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipPart)))) {
                    ZipEntry entry;
                    while ((entry = zis.getNextEntry()) != null) {
                        entryCount++;
                        if (entryCount > 2000) throw new IllegalStateException("Too many OTA entries");
                        String name = entry.getName();
                        if (name == null || name.isEmpty() || name.contains("..")) {
                            throw new SecurityException("Invalid zip entry path");
                        }
                        File target = new File(stagingDir, name);
                        String targetCanon = target.getCanonicalPath();
                        if (!targetCanon.startsWith(stagingCanon + File.separator) && !targetCanon.equals(stagingCanon)) {
                            throw new SecurityException("Blocked Zip-Slip");
                        }
                        if (entry.isDirectory()) {
                            target.mkdirs();
                        } else {
                            File parent = target.getParentFile();
                            if (parent != null && !parent.exists()) parent.mkdirs();
                            try (FileOutputStream fos = new FileOutputStream(target)) {
                                int r;
                                while ((r = zis.read(buf)) != -1) {
                                    totalExtracted += r;
                                    if (totalExtracted > 40L * 1024L * 1024L) {
                                        throw new IllegalStateException("OTA bundle exceeds size cap");
                                    }
                                    fos.write(buf, 0, r);
                                }
                            }
                        }
                        zis.closeEntry();
                    }
                }

                if (!new File(stagingDir, "index.html").isFile()
                    || !new File(stagingDir, "style.css").isFile()
                    || !new File(stagingDir, "src/main.js").isFile()) {
                    throw new IllegalStateException("Incomplete OTA web bundle");
                }

                deleteDirectoryRecursively(finalDir);
                if (!stagingDir.renameTo(finalDir)) {
                    throw new IllegalStateException("Could not activate OTA bundle");
                }

                File[] existing = otaRoot.listFiles();
                if (existing != null) {
                    for (File dir : existing) {
                        if (dir.isDirectory() && !dir.getName().equals(finalDir.getName())) {
                            deleteDirectoryRecursively(dir);
                        }
                    }
                }
                if (zipPart.exists()) zipPart.delete();

                SharedPreferences prefs = getSharedPreferences(
                    com.getcapacitor.plugin.WebView.WEBVIEW_PREFS_NAME,
                    MODE_PRIVATE
                );
                prefs.edit().putString(com.getcapacitor.plugin.WebView.CAP_SERVER_PATH, finalDir.getAbsolutePath()).apply();

                apkDownloadInFlight = false;
                emitUpdateEvent("installed", "done", "{progress:1}");
                final String reloadPath = finalDir.getAbsolutePath();
                runOnUiThread(() -> {
                    if (this.bridge != null) {
                        if (this.bridge.getWebView() != null) {
                            this.bridge.getWebView().clearCache(true);
                        }
                        this.bridge.setServerBasePath(reloadPath);
                    }
                });
            } catch (Exception e) {
                apkDownloadInFlight = false;
                if (zipPart.exists()) zipPart.delete();
                deleteDirectoryRecursively(stagingDir);
                emitUpdateEvent("failed", "download", "{progress:0}");
            }
        });
    }

    private void emitUpdateEvent(String status, String detail) {
        emitUpdateEvent(status, detail, null);
    }

    private void emitUpdateEvent(String status, String detail, String metaObjectLiteral) {
        String safeStatus = status == null ? "" : status.replaceAll("[^a-zA-Z0-9_]", "");
        String safeDetail = detail == null ? "" : detail.replaceAll("[^a-zA-Z0-9 _.-]", "");
        String safeMeta = metaObjectLiteral == null
            ? "{}"
            : metaObjectLiteral.replaceAll("[^a-zA-Z0-9_{}:.,]", "");
        runOnUiThread(() -> {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                String js = "window.__AETHER_UPDATE_EVENT__&&window.__AETHER_UPDATE_EVENT__('"
                    + safeStatus + "','" + safeDetail + "'," + safeMeta + ");";
                this.bridge.getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void initPlayBilling() {
        try {
            billingClient = BillingClient.newBuilder(this)
                .setListener(purchasesUpdatedListener)
                .enablePendingPurchases()
                .build();
            connectBillingClient(null);
        } catch (Exception e) {
            billingReady = false;
        }
    }

    private void connectBillingClient(Runnable onReady) {
        if (billingClient == null) return;
        if (billingClient.isReady()) {
            billingReady = true;
            if (onReady != null) onReady.run();
            return;
        }
        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult billingResult) {
                billingReady = billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK;
                if (billingReady) {
                    queryOwnedPurchases(true);
                    if (onReady != null) onReady.run();
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                billingReady = false;
            }
        });
    }

    private void queryOwnedPurchases(boolean silent) {
        if (billingClient == null || !billingReady) {
            if (!silent) emitBillingEvent("error", "", "Play Store billing unavailable");
            return;
        }
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.INAPP)
            .build();
        billingClient.queryPurchasesAsync(params, (billingResult, purchases) -> {
            if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
                int count = 0;
                for (Purchase p : purchases) {
                    handlePurchaseRecord(p, true);
                    count++;
                }
                if (!silent) {
                    emitBillingEvent("restore_complete", "", String.valueOf(count));
                }
            } else if (!silent) {
                emitBillingEvent("error", "", "Restore failed");
            }
        });
    }

    private void handlePurchaseRecord(Purchase purchase, boolean isRestore) {
        if (purchase == null || purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED) {
            return;
        }
        List<String> products = purchase.getProducts();
        if (products == null || products.isEmpty()) return;
        String sku = products.get(0);
        if (!ALLOWED_SKUS.contains(sku)) return;

        if (CONSUMABLE_SKUS.contains(sku)) {
            ConsumeParams consumeParams = ConsumeParams.newBuilder()
                .setPurchaseToken(purchase.getPurchaseToken())
                .build();
            billingClient.consumeAsync(consumeParams, (res, token) -> {
                if (res.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    emitBillingEvent(isRestore ? "restored" : "purchased", sku, "ok");
                }
            });
        } else {
            if (!purchase.isAcknowledged()) {
                AcknowledgePurchaseParams ackParams = AcknowledgePurchaseParams.newBuilder()
                    .setPurchaseToken(purchase.getPurchaseToken())
                    .build();
                billingClient.acknowledgePurchase(ackParams, res -> {
                    if (res.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                        emitBillingEvent(isRestore ? "restored" : "purchased", sku, "ok");
                    }
                });
            } else {
                emitBillingEvent(isRestore ? "restored" : "purchased", sku, "ok");
            }
        }
    }

    private void emitBillingEvent(String eventType, String sku, String detail) {
        String safeType = eventType == null ? "" : eventType.replaceAll("[^a-zA-Z0-9_]", "");
        String safeSku = sku == null ? "" : sku.replaceAll("[^a-zA-Z0-9_]", "");
        String safeDetail = detail == null ? "" : detail.replaceAll("[^a-zA-Z0-9 _.-]", "");
        runOnUiThread(() -> {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                String js = "window.__AETHER_BILLING_EVENT__&&window.__AETHER_BILLING_EVENT__('"
                    + safeType + "','" + safeSku + "','" + safeDetail + "');";
                this.bridge.getWebView().evaluateJavascript(js, null);
            }
        });
    }

    @Override
    public void onDestroy() {
        updateDownloadExecutor.shutdownNow();
        if (appUpdateManager != null) {
            try {
                appUpdateManager.unregisterListener(appUpdateListener);
            } catch (Exception ignored) {}
        }
        if (billingClient != null) {
            try {
                billingClient.endConnection();
            } catch (Exception ignored) {}
        }
        super.onDestroy();
    }

    private class PlayBillingBridge {
        @JavascriptInterface
        public boolean isAvailable() {
            return billingClient != null && billingReady;
        }

        @JavascriptInterface
        public void restorePurchases() {
            runOnUiThread(() -> connectBillingClient(() -> queryOwnedPurchases(false)));
        }

        @JavascriptInterface
        public void launchPurchase(final String productId) {
            if (productId == null || !ALLOWED_SKUS.contains(productId)) {
                emitBillingEvent("error", "", "Invalid product");
                return;
            }
            runOnUiThread(() -> connectBillingClient(() -> {
                if (billingClient == null || !billingReady) {
                    emitBillingEvent("error", productId, "Play Billing unavailable");
                    return;
                }
                QueryProductDetailsParams.Product prod = QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(productId)
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build();
                QueryProductDetailsParams queryParams = QueryProductDetailsParams.newBuilder()
                    .setProductList(Collections.singletonList(prod))
                    .build();
                billingClient.queryProductDetailsAsync(queryParams, (result, detailsList) -> {
                    if (result.getResponseCode() != BillingClient.BillingResponseCode.OK || detailsList == null || detailsList.isEmpty()) {
                        emitBillingEvent("error", productId, "Product not configured in Play Console");
                        return;
                    }
                    ProductDetails details = detailsList.get(0);
                    BillingFlowParams.ProductDetailsParams flowProduct = BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(details)
                        .build();
                    BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(Collections.singletonList(flowProduct))
                        .build();
                    runOnUiThread(() -> billingClient.launchBillingFlow(MainActivity.this, flowParams));
                });
            }));
        }
    }
}
