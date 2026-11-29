package dev.codepath.ai.preview;

import android.graphics.Color;
import android.content.ComponentName;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.View;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewFeature;
import androidx.webkit.WebViewCompat;
import java.util.Collections;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.HashMap;
import java.util.Locale;

public final class MainActivity extends ComponentActivity {
    static final int UPDATE_INSTALL_REQUEST = 4812;
    private WebView webView;
    private AssistantBridge assistant;
    private AndroidFileBridge files;
    private AccountBridge accounts;
    private float nativeSafeTopDp;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        applyLauncherIcon(getPreferences(MODE_PRIVATE).getString("launcherAccent", "sage"), getPreferences(MODE_PRIVATE).getString("launcherTheme", "dark"));
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        FrameLayout container = new FrameLayout(this);
        // Continue the app canvas behind the display cutout inset. A solid
        // black window background looked like a second top toolbar.
        int canvas = getPreferences(MODE_PRIVATE).getInt("canvas", Color.rgb(22, 22, 22));
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(canvas));
        container.setBackgroundColor(canvas);
        webView = new WebView(this);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setBackgroundColor(canvas);
        container.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        container.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.displayCutout() | WindowInsets.Type.navigationBars() | WindowInsets.Type.ime());
                nativeSafeTopDp = safe.top / getResources().getDisplayMetrics().density;
                view.setPadding(safe.left, 0, safe.right, safe.bottom);
            } else {
                int cutoutTop = Build.VERSION.SDK_INT >= 28 && insets.getDisplayCutout() != null ? insets.getDisplayCutout().getSafeInsetTop() : 0;
                nativeSafeTopDp = cutoutTop / getResources().getDisplayMetrics().density;
                view.setPadding(insets.getSystemWindowInsetLeft(), 0, insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            applyNativeSafeTop();
            return insets;
        });
        setContentView(container);
        hideStatusBar();
        WebSettings settings = webView.getSettings();
        settings.setUserAgentString(settings.getUserAgentString() + " CodePathAndroidApp/1");
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setGeolocationEnabled(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setUseWideViewPort(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        files = new AndroidFileBridge(this);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder().addPathHandler("/", path -> {
            String asset = path.isEmpty() ? "index.html" : path;
            if (!AssetPolicy.safePath("/" + asset)) return response(403, "Forbidden", "text/plain", "Unavailable");
            try {
                return new WebResourceResponse(AssetPolicy.mime(asset), "UTF-8", 200, "OK", headers(), getAssets().open("web/" + asset));
            } catch (Exception missing) { return response(404, "Not Found", "text/plain", "Unavailable"); }
        }).build();
        webView.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) { applyNativeSafeTop(); }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                container.removeView(view);
                view.destroy();
                webView = null;
                LinearLayout recovery = new LinearLayout(MainActivity.this);
                recovery.setOrientation(LinearLayout.VERTICAL);
                recovery.setPadding(32, 64, 32, 32);
                TextView message = new TextView(MainActivity.this);
                message.setText("Android остановил страницу. Сохранённый прогресс остался на устройстве; последние несохранённые изменения могли потеряться.");
                message.setTextColor(Color.WHITE);
                message.setTextSize(18);
                Button restart = new Button(MainActivity.this);
                restart.setText("Открыть приложение снова");
                restart.setOnClickListener(button -> recreate());
                recovery.addView(message);
                recovery.addView(restart);
                container.addView(recovery);
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (!BuildConfig.SHARED_SERVER_ORIGIN.isEmpty()) return ServerPolicy.allows(BuildConfig.SHARED_SERVER_ORIGIN, request.getUrl().toString()) ? null : response(403, "Forbidden", "text/plain", "Only the configured server is allowed");
                if (!AssetPolicy.isLocal(request.getUrl().toString())) return response(403, "Forbidden", "text/plain", "Network disabled in offline preview");
                if (request.getUrl().getPath().startsWith("/api/")) {
                    if (request.getUrl().getPath().equals("/api/tutor/status") && request.getMethod().equals("GET")) {
                        boolean bridgeSupported = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
                        return response(200, "OK", "application/json", NativeAssistantStatus.json(BuildConfig.EMBEDDED_AI, BuildConfig.DEVICE_AI, bridgeSupported));
                    }
                    String error = request.getUrl().getPath().startsWith("/api/accounts/")
                        ? "Сервис аккаунтов недоступен" : "Этот запрос недоступен в автономном режиме";
                    return response(503, "Unavailable", "application/json", "{\"error\":\"" + error + "\"}");
                }
                if (!request.getMethod().equals("GET")) return response(405, "Method Not Allowed", "text/plain", "Unavailable");
                WebResourceResponse result = loader.shouldInterceptRequest(request.getUrl());
                return result != null ? result : response(404, "Not Found", "text/plain", "Unavailable");
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String scheme = request.getUrl().getScheme();
                if (!request.isForMainFrame() && ("about".equals(scheme) || "blob".equals(scheme))) return false;
                boolean blocked = BuildConfig.SHARED_SERVER_ORIGIN.isEmpty() ? !AssetPolicy.isLocal(request.getUrl().toString()) : !ServerPolicy.allows(BuildConfig.SHARED_SERVER_ORIGIN,request.getUrl().toString());
                if (blocked && request.isForMainFrame()) Toast.makeText(MainActivity.this, "Эта ссылка недоступна в автономной версии", Toast.LENGTH_SHORT).show();
                return blocked;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public boolean onShowFileChooser(WebView view, android.webkit.ValueCallback<android.net.Uri[]> callback, FileChooserParams params) { return files.openJson(callback); }
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { navigateBack(); }
        });
        new AndroidUpdates(this, webView);
        if (BuildConfig.SHARED_SERVER_ORIGIN.isEmpty()) accounts = new AccountBridge(this, webView);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            String origin = BuildConfig.SHARED_SERVER_ORIGIN.isEmpty() ? AssetPolicy.ORIGIN : BuildConfig.SHARED_SERVER_ORIGIN;
            WebViewCompat.addWebMessageListener(webView, "CodePathLifecycle", Collections.singleton(origin), (view, message, source, mainFrame, proxy) -> {
                if (mainFrame && "reload".equals(message.getData())) view.postDelayed(this::recreate, 100);
            });
            WebViewCompat.addWebMessageListener(webView, "CodePathCanvas", Collections.singleton(origin), (view, message, source, mainFrame, proxy) -> {
                String value = message.getData();
                if (!mainFrame || value == null || !value.matches("#[0-9a-fA-F]{6}")) return;
                int color = Color.parseColor(value);
                container.setBackgroundColor(color);
                view.setBackgroundColor(color);
                getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(color));
                getPreferences(MODE_PRIVATE).edit().putInt("canvas", color).apply();
            });
            WebViewCompat.addWebMessageListener(webView, "CodePathAppIcon", Collections.singleton(origin), (view, message, source, mainFrame, proxy) -> {
                if (!mainFrame || message.getData() == null) return;
                String[] choice = message.getData().split("\\|", -1);
                if (choice.length != 2) return;
                applyLauncherIcon(choice[0], choice[1]);
            });
        }
        assistant = new AssistantBridge(this, webView, files);
        if (BuildConfig.SHARED_SERVER_ORIGIN.isEmpty()) {
            webView.loadUrl(AssetPolicy.ORIGIN + "/");
        } else {
            if (!ServerPolicy.allows(BuildConfig.SHARED_SERVER_ORIGIN, BuildConfig.SHARED_SERVER_ORIGIN + "/")) throw new IllegalStateException("Invalid shared server origin");
            settings.setUserAgentString(settings.getUserAgentString() + " CodePathAndroidRemote/1");
            webView.loadUrl(BuildConfig.SHARED_SERVER_ORIGIN + "/");
        }
    }

    private void applyLauncherIcon(String accent, String theme) {
        String[] accents = {"sage", "sky", "violet", "amber", "rose", "cyan", "indigo", "orange", "white"};
        boolean validAccent = false;
        for (String candidate : accents) if (candidate.equals(accent)) validAccent = true;
        if (!validAccent || !("dark".equals(theme) || "light".equals(theme))) return;
        String selected = getPackageName() + ".Launcher" + Character.toUpperCase(accent.charAt(0)) + accent.substring(1) + Character.toUpperCase(theme.charAt(0)) + theme.substring(1);
        PackageManager manager = getPackageManager();
        ComponentName selectedComponent = new ComponentName(this, selected);
        if (manager.getComponentEnabledSetting(selectedComponent) != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
            manager.setComponentEnabledSetting(selectedComponent, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
        }
        for (String candidate : accents) for (String mode : new String[]{"dark", "light"}) {
            String name = getPackageName() + ".Launcher" + Character.toUpperCase(candidate.charAt(0)) + candidate.substring(1) + Character.toUpperCase(mode.charAt(0)) + mode.substring(1);
            ComponentName component = new ComponentName(this, name);
            int current = manager.getComponentEnabledSetting(component);
            boolean wanted = name.equals(selected);
            if (wanted && current != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                manager.setComponentEnabledSetting(component, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
            } else if (!wanted && (current == PackageManager.COMPONENT_ENABLED_STATE_ENABLED || current == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)) {
                manager.setComponentEnabledSetting(component, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
            }
        }
        getPreferences(MODE_PRIVATE).edit().putString("launcherAccent", accent).putString("launcherTheme", theme).apply();
    }

    private static WebResourceResponse response(int status, String reason, String mime, String body) {
        return new WebResourceResponse(mime, "UTF-8", status, reason, headers(), new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }

    private void applyNativeSafeTop() {
        if (webView == null) return;
        String top = String.format(Locale.US, "%.2f", nativeSafeTopDp);
        webView.evaluateJavascript("document.documentElement.style.setProperty('--native-safe-top', '" + top + "px')", null);
    }

    private static Map<String, String> headers() {
        Map<String, String> result = new HashMap<>();
        result.put("Cache-Control", "no-store");
        result.put("X-Content-Type-Options", "nosniff");
        return result;
    }

    private void navigateBack() { if (webView != null && webView.canGoBack()) webView.goBack(); else finish(); }
    private void hideStatusBar() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.statusBars());
            }
            return;
        }
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN |
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY |
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE |
            View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        );
    }
    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideStatusBar();
    }
    @Override protected void onPause() { if (assistant != null) assistant.pause(); if (webView != null) webView.onPause(); super.onPause(); }
    @Override protected void onActivityResult(int requestCode, int resultCode, android.content.Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == UPDATE_INSTALL_REQUEST && resultCode == RESULT_OK) recreate();
    }
    @Override protected void onResume() { super.onResume(); hideStatusBar(); if (webView != null) webView.onResume(); }
    @Override protected void onDestroy() { if (assistant != null) assistant.close(); if (accounts != null) accounts.close(); if (files != null) files.close(); if (webView != null) webView.destroy(); super.onDestroy(); }
}
