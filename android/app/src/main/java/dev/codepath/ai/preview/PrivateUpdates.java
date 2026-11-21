package dev.codepath.ai.preview;

import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

final class PrivateUpdates {
    private static final String KEY = "codepath-github-ota";
    private final MainActivity activity;

    PrivateUpdates(MainActivity activity) { this.activity = activity; }
    static boolean configured() { return !BuildConfig.PRIVATE_UPDATE_REPOSITORY.isEmpty(); }
    static boolean usesGitHubApp() { return !BuildConfig.PRIVATE_UPDATE_CLIENT_ID.isEmpty() || !BuildConfig.PRIVATE_UPDATE_APP_SLUG.isEmpty(); }
    static String apiRoot() { return "https://api.github.com/repos/" + BuildConfig.PRIVATE_UPDATE_REPOSITORY; }

    void authorize() throws Exception {
        String client = "client_id=" + encode(clientId());
        JSONObject start = post("https://github.com/login/device/code", client);
        String code = start.getString("user_code");
        String device = start.getString("device_code");
        if (!code.matches("[A-Z0-9-]{6,12}") || !device.matches("[A-Za-z0-9_]{20,100}")) throw new IllegalStateException("Invalid GitHub code");
        int interval = Math.max(5, Math.min(40, start.getInt("interval")));
        long deadline = android.os.SystemClock.elapsedRealtime() + Math.min(900, start.getInt("expires_in")) * 1000L;
        AtomicBoolean cancelled = new AtomicBoolean();
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) { cancelled.set(true); return; }
            new AlertDialog.Builder(activity).setTitle("GitHub")
                .setMessage(activity.getString(R.string.update_github_code, code))
                .setNegativeButton(android.R.string.cancel, (dialog, button) -> cancelled.set(true))
                .setOnCancelListener(dialog -> cancelled.set(true))
                .setPositiveButton(R.string.update_github_open, (dialog, button) -> {
                    try {
                        ClipboardManager clipboard = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
                        clipboard.setPrimaryClip(ClipData.newPlainText("GitHub", code));
                        activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/login/device")));
                    } catch (RuntimeException failure) { cancelled.set(true); }
                }).show();
        });
        while (!cancelled.get() && !activity.isDestroyed() && android.os.SystemClock.elapsedRealtime() < deadline) {
            Thread.sleep(interval * 1000L);
            if (cancelled.get() || activity.isDestroyed() || android.os.SystemClock.elapsedRealtime() >= deadline) break;
            JSONObject reply = post("https://github.com/login/oauth/access_token", client + "&device_code=" + encode(device)
                + "&grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code");
            String token = reply.optString("access_token");
            if (token.matches("ghu_[A-Za-z0-9_]{20,200}")) { connectToken(token); return; }
            String error = reply.optString("error");
            if ("slow_down".equals(error)) interval += 5;
            else if (!"authorization_pending".equals(error)) break;
        }
        throw new IllegalStateException("GitHub authorization did not complete");
    }

    private String clientId() throws Exception {
        if (!BuildConfig.PRIVATE_UPDATE_CLIENT_ID.isEmpty()) return BuildConfig.PRIVATE_UPDATE_CLIENT_ID;
        String slug = BuildConfig.PRIVATE_UPDATE_APP_SLUG;
        if (slug.isEmpty()) throw new AppNotReady();
        HttpsURLConnection connection = open(URI.create("https://api.github.com/apps/" + slug));
        try {
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
            int status = connection.getResponseCode();
            if (status == 404) throw new AppNotReady();
            if (status != 200) throw new IllegalStateException("GitHub App lookup failed");
            JSONObject app = new JSONObject(read(connection, 32 * 1024));
            String owner = BuildConfig.PRIVATE_UPDATE_REPOSITORY.split("/")[0];
            String client = app.getString("client_id");
            if (!slug.equals(app.getString("slug")) || !owner.equalsIgnoreCase(app.getJSONObject("owner").getString("login"))
                    || !"read".equals(app.getJSONObject("permissions").optString("contents"))
                    || !client.matches("[A-Za-z0-9.]{8,80}")) throw new AppNotReady();
            return client;
        } finally { connection.disconnect(); }
    }

    void enterPersonalToken() throws Exception {
        java.util.concurrent.CompletableFuture<String> entered = new java.util.concurrent.CompletableFuture<>();
        java.util.concurrent.atomic.AtomicReference<AlertDialog> shown = new java.util.concurrent.atomic.AtomicReference<>();
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed() || entered.isDone()) {
                entered.cancel(false);
                return;
            }
            android.widget.EditText input = new android.widget.EditText(activity);
            input.setSingleLine(true);
            input.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
            input.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
            input.setHint("github_pat_…");
            android.widget.FrameLayout field = new android.widget.FrameLayout(activity);
            int gap = Math.round(24 * activity.getResources().getDisplayMetrics().density);
            field.setPadding(gap, 0, gap, 0);
            field.addView(input);
            AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle(R.string.ota_personal_title)
                .setMessage(activity.getString(R.string.ota_personal_instructions, BuildConfig.PRIVATE_UPDATE_REPOSITORY))
                .setView(field)
                .setNegativeButton(android.R.string.cancel, (ignored, button) -> entered.cancel(false))
                .setNeutralButton(R.string.ota_personal_create, null)
                .setPositiveButton(R.string.ota_personal_connect, null)
                .setOnDismissListener(ignored -> { input.setText(""); entered.cancel(false); })
                .create();
            shown.set(dialog);
            dialog.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
            dialog.show();
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(button -> {
                String value = input.getText().toString().trim();
                if (!isFineGrainedToken(value)) {
                    input.setError(activity.getString(R.string.ota_personal_invalid));
                    return;
                }
                entered.complete(value);
                dialog.dismiss();
            });
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(button -> {
                String owner = BuildConfig.PRIVATE_UPDATE_REPOSITORY.split("/")[0];
                Uri url = Uri.parse("https://github.com/settings/personal-access-tokens/new").buildUpon()
                    .appendQueryParameter("name", "CodePath OTA").appendQueryParameter("target_name", owner)
                    .appendQueryParameter("expires_in", "90").appendQueryParameter("contents", "read").build();
                try { activity.startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                catch (android.content.ActivityNotFoundException ignored) {
                    android.widget.Toast.makeText(activity, R.string.ota_personal_no_browser, android.widget.Toast.LENGTH_SHORT).show();
                }
            });
        });
        String value;
        try { value = entered.get(10, java.util.concurrent.TimeUnit.MINUTES); }
        finally {
            entered.cancel(false);
            activity.runOnUiThread(() -> {
                AlertDialog dialog = shown.get();
                if (dialog != null && dialog.isShowing()) dialog.dismiss();
            });
        }
        connectToken(value);
    }

    private void connectToken(String value) throws Exception {
        HttpsURLConnection repository = authenticated(URI.create(apiRoot() + "/releases/latest"), "application/vnd.github+json", value);
        try {
            int response = repository.getResponseCode();
            if (response == 401 || response == 403 || response == 404) throw new AccessRequired();
            if (response != 200) throw new IllegalStateException("GitHub release lookup failed");
            if (new JSONObject(read(repository, 256 * 1024)).optJSONArray("assets") == null) {
                throw new IllegalStateException("GitHub release response missing assets");
            }
            saveToken(value);
        } finally { repository.disconnect(); }
    }

    static boolean isFineGrainedToken(String value) {
        return value != null && value.matches("github_pat_[A-Za-z0-9_]{20,200}");
    }

    String token() throws Exception {
        String stored = prefs().getString(KEY, "");
        if (stored.isEmpty()) return "";
        try {
            byte[] bytes = Base64.decode(stored, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, bytes, 0, 12));
            return new String(cipher.doFinal(bytes, 12, bytes.length - 12), StandardCharsets.UTF_8);
        } catch (Exception invalid) {
            prefs().edit().remove(KEY).apply();
            return "";
        }
    }

    private void saveToken(String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, secret());
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        output.write(cipher.getIV());
        output.write(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        prefs().edit().putString(KEY, Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)).apply();
    }

    private android.content.SharedPreferences prefs() {
        return activity.getSharedPreferences("private-ota", Context.MODE_PRIVATE);
    }

    private static SecretKey secret() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY)) return (SecretKey) store.getKey(KEY, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    private static JSONObject post(String url, String parameters) throws Exception {
        HttpsURLConnection connection = open(URI.create(url));
        try {
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            connection.setDoOutput(true);
            try (java.io.OutputStream body = connection.getOutputStream()) {
                body.write(parameters.getBytes(StandardCharsets.UTF_8));
            }
            if (connection.getResponseCode() != 200) throw new IllegalStateException("GitHub authorization failed");
            return new JSONObject(read(connection, 8192));
        } finally { connection.disconnect(); }
    }

    static HttpsURLConnection open(URI uri) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) uri.toURL().openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(15000);
        return connection;
    }

    static String read(HttpsURLConnection connection, int limit) throws Exception {
        try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            for (int count; (count = input.read(buffer)) != -1;) {
                if (output.size() + count > limit) throw new IllegalArgumentException("Update response too large");
                output.write(buffer, 0, count);
            }
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    Assets latest() throws Exception {
        String root = apiRoot();
        HttpsURLConnection connection = api(URI.create(root + "/releases/latest"), "application/vnd.github+json");
        try {
            int status = connection.getResponseCode();
            if (status == 401 || status == 403) throw new AccessRequired();
            if (status == 404) {
                HttpsURLConnection repo = api(URI.create(root), "application/vnd.github+json");
                try {
                    if (repo.getResponseCode() != 200) throw new AccessRequired();
                    return null;
                } finally { repo.disconnect(); }
            }
            if (status != 200) throw new IllegalStateException("GitHub release unavailable");
            JSONObject release = new JSONObject(read(connection, 256 * 1024));
            org.json.JSONArray files = release.getJSONArray("assets");
            URI manifest = null, apk = null;
            for (int index = 0; index < files.length(); index++) {
                JSONObject file = files.getJSONObject(index);
                if (!"uploaded".equals(file.optString("state"))) continue;
                long id = file.getLong("id");
                if (id <= 0) continue;
                URI uri = URI.create(root + "/releases/assets/" + id);
                if ("update.json".equals(file.getString("name"))) manifest = uri;
                if ("codepath.apk".equals(file.getString("name"))) apk = uri;
            }
            if (manifest == null || apk == null) throw new IllegalStateException("Release files missing");
            return new Assets(release.getString("tag_name"), manifest, apk);
        } finally { connection.disconnect(); }
    }

    HttpsURLConnection asset(URI uri) throws Exception {
        if (!uri.toString().matches(java.util.regex.Pattern.quote(apiRoot()) + "/releases/assets/[1-9][0-9]*")) {
            throw new IllegalArgumentException("Unexpected release asset URI");
        }
        HttpsURLConnection connection = api(uri, "application/octet-stream");
        boolean sourceOpen = false;
        try {
            int status = connection.getResponseCode();
            if (status == 401 || status == 403 || status == 404) throw new AccessRequired();
            if (status == 200) {
                sourceOpen = true;
                return connection;
            }
            String location = connection.getHeaderField("Location");
            if ((status != 302 && status != 307) || location == null) throw new IllegalStateException("Release asset unavailable");
            URI target = URI.create(location);
            if (!isAssetRedirect(target)) throw new IllegalStateException("Unsafe asset download location");
            HttpsURLConnection cdn = open(target);
            try {
                if (cdn.getResponseCode() == 200) return cdn;
                throw new IllegalStateException("Release download unavailable");
            } catch (Exception failure) {
                cdn.disconnect();
                throw failure;
            }
        } finally {
            if (!sourceOpen) connection.disconnect();
        }
    }

    static boolean isAssetRedirect(URI target) {
        return "https".equals(target.getScheme()) && target.getUserInfo() == null && target.getFragment() == null
            && (target.getPort() == -1 || target.getPort() == 443)
            && ("release-assets.githubusercontent.com".equalsIgnoreCase(target.getHost())
                || "objects.githubusercontent.com".equalsIgnoreCase(target.getHost()));
    }

    private HttpsURLConnection api(URI uri, String accept) throws Exception {
        String access = token();
        if (access.isEmpty()) throw new AccessRequired();
        return authenticated(uri, accept, access);
    }

    private static HttpsURLConnection authenticated(URI uri, String accept, String access) throws Exception {
        if (!"api.github.com".equals(uri.getHost()) || !"https".equals(uri.getScheme()) || uri.getUserInfo() != null) {
            throw new IllegalArgumentException("Invalid GitHub API endpoint");
        }
        HttpsURLConnection connection = open(uri);
        connection.setRequestProperty("Accept", accept);
        connection.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
        connection.setRequestProperty("Authorization", "Bearer " + access);
        return connection;
    }

    static final class AccessRequired extends Exception {}
    static final class AppNotReady extends Exception {}
    static final class Assets {
        final String tag;
        final URI manifest;
        final URI apk;
        Assets(String tag, URI manifest, URI apk) { this.tag = tag; this.manifest = manifest; this.apk = apk; }
    }

    private static String encode(String value) throws Exception { return URLEncoder.encode(value, "UTF-8"); }
}
