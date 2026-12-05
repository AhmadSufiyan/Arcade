package com.aetherdrift.arcade;

import android.app.AlertDialog;
import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private long lastBackDispatchMs = 0L;
    private boolean restoredFromBackground = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        this.restoredFromBackground = (savedInstanceState != null);
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        enableImmersiveFullscreen();

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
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
        }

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
            .setMessage("Are you sure you want to exit ShipOfTheGalaxy? Your progress is saved.")
            .setNegativeButton("CANCEL", (dialog, which) -> dialog.dismiss())
            .setPositiveButton("EXIT", (dialog, which) -> finishAffinity())
            .show();
    }

    @Override
    public void onPause() {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.triggerWindowJSEvent("aetherAppBackground");
        }
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        enableImmersiveFullscreen();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.triggerWindowJSEvent("aetherAppForeground");
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
        }
    }

    private void enableImmersiveFullscreen() {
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
    }
}
