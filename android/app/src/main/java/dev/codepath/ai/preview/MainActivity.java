package dev.codepath.ai.preview;

import android.graphics.Color;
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
import androidx.webkit.WebViewAssetLoader;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.HashMap;

public final class MainActivity extends ComponentActivity {
    private WebView webView;
    private AssistantBridge assistant;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(Color.rgb(22, 22, 22));
        webView = new WebView(this);
        container.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        container.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        setContentView(container);
        WebSettings settings = webView.getSettings();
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
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder().addPathHandler("/", path -> {
            String asset = path.isEmpty() ? "index.html" : path;
            if (!AssetPolicy.safePath("/" + asset)) return response(403, "Forbidden", "text/plain", "Unavailable");
            try {
                return new WebResourceResponse(AssetPolicy.mime(asset), "UTF-8", 200, "OK", headers(), getAssets().open("web/" + asset));
            } catch (Exception missing) { return response(404, "Not Found", "text/plain", "Unavailable"); }
        }).build();
        webView.setWebViewClient(new WebViewClient() {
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
                    if (request.getUrl().getPath().equals("/api/tutor/status") && request.getMethod().equals("GET")) return response(200, "OK", "application/json", "{\"available\":false,\"configured\":false,\"session\":null,\"providerKind\":null,\"engine\":null,\"state\":\"platform-unsupported\"}");
                    return response(503, "Unavailable", "application/json", "{\"error\":\"ИИ в Android ещё не подключён\"}");
                }
                if (!request.getMethod().equals("GET")) return response(405, "Method Not Allowed", "text/plain", "Unavailable");
                WebResourceResponse result = loader.shouldInterceptRequest(request.getUrl());
                return result != null ? result : response(404, "Not Found", "text/plain", "Unavailable");
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String scheme = request.getUrl().getScheme();
                if (!request.isForMainFrame() && ("about".equals(scheme) || "blob".equals(scheme))) return false;
                boolean blocked = BuildConfig.SHARED_SERVER_ORIGIN.isEmpty() ? !AssetPolicy.isLocal(request.getUrl().toString()) : !ServerPolicy.allows(BuildConfig.SHARED_SERVER_ORIGIN,request.getUrl().toString());
                if (blocked && request.isForMainFrame()) Toast.makeText(MainActivity.this, "Внешние страницы в тестовой APK не открываются", Toast.LENGTH_SHORT).show();
                return blocked;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { navigateBack(); }
        });
        if (BuildConfig.SHARED_SERVER_ORIGIN.isEmpty()) {
            assistant = new AssistantBridge(this, webView);
            webView.loadUrl(AssetPolicy.ORIGIN + "/");
        } else {
            if (!ServerPolicy.allows(BuildConfig.SHARED_SERVER_ORIGIN, BuildConfig.SHARED_SERVER_ORIGIN + "/")) throw new IllegalStateException("Invalid shared server origin");
            settings.setUserAgentString(settings.getUserAgentString() + " CodePathAndroidRemote/1");
            webView.loadUrl(BuildConfig.SHARED_SERVER_ORIGIN + "/");
        }
    }

    private static WebResourceResponse response(int status, String reason, String mime, String body) {
        return new WebResourceResponse(mime, "UTF-8", status, reason, headers(), new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }

    private static Map<String, String> headers() {
        Map<String, String> result = new HashMap<>();
        result.put("Cache-Control", "no-store");
        result.put("X-Content-Type-Options", "nosniff");
        return result;
    }

    private void navigateBack() { if (webView != null && webView.canGoBack()) webView.goBack(); else finish(); }
    @Override protected void onPause() { if (assistant != null) assistant.pause(); if (webView != null) webView.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); if (webView != null) webView.onResume(); }
    @Override protected void onDestroy() { if (assistant != null) assistant.close(); if (webView != null) webView.destroy(); super.onDestroy(); }
}
