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

/** The installed app shares one private cookie store between accounts and the tutor. */
final class AccountBridge {
    private static final String ORIGIN = ServiceRoutes.ORIGIN;
    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private final ThreadPoolExecutor requests = new ThreadPoolExecutor(
        2, 2, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(32));

    private final ThreadPoolExecutor tutorRequests = new ThreadPoolExecutor(
        2, 2, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(16));
    private volatile boolean closed;

    AccountBridge(MainActivity activity, WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        register(activity, webView, false);
        register(activity, webView, true);
    }

    private void register(MainActivity activity, WebView webView, boolean tutor) {
        WebViewCompat.addWebMessageListener(webView, tutor ? "CodePathTutor" : "CodePathAccounts",
            Collections.singleton(AssetPolicy.ORIGIN),
            (view, message, source, mainFrame, reply) -> {
                if (closed || !mainFrame) return;
                try {
                    JSONObject request = new JSONObject(message.getData());
                    String id = request.getString("id");
                    String path = request.getString("path");
                    String method = request.getString("method");
                    if (!id.matches("[a-zA-Z0-9-]{1,80}") || !ServiceRoutes.allowed(tutor, method, path)) return;
                    (tutor ? tutorRequests : requests).execute(() -> {
                        JSONObject result;
                        if (closed) return;
                        try { result = execute(id, path, method, request, tutor); }
                        catch (Exception failure) {
                            result = new JSONObject();
                            try {
                                result.put("id", id).put("status", 503).put("body",
                                    new JSONObject().put("error", tutor ? "Наставник недоступен" : "Сервис аккаунтов временно недоступен"));
                            } catch (Exception ignored) { return; }
                        }
                        String json = result.toString();
                        activity.runOnUiThread(() -> {
                            if (!closed && !activity.isDestroyed() && !activity.isFinishing()) {
                                try { reply.postMessage(json); } catch (RuntimeException ignored) { }
                            }
                        });
                    });
                } catch (Exception ignored) { }
            });
    }

    private JSONObject execute(String id, String path, String method, JSONObject request, boolean tutor) throws Exception {
        URL url = new URL(ORIGIN + (tutor ? path : "/api/accounts/" + path));
        HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
        try {
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(tutor ? 90000 : 30000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Origin", ORIGIN);
            connection.setRequestProperty("Accept", "application/json");
            connection.setUseCaches(false);
            String cookies = CookieManager.getInstance().getCookie(url.toString());
            if (cookies != null) connection.setRequestProperty("Cookie", cookies);
            String[] headers = tutor
                ? new String[]{"X-CodePath-Session", "X-CodePath-Request-Id", "X-CodePath-Job-Owner"}
                : new String[]{"X-CodePath-Csrf", "X-CodePath-Account-Id"};
            for (String name : headers) {
                String value = request.optString(name);
                if (!value.isEmpty()) {
                    if (!value.matches(tutor ? "[a-zA-Z0-9_.-]{1,200}" : "[a-zA-Z0-9_-]{1,160}")) throw new IllegalArgumentException("Invalid header");
                    connection.setRequestProperty(name, value);
                }
            }
            if ("POST".equals(method)) {
                byte[] body = request.getString("body").getBytes(StandardCharsets.UTF_8);
                if (body.length > (tutor ? 131072 : MAX_BYTES)) throw new IllegalArgumentException("Request too large");
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(body.length);
                try (java.io.OutputStream output = connection.getOutputStream()) { output.write(body); }
            }
            int status = connection.getResponseCode();
            boolean updatedCookies = false;
            for (Map.Entry<String, List<String>> header : connection.getHeaderFields().entrySet()) {
                if (!tutor && "Set-Cookie".equalsIgnoreCase(header.getKey())) {
                    updatedCookies = true;
                    for (String cookie : header.getValue()) CookieManager.getInstance().setCookie(url.toString(), cookie);
                }
            }
            if (updatedCookies) CookieManager.getInstance().flush();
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

    void close() { closed = true; requests.shutdownNow(); tutorRequests.shutdownNow(); }
}
