package dev.codepath.ai.preview;

import android.app.DownloadManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.URI;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Collections;
import java.util.Locale;
import java.util.TreeSet;
import java.util.function.IntConsumer;
import javax.net.ssl.HttpsURLConnection;

final class AndroidUpdates {
    private static final long MAX_APK_BYTES = 128L * 1024 * 1024;
    private final MainActivity activity;
    private final PrivateUpdates privateUpdates;
    private final DownloadManager downloads;
    private final SharedPreferences transferState;
    private boolean busy;
    private Release available;
    private File readyApk;

    AndroidUpdates(MainActivity activity, WebView webView) {
        this.activity = activity;
        privateUpdates = new PrivateUpdates(activity);
        downloads = activity.getSystemService(DownloadManager.class);
        transferState = activity.getSharedPreferences("codepath-update-transfer", 0);
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        String origin = BuildConfig.SHARED_SERVER_ORIGIN.isEmpty() ? AssetPolicy.ORIGIN : BuildConfig.SHARED_SERVER_ORIGIN;
        WebViewCompat.addWebMessageListener(webView, "CodePathUpdates", Collections.singleton(origin), (view, message, source, mainFrame, reply) -> {
            if (!mainFrame) return;
            String command = message.getData();
            boolean github = "authorize".equals(command) && PrivateUpdates.usesGitHubApp();
            boolean personal = "authorize-key".equals(command) || "authorize".equals(command) && !github;
            boolean stable = "check-stable".equals(command);
            boolean install = "install".equals(command);
            boolean poll = "transfer".equals(command);
            if (!stable && !"check".equals(command) && !install && !poll && !github && !personal) return;
            if ((github || personal) && !PrivateUpdates.configured()) return;
            if (busy) return;
            Transfer transfer = PrivateUpdates.configured() ? null : ongoingTransfer();
            if (transfer != null || poll) {
                if (transfer != null) showTransfer(transfer, install, reply);
                return;
            }
            if ("install".equals(command) && available != null && Build.VERSION.SDK_INT >= 26
                    && !activity.getPackageManager().canRequestPackageInstalls()) {
                try {
                    activity.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + activity.getPackageName())));
                    reply.postMessage("{\"status\":\"permission\"}");
                } catch (RuntimeException failure) {
                    reply.postMessage("{\"status\":\"error\"}");
                }
                return;
            }
            Release selected = available;
            if (install && readyApk != null && readyApk.isFile()) {
                try {
                    openInstaller(readyApk);
                    reply.postMessage("{\"status\":\"installer\"}");
                } catch (Exception failure) {
                    reply.postMessage("{\"status\":\"ready\"}");
                }
                return;
            }
            if (install && selected != null && !PrivateUpdates.configured()) {
                try { showTransfer(queue(selected), false, reply); }
                catch (Exception failure) { reply.postMessage("{\"status\":\"error\"}"); }
                return;
            }
            busy = true;
            new Thread(() -> {
                String status;
                Release release = null;
                File apk = null;
                try {
                    if (!"install".equals(command)) {
                        if (stable) {
                            release = checkPublicReleases(STABLE_FEED, true);
                            status = release == null ? "current" : "available";
                        } else if (BuildConfig.UPDATE_FEED.isEmpty()) {
                            status = "unconfigured";
                        } else {
                            if (github) privateUpdates.authorize();
                            if (personal) privateUpdates.enterPersonalToken();
                            release = check();
                            status = release == null ? "current" : "available";
                        }
                    } else {
                        if (selected == null) throw new IllegalStateException("No checked update");
                        apk = download(selected, progress -> activity.runOnUiThread(() -> {
                            if (activity.isFinishing() || activity.isDestroyed()) return;
                            try {
                                reply.postMessage(new JSONObject()
                                        .put("status", progress == 100 ? "verifying" : "downloading")
                                        .put("progress", progress).toString());
                            } catch (Exception ignored) { }
                        }));
                        status = "ready";
                    }
                } catch (PrivateUpdates.AppNotReady failure) {
                    status = "github-unavailable";
                } catch (PrivateUpdates.AccessRequired failure) {
                    status = github ? "invite-required" : personal ? "token-invalid"
                        : PrivateUpdates.usesGitHubApp() ? "authorization" : "token-required";
                } catch (java.util.concurrent.CancellationException | java.util.concurrent.TimeoutException failure) {
                    status = PrivateUpdates.usesGitHubApp() ? "authorization" : "token-required";
                } catch (Exception failure) {
                    status = github ? "github-retry" : "error";
                }
                String result = status;
                Release checked = release;
                File verified = apk;
                activity.runOnUiThread(() -> {
                    busy = false;
                    if (activity.isFinishing() || activity.isDestroyed()) return;
                    if (!"install".equals(command) || "authorization".equals(result) || "token-required".equals(result)) {
                        available = checked;
                        readyApk = null;
                    }
                    try {
                        if (verified != null) readyApk = verified;
                        JSONObject data = new JSONObject().put("status", result).put("github", PrivateUpdates.usesGitHubApp());
                        if (checked != null) data.put("version", checked.name).put("notes", checked.notes);
                        reply.postMessage(data.toString());
                    } catch (Exception failure) {
                        try { reply.postMessage("{\"status\":\"error\"}"); } catch (RuntimeException ignored) { }
                    }
                });
            }, "CodePath updates").start();
        });
    }

    private static final class Transfer {
        final long id;
        final Release release;
        Transfer(long id, Release release) { this.id = id; this.release = release; }
    }

    private Transfer ongoingTransfer() {
        String saved = transferState.getString("pending", "");
        if (saved.isEmpty()) return null;
        try {
            JSONObject data = new JSONObject(saved);
            int code = data.getInt("code");
            if (code > BuildConfig.VERSION_CODE) return new Transfer(data.getLong("id"), new Release(code,
                data.getString("name"), URI.create(data.getString("uri")), data.getLong("bytes"), data.getString("sha"), data.optJSONObject("notes")));
            downloads.remove(data.getLong("id"));
        } catch (Exception ignored) { }
        transferState.edit().remove("pending").apply();
        return null;
    }

    private Transfer queue(Release release) throws Exception {
        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(release.uri.toString()))
            .setTitle("CodePath " + release.name)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
            .setMimeType("application/vnd.android.package-archive");
        long id = downloads.enqueue(request);
        if (!transferState.edit().putString("pending", new JSONObject().put("id", id)
                .put("code", release.code).put("name", release.name).put("uri", release.uri)
                .put("bytes", release.bytes).put("sha", release.sha).put("notes", release.notes).toString()).commit()) {
            downloads.remove(id);
            throw new IllegalStateException("Cannot save update transfer");
        }
        return new Transfer(id, release);
    }

    private void showTransfer(Transfer transfer, boolean install, androidx.webkit.JavaScriptReplyProxy reply) {
        available = transfer.release;
        try (Cursor cursor = downloads.query(new DownloadManager.Query().setFilterById(transfer.id))) {
            int status = cursor != null && cursor.moveToFirst()
                ? cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) : DownloadManager.STATUS_FAILED;
            if (status == DownloadManager.STATUS_FAILED) {
                forgetTransfer(transfer);
                reply.postMessage(new JSONObject().put("status", "error").put("version", transfer.release.name).put("notes", transfer.release.notes).toString());
            } else if (status == DownloadManager.STATUS_SUCCESSFUL) {
                if (install) verifyDownloadedTransfer(transfer, reply);
                else reply.postMessage(new JSONObject().put("status", "ready").put("version", transfer.release.name).put("notes", transfer.release.notes).put("progress", 100).toString());
            } else {
                long bytes = Math.max(0, cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)));
                long total = Math.max(0, cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)));
                int percent = (int) (Math.min(bytes, transfer.release.bytes) * 100 / transfer.release.bytes);
                reply.postMessage(new JSONObject().put("status", "downloading").put("version", transfer.release.name).put("notes", transfer.release.notes)
                    .put("progress", Math.min(99, percent)).put("downloadedBytes", bytes).put("totalBytes", total > 0 ? total : transfer.release.bytes).toString());
            }
        } catch (Exception failure) { reply.postMessage("{\"status\":\"error\"}"); }
    }

    private void forgetTransfer(Transfer transfer) {
        transferState.edit().remove("pending").apply();
        downloads.remove(transfer.id);
    }

    private void verifyDownloadedTransfer(Transfer transfer, androidx.webkit.JavaScriptReplyProxy reply) throws Exception {
        if (!activity.getPackageManager().canRequestPackageInstalls()) {
            activity.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + activity.getPackageName())));
            reply.postMessage("{\"status\":\"permission\"}");
            return;
        }
        busy = true;
        reply.postMessage("{\"status\":\"verifying\",\"progress\":100}");
        new Thread(() -> {
            File verified = null;
            try (InputStream input = new ParcelFileDescriptor.AutoCloseInputStream(downloads.openDownloadedFile(transfer.id))) {
                verified = verify(input, transfer.release, ignored -> {});
            } catch (Exception failure) {
                forgetTransfer(transfer);
            }
            File apk = verified;
            activity.runOnUiThread(() -> {
                busy = false;
                if (activity.isFinishing() || activity.isDestroyed()) return;
                try {
                    if (apk != null && activity.hasWindowFocus()) {
                        openInstaller(apk);
                        reply.postMessage("{\"status\":\"installer\"}");
                    } else reply.postMessage(apk != null ? "{\"status\":\"ready\"}" : "{\"status\":\"error\"}");
                } catch (Exception failure) { reply.postMessage("{\"status\":\"ready\"}"); }
            });
        }, "CodePath update verification").start();
    }

    // The stable channel never uses a private token or the beta latest manifest.
    private static final URI STABLE_FEED = URI.create(
        "https://github.com/jdhrrjdfi-art/CodePath-Android-Updates/releases/latest/download/update.json");

    private Release check() throws Exception {
        if (BuildConfig.UPDATE_FEED.isEmpty()) return null;
        URI feed = new URI(BuildConfig.UPDATE_FEED);
        PrivateUpdates.Assets assets = PrivateUpdates.configured() ? privateUpdates.latest() : null;
        if (PrivateUpdates.configured() && assets == null) return null;
        if (assets == null && githubReleaseRoot(feed) != null) {
            try { return checkPublicReleases(feed, false); }
            catch (Exception unavailable) { /* The static latest manifest remains usable if the API is unavailable. */ }
        }
        return checkManifest(feed, feed, assets);
    }

    private Release checkPublicReleases(URI feed, boolean stable) throws Exception {
        String root = githubReleaseRoot(feed);
        TreeSet<Integer> candidates = new TreeSet<>(Collections.reverseOrder());
        for (int page = 1; ; page++) {
            URI list = URI.create("https://api.github.com/repos" + root + "?per_page=100&page=" + page);
            HttpsURLConnection connection = PrivateUpdates.open(list);
            connection.setRequestProperty("User-Agent", "CodePath-Android");
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            JSONArray catalog;
            try { catalog = new JSONArray(PrivateUpdates.read(connection, 2 * 1024 * 1024)); }
            finally { connection.disconnect(); }
            for (int i = 0; i < catalog.length(); i++) {
                JSONObject entry = catalog.getJSONObject(i);
                if (stable && (entry.optBoolean("prerelease") || !AndroidReleaseOrder.stableName(entry.optString("name")))) continue;
                int code = AndroidReleaseOrder.version(entry.optString("tag_name"));
                if (!entry.optBoolean("draft") && code > BuildConfig.VERSION_CODE && hasUpdateAssets(entry.optJSONArray("assets"))) {
                    candidates.add(code);
                }
            }
            if (catalog.length() < 100) break;
        }
        if (candidates.isEmpty()) return null;
        for (int code : candidates) {
            URI manifest = feed.resolve(root + "/download/android-" + code + "/update.json");
            try {
                Release release = checkManifest(feed, manifest, null);
                if (release != null && release.code == code && (!stable || AndroidReleaseOrder.stableName(release.name))) return release;
            } catch (Exception invalid) { /* Try the next complete release. */ }
        }
        throw new IllegalArgumentException("No readable update manifest");
    }

    private static boolean hasUpdateAssets(JSONArray assets) {
        if (assets == null) return false;
        boolean manifest = false, apk = false;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.optJSONObject(i);
            if (asset == null || !"uploaded".equals(asset.optString("state"))) continue;
            String name = asset.optString("name");
            if ("update.json".equals(name)) manifest = true;
            if ("codepath.apk".equals(name)) apk = true;
        }
        return manifest && apk;
    }

    private Release checkManifest(URI feed, URI manifestUrl, PrivateUpdates.Assets assets) throws Exception {
        HttpsURLConnection connection = assets == null ? connect(manifestUrl) : privateUpdates.asset(assets.manifest);
        JSONObject manifest;
        try { manifest = new JSONObject(PrivateUpdates.read(connection, 16 * 1024)); }
        finally { connection.disconnect(); }
        if (manifest.getInt("schema") != 1 || !BuildConfig.APPLICATION_ID.equals(manifest.getString("applicationId"))) throw new IllegalArgumentException("Invalid update feed");
        int code = manifest.getInt("versionCode");
        if (code < 1) throw new IllegalArgumentException("Invalid version code");
        if (code <= BuildConfig.VERSION_CODE) return null;
        String name = manifest.getString("versionName");
        URI apk = manifestUrl.resolve(manifest.getString("apk"));
        String githubRoot = githubReleaseRoot(feed);
        if (githubRoot != null && !apk.getRawPath().equals(githubRoot + "/download/android-" + code + "/codepath.apk")) {
            throw new IllegalArgumentException("APK must be pinned to its GitHub release");
        }
        long bytes = manifest.getLong("bytes");
        String sha = manifest.getString("sha256");
        if (!name.matches("[A-Za-z0-9_. -]{1,64}") || !validHttps(apk) || !feed.getHost().equalsIgnoreCase(apk.getHost())
                || port(feed) != port(apk) || bytes < 1 || bytes > MAX_APK_BYTES || !sha.matches("[0-9a-f]{64}")) {
            throw new IllegalArgumentException("Invalid update package");
        }
        if (assets != null && !assets.tag.equals("android-" + code)) throw new IllegalArgumentException("Release tag does not match");
        return new Release(code, name, assets == null ? apk : assets.apk, bytes, sha, manifest.optJSONObject("notes"));
    }

    private File download(Release release, IntConsumer onProgress) throws Exception {
        HttpsURLConnection connection = "github.com".equalsIgnoreCase(release.uri.getHost())
            ? connect(release.uri) : privateUpdates.asset(release.uri);
        try (InputStream input = connection.getInputStream()) { return verify(input, release, onProgress); }
        finally { connection.disconnect(); }
    }

    private File verify(InputStream input, Release release, IntConsumer onProgress) throws Exception {
        File directory = new File(activity.getCacheDir(), "updates");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IllegalStateException("Cannot prepare update cache");
        File target = new File(directory, "codepath-update.apk");
        boolean verified = false;
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long received = 0;
            int reported = 0;
            try (FileOutputStream output = new FileOutputStream(target)) {
                byte[] buffer = new byte[64 * 1024];
                for (int count; (count = input.read(buffer)) != -1;) {
                    received += count;
                    if (received > release.bytes) throw new IllegalArgumentException("Unexpected APK size");
                    digest.update(buffer, 0, count);
                    output.write(buffer, 0, count);
                    int percent = (int) (received * 100 / release.bytes);
                    if (percent < 100 && percent >= reported + 4) {
                        reported = percent;
                        onProgress.accept(percent);
                    }
                }
            }
            if (received == release.bytes) onProgress.accept(100);
            StringBuilder sha = new StringBuilder();
            for (byte value : digest.digest()) sha.append(String.format(Locale.ROOT, "%02x", value & 255));
            if (received != release.bytes || !release.sha.contentEquals(sha)) throw new IllegalArgumentException("Invalid APK digest");
            PackageManager packages = activity.getPackageManager();
            int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
            PackageInfo archive = packages.getPackageArchiveInfo(target.getPath(), flags);
            PackageInfo current = packages.getPackageInfo(activity.getPackageName(), flags);
            if (archive == null || !current.packageName.equals(archive.packageName)
                    || (Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode) != release.code
                    || !sameSigners(current, archive)) throw new IllegalArgumentException("APK identity does not match");
            verified = true;
            return target;
        } finally {
            if (!verified) target.delete();
        }
    }

    private static boolean sameSigners(PackageInfo current, PackageInfo archive) {
        if (Build.VERSION.SDK_INT < 28) return current.signatures != null && Arrays.equals(current.signatures, archive.signatures);
        return current.signingInfo != null && archive.signingInfo != null
                && Arrays.equals(current.signingInfo.getApkContentsSigners(), archive.signingInfo.getApkContentsSigners());
    }

    private void openInstaller(File apk) {
        Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", apk);
        Intent install = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                .putExtra(Intent.EXTRA_RETURN_RESULT, true)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        activity.startActivityForResult(install, MainActivity.UPDATE_INSTALL_REQUEST);
    }

    private static HttpsURLConnection connect(URI uri) throws Exception {
        if (!validHttps(uri)) throw new IllegalArgumentException("Updates require HTTPS");
        String stableRoot = githubReleaseRoot(STABLE_FEED);
        String githubRoot = uri.getPath().startsWith(stableRoot + "/download/") ? stableRoot
            : githubReleaseRoot(URI.create(BuildConfig.UPDATE_FEED));
        URI current = uri;
        for (int step = 0; step < 4; step++) {
            HttpsURLConnection connection = (HttpsURLConnection) current.toURL().openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(15000);
            boolean ok = false;
            try {
                int status = connection.getResponseCode();
                if (status == 200) {
                    ok = true;
                    return connection;
                }
                String location = connection.getHeaderField("Location");
                if (status < 300 || status > 399 || location == null) throw new IllegalStateException("Update server unavailable");
                URI next = current.resolve(location);
                if (!allowsReleaseRedirect(githubRoot, current, next)) throw new IllegalStateException("Unapproved update redirect");
                current = next;
            } finally {
                if (!ok) connection.disconnect();
            }
        }
        throw new IllegalStateException("Too many update redirects");
    }

    static String githubReleaseRoot(URI feed) {
        if (!validHttps(feed) || !"github.com".equalsIgnoreCase(feed.getHost()) || port(feed) != 443) return null;
        String path = feed.getPath();
        if (!path.matches("/[A-Za-z0-9-]+/[A-Za-z0-9_.-]+/releases/latest/download/update\\.json")) return null;
        return path.substring(0, path.indexOf("/latest/"));
    }

    static boolean allowsReleaseRedirect(String githubRoot, URI from, URI next) {
        if (githubRoot == null || !"github.com".equalsIgnoreCase(from.getHost()) || !validHttps(next) || port(next) != 443) return false;
        if ("github.com".equalsIgnoreCase(next.getHost())) return next.getRawPath().matches(java.util.regex.Pattern.quote(githubRoot) + "/download/android-[0-9]+/(update\\.json|codepath\\.apk)");
        return "release-assets.githubusercontent.com".equalsIgnoreCase(next.getHost())
                || "objects.githubusercontent.com".equalsIgnoreCase(next.getHost());
    }

    private static boolean validHttps(URI uri) {
        return "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null && uri.getFragment() == null;
    }

    private static int port(URI uri) { return uri.getPort() < 0 ? 443 : uri.getPort(); }

    private static final class Release {
        final int code;
        final String name;
        final URI uri;
        final long bytes;
        final String sha;
        final JSONObject notes;

        Release(int code, String name, URI uri, long bytes, String sha, JSONObject notes) {
            this.code = code;
            this.name = name;
            this.uri = uri;
            this.bytes = bytes;
            this.sha = sha;
            this.notes = notes;
        }
    }
}
