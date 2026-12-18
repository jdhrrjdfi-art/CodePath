package dev.codepath.ai.preview;

import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.HttpsURLConnection;

/** Account requests use the same server and session cookies as the website. */
final class AccountBridge {
    private static final String ORIGIN = "https://codepath-188-120-253-90.sslip.io";
    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private final ThreadPoolExecutor requests = new ThreadPoolExecutor(
        2, 2, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(32));

    AccountBridge(MainActivity activity, WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        String origin = BuildConfig.SHARED_SERVER_ORIGIN.isEmpty()
            ? AssetPolicy.ORIGIN : BuildConfig.SHARED_SERVER_ORIGIN;
        WebViewCompat.addWebMessageListener(webView, "CodePathAccounts", Collections.singleton(origin),
            (view, message, source, mainFrame, reply) -> {
                if (!mainFrame) return;
                try {
                    JSONObject request = new JSONObject(message.getData());
                    String id = request.getString("id");
                    String path = request.getString("path");
                    String method = request.getString("method");
                    if (!id.matches("[a-zA-Z0-9-]{1,80}") || !path.matches("[a-zA-Z0-9/_-]{1,100}")
                            || !("GET".equals(method) || "POST".equals(method))) return;
                    requests.execute(() -> {
                        JSONObject result;
                        try { result = execute(id, path, method, request); }
                        catch (Exception failure) {
                            result = new JSONObject();
                            try {
                                result.put("id", id).put("status", 503).put("body",
                                    new JSONObject().put("error", "Сервис аккаунтов временно недоступен"));
                            } catch (Exception ignored) { return; }
                        }
                        String json = result.toString();
                        activity.runOnUiThread(() -> {
                            if (!activity.isDestroyed() && !activity.isFinishing()) {
                                try { reply.postMessage(json); } catch (RuntimeException ignored) { }
                            }
                        });
                    });
                } catch (Exception ignored) { }
            });
    }

    private JSONObject execute(String id, String path, String method, JSONObject request) throws Exception {
        URL url = new URL(ORIGIN + "/api/accounts/" + path);
        HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
        try {
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Origin", ORIGIN);
            connection.setRequestProperty("Accept", "application/json");
            connection.setUseCaches(false);
            String cookies = CookieManager.getInstance().getCookie(url.toString());
            if (cookies != null) connection.setRequestProperty("Cookie", cookies);
            for (String name : new String[]{"X-CodePath-Csrf", "X-CodePath-Account-Id"}) {
                String value = request.optString(name);
                if (!value.isEmpty()) {
                    if (!value.matches("[a-zA-Z0-9_-]{1,160}")) throw new IllegalArgumentException("Invalid header");
                    connection.setRequestProperty(name, value);
                }
            }
            if ("POST".equals(method)) {
                byte[] body = request.getString("body").getBytes(StandardCharsets.UTF_8);
                if (body.length > MAX_BYTES) throw new IllegalArgumentException("Request too large");
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(body.length);
                try (java.io.OutputStream output = connection.getOutputStream()) { output.write(body); }
            }
            int status = connection.getResponseCode();
            for (Map.Entry<String, List<String>> header : connection.getHeaderFields().entrySet()) {
                if ("Set-Cookie".equalsIgnoreCase(header.getKey())) {
                    for (String cookie : header.getValue()) CookieManager.getInstance().setCookie(url.toString(), cookie);
                }
            }
            CookieManager.getInstance().flush();
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream == null) throw new IllegalStateException("Empty account response");
            try (InputStream input = stream; ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    if (bytes.size() + read > MAX_BYTES) throw new IllegalStateException("Response too large");
                    bytes.write(buffer, 0, read);
                }
                JSONObject body = new JSONObject(bytes.toString(StandardCharsets.UTF_8.name()));
                return new JSONObject().put("id", id).put("status", status).put("body", body);
            }
        } finally { connection.disconnect(); }
    }

    void close() { requests.shutdownNow(); }
}
