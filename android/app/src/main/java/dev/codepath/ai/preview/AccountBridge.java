package dev.codepath.ai.preview;

import android.webkit.CookieManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Base64;
import androidx.webkit.JavaScriptReplyProxy;
import java.security.MessageDigest;
import java.security.SecureRandom;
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

    private final SharedPreferences pending;
    private final MainActivity host;
    private JavaScriptReplyProxy signIn;
    private String callback;
    private boolean exchanging;

    AccountBridge(MainActivity activity, WebView webView) {
        host = activity;
        pending = activity.getSharedPreferences("browser-login", 0);
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        register(activity, webView, false);
        register(activity, webView, true);
        WebViewCompat.addWebMessageListener(webView, "CodePathSignIn", Collections.singleton(AssetPolicy.ORIGIN),
            (view, message, source, mainFrame, reply) -> {
                if (!mainFrame || closed || exchanging) return;
                String provider = message.getData();
                if ("ready".equals(provider)) {
                    signIn = reply;
                    redeem();
                    return;
                }
                if (provider == null || !provider.matches("google|github|discord")) return;
                try {
                    byte[] entropy = new byte[32];
                    new SecureRandom().nextBytes(entropy);
                    String verifier = encode(entropy);
                    String proof = encode(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
                    pending.edit().putString("verifier",verifier).putLong("expires",System.currentTimeMillis()+720000L).apply();
                    Uri uri = Uri.parse(ORIGIN+"/api/accounts/android/"+provider+"?challenge="+proof);
                    activity.startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (Exception unavailable) {
                    pending.edit().clear().apply();
                    reply.postMessage("error");
                }
            });
        receive(activity.getIntent());
    }

    private static String encode(byte[] bytes) {
        return Base64.encodeToString(bytes,Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    void receive(Intent intent) {
        if (closed || exchanging || intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri uri = intent.getData();
        if (uri == null || !"dev.codepath.ai.preview".equals(uri.getScheme()) ||
            !"auth".equals(uri.getEncodedAuthority()) || !"/finish".equals(uri.getEncodedPath())) return;
        String code = uri.getQueryParameter("code");
        if (code == null || !code.matches("[A-Za-z0-9_-]{43}")) return;
        callback = code;
        redeem();
    }

    private void redeem() {
        if (callback == null || signIn == null || exchanging || closed) return;
        String verifier = pending.getString("verifier",null);
        String code = callback;
        callback = null;
        if (verifier == null || pending.getLong("expires",0L) < System.currentTimeMillis()) {
            pending.edit().clear().apply();
            signIn.postMessage("error");
            return;
        }
        exchanging = true;
        requests.execute(() -> {
            boolean ok = false;
            try {
                JSONObject payload = new JSONObject().put("code",code).put("verifier",verifier);
                JSONObject result = execute("sign-in","android/exchange","POST",new JSONObject().put("body",payload.toString()),false);
                ok = result.getInt("status")==200 && result.getJSONObject("body").has("user");
                if (ok) pending.edit().clear().apply();
            } catch (Exception failure) { /* The browser flow can be restarted. */ }
            final String status = ok ? "success" : "error";
            host.runOnUiThread(() -> {
                exchanging = false;
                if (!closed && signIn != null) {
                    try { signIn.postMessage(status); } catch (RuntimeException ignored) { }
                }
            });
        });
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
                                    new JSONObject().put("error", tutor ? "Наставник недоступен" : "Сервис аккаунтов временно недоступен")
                                        .put("connection", connectionProblem(failure)));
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

    private static String connectionProblem(Exception failure) {
        if (failure instanceof java.net.UnknownHostException) return "dns";
        if (failure instanceof java.net.SocketTimeoutException) return "timeout";
        if (failure instanceof javax.net.ssl.SSLException) return "tls";
        if (failure instanceof org.json.JSONException) return "response";
        return "network";
    }

    private JSONObject execute(String id, String path, String method, JSONObject request, boolean tutor) throws Exception {
        URL url = new URL(ORIGIN + (tutor ? path : "/api/accounts/" + path));
        HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
        try {
            // A status read must release its worker before the UI deadline.
            // Never apply the short probe deadline to generation or login submissions.
            boolean probe = "GET".equals(method) && (tutor ? path.startsWith("/api/tutor/status")
                : "config".equals(path) || "me".equals(path));
            connection.setConnectTimeout(probe ? 3200 : 15000);
            connection.setReadTimeout(probe ? 4000 : tutor ? 90000 : 30000);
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
