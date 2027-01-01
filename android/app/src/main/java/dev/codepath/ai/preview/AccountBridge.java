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
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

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
    private final OkHttpClient client;
    private final ServiceDns dns;
    private final OkHttpClient compatibility;
    private volatile boolean preferHttp1;
    private final MainActivity host;
    private JavaScriptReplyProxy signIn;
    private String callback;
    private boolean exchanging;

    AccountBridge(MainActivity activity, WebView webView) {
        host = activity;
        dns = new ServiceDns(activity.getSystemService(android.net.ConnectivityManager.class));
        client = ServiceTransport.client(dns);
        compatibility = ServiceTransport.client(dns).newBuilder()
            .protocols(Collections.singletonList(okhttp3.Protocol.HTTP_1_1)).build();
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
                if (openingBrowser) return;
                openingBrowser = true;
                requests.execute(() -> {
                    // The system browser does not share the native API resolver.
                    boolean resolved;
                    try { java.net.InetAddress.getAllByName(ServiceDns.HOST); resolved=true; }
                    catch (java.net.UnknownHostException failure) { resolved=false; }
                    final boolean reachable=resolved;
                    host.runOnUiThread(() -> {
                        openingBrowser=false;
                        if (closed || host.isFinishing() || host.isDestroyed() || exchanging) return;
                        if (!reachable) {
                            reply.postMessage("browser-dns");
                            return;
                        }
                        launchBrowser(provider,reply);
                    });
                });
            });
        receive(activity.getIntent());
    }

    private boolean openingBrowser;

    private void launchBrowser(String provider, JavaScriptReplyProxy reply) {
        try {
            byte[] entropy = new byte[32];
            new SecureRandom().nextBytes(entropy);
            String verifier = encode(entropy);
            String proof = encode(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
            pending.edit().putString("verifier",verifier).putLong("expires",System.currentTimeMillis()+720000L).apply();
            Uri uri = Uri.parse(ORIGIN+"/api/accounts/android/"+provider+"?challenge="+proof);
            host.startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (Exception unavailable) {
            pending.edit().clear().apply();
            reply.postMessage("error");
        }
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
                JSONObject result = execute("sign-in","android/exchange","POST",new JSONObject().put("body",payload.toString()),false,new ServiceTransport.Trace());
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
                        ServiceTransport.Trace trace = new ServiceTransport.Trace();
                        try { result = execute(id, path, method, request, tutor, trace); }
                        catch (Exception failure) {
                            result = new JSONObject();
                            try {
                                result.put("id", id).put("status", 503).put("body",
                                    new JSONObject().put("error", tutor ? "Наставник недоступен" : "Сервис аккаунтов временно недоступен")
                                        .put("phase",trace.phase).put("connection", connectionProblem(failure)));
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
        if (failure instanceof java.io.InterruptedIOException) return "timeout";
        if (failure instanceof javax.net.ssl.SSLException) return "tls";
        if (failure instanceof org.json.JSONException) return "response";
        return "network";
    }

    private JSONObject execute(String id, String path, String method, JSONObject request, boolean tutor, ServiceTransport.Trace trace) throws Exception {
        String url = ORIGIN + (tutor ? path : "/api/accounts/" + path);
        boolean probe = "GET".equals(method) && (tutor ? path.startsWith("/api/tutor/status")
            : "config".equals(path) || "me".equals(path));
        boolean alternate = preferHttp1 || (probe && request.optBoolean("retry"));
        OkHttpClient transport = (alternate ? compatibility : client).newBuilder()
            .eventListener(trace)
            .connectTimeout(probe ? 2200 : 4600, TimeUnit.MILLISECONDS)
            .readTimeout(probe ? 4 : tutor ? 90 : 30, TimeUnit.SECONDS)
            .callTimeout(probe ? 5 : tutor ? 105 : 42, TimeUnit.SECONDS).build();
        Request.Builder connection = new Request.Builder().url(url)
            .header("Origin", ORIGIN).header("Accept", "application/json");
        String cookies = CookieManager.getInstance().getCookie(url);
        if (cookies != null) connection.header("Cookie", cookies);
        String[] headers = tutor
            ? new String[]{"X-CodePath-Session", "X-CodePath-Request-Id", "X-CodePath-Job-Owner"}
            : new String[]{"X-CodePath-Csrf", "X-CodePath-Account-Id"};
        for (String name : headers) {
            String value = request.optString(name);
            if (!value.isEmpty()) {
                if (!value.matches(tutor ? "[a-zA-Z0-9_.-]{1,200}" : "[a-zA-Z0-9_-]{1,160}")) throw new IllegalArgumentException("Invalid header");
                connection.header(name, value);
            }
        }
        if ("POST".equals(method)) {
            byte[] body = request.getString("body").getBytes(StandardCharsets.UTF_8);
            if (body.length > (tutor ? 131072 : MAX_BYTES)) throw new IllegalArgumentException("Request too large");
            connection.post(ServiceTransport.once(body));
        } else if ("DELETE".equals(method)) connection.delete();
        try (Response response = transport.newCall(connection.build()).execute()) {
            int status = response.code();
            if (!tutor && !response.headers("Set-Cookie").isEmpty()) {
                for (String cookie : response.headers("Set-Cookie")) CookieManager.getInstance().setCookie(url, cookie);
                CookieManager.getInstance().flush();
            }
            if (response.body()==null) throw new IllegalStateException("Empty account response");
            InputStream stream = response.body().byteStream();
            try (InputStream input = stream; ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    if (bytes.size() + read > MAX_BYTES) throw new IllegalStateException("Response too large");
                    bytes.write(buffer, 0, read);
                }
                JSONObject body = new JSONObject(bytes.toString(StandardCharsets.UTF_8.name()));
                if (probe && response.isSuccessful() && alternate) preferHttp1=true;
                return new JSONObject().put("id", id).put("status", status).put("body", body);
            }
        }
    }

    void close() { closed = true; dns.close(); client.dispatcher().cancelAll(); compatibility.dispatcher().cancelAll(); requests.shutdownNow(); tutorRequests.shutdownNow(); }
}
