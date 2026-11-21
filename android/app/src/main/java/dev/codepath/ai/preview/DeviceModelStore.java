package dev.codepath.ai.preview;

import android.app.ActivityManager;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Network;
import android.os.StatFs;
import android.os.SystemClock;
import android.system.Os;
import android.system.StructStat;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;

/** Private, hash-pinned model files downloaded by an explicit user action. */
public final class DeviceModelStore {
    public interface Updates { void send(String state, String json); }
    static final int JOB_ID = 3061701;
    private static final String REQUESTED = "requested-download";
    private static final String TRANSFER_ERROR = "download-error";
    private static DeviceModelStore instance;
    static synchronized DeviceModelStore shared(Context context) {
        if (instance == null) instance = new DeviceModelStore(context);
        return instance;
    }
    private final Context context;
    private final SharedPreferences preferences;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile AtomicBoolean stopCurrent = new AtomicBoolean(true);
    private long downloadGeneration;
    private volatile Future<?> download;
    private volatile String downloadingId;
    private volatile long downloadedBytes;
    private volatile String transferState = "downloading";
    private Updates observer;
    private final java.util.Map<String, VerifiedModel> verifiedModels = new java.util.HashMap<>();
    private static final class VerifiedModel {
        final StructStat stat;
        final long modified;
        final String digest;
        final boolean valid;
        VerifiedModel(StructStat stat, long modified, String digest, boolean valid) {
            this.stat = stat; this.modified = modified; this.digest = digest; this.valid = valid;
        }
        boolean matches(StructStat current, long time, String expected) {
            return modified == time && digest.equals(expected) && stat.st_dev == current.st_dev
                && stat.st_ino == current.st_ino && stat.st_size == current.st_size
                && stat.st_ctime == current.st_ctime;
        }
    }

    private synchronized boolean verifiedModel(JSONObject model, File file) throws Exception {
        String id = model.getString("id"), expected = model.getString("sha256");
        if (!file.isFile() || file.length() != model.getLong("bytes")) {
            verifiedModels.remove(id);
            return false;
        }
        StructStat before = Os.stat(file.getPath());
        long modified = file.lastModified();
        VerifiedModel cached = verifiedModels.get(id);
        if (cached != null && cached.matches(before, modified, expected)) return cached.valid;
        boolean valid = DeviceModelPolicy.validModelFile(before.st_size, model.getLong("bytes"), sha256(file), expected);
        VerifiedModel check = new VerifiedModel(before, modified, expected, valid);
        if (!check.matches(Os.stat(file.getPath()), file.lastModified(), expected)) {
            verifiedModels.remove(id);
            return false;
        }
        verifiedModels.put(id, check);
        return valid;
    }

    private DeviceModelStore(Context context) {
        this.context = context.getApplicationContext();
        this.preferences = this.context.getSharedPreferences("device_models", Context.MODE_PRIVATE);
    }

    public synchronized JSONObject catalog() throws Exception {
        JSONObject manifest;
        try (InputStream input = context.getAssets().open("ai/models.json")) {
            byte[] bytes = new byte[65536]; int count; java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
            while ((count = input.read(bytes)) != -1) output.write(bytes, 0, count);
            manifest = new JSONObject(output.toString("UTF-8"));
        }
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        ActivityManager manager = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        manager.getMemoryInfo(memory);
        File directory = modelDirectory();
        if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("Model storage unavailable");
        StatFs storage = new StatFs(directory.getAbsolutePath());
        long available = storage.getAvailableBytes();
        String selected = preferences.getString("selected", "");
        String requested = requested();
        JSONArray source = manifest.getJSONArray("models"), models = new JSONArray();
        for (int index = 0; index < source.length(); index++) {
            JSONObject item = source.getJSONObject(index);
            long size = item.getLong("bytes");
            File model = modelFile(item.getString("id"));
            boolean valid = verifiedModel(item, model);
            JSONObject entry = new JSONObject();
            entry.put("id", item.getString("id")); entry.put("title", item.getString("title"));
            entry.put("family", item.getString("family")); entry.put("bytes", size);
            entry.put("source", "https://huggingface.co/" + item.getString("repository") + "/tree/" + item.getString("revision"));
            entry.put("license", item.getString("license")); entry.put("quality", item.getString("quality"));
            entry.put("installed", valid); entry.put("corrupt", model.isFile() && !valid); entry.put("selected", valid && item.getString("id").equals(selected));
            entry.put("eligible", DeviceModelPolicy.visibleOnDevice(memory.totalMem, item.getLong("minRamBytes")) && available >= item.getLong("minAvailableBytes"));
            entry.put("totalRamBytes", memory.totalMem); entry.put("availableStorageBytes", available);
            entry.put("minimumRamBytes", item.getLong("minRamBytes")); entry.put("minimumAvailableBytes", item.getLong("minAvailableBytes"));
            long partialBytes = partialFile(item.getString("id")).isFile() ? partialFile(item.getString("id")).length() : 0;
            entry.put("downloadState", item.getString("id").equals(requested) ? transferState : valid ? "installed" : partialBytes > 0 ? "paused" : "not-installed");
            entry.put("downloadedBytes", item.getString("id").equals(downloadingId) && !stopCurrent.get() ? downloadedBytes : partialBytes);
            models.put(entry);
        }
        JSONObject result = new JSONObject();
        result.put("models", models); result.put("selectedModelId", selected); result.put("downloadActive", !requested.isEmpty());
        result.put("downloadModelId", requested.isEmpty() ? JSONObject.NULL : requested);
        result.put("downloadError", preferences.getString(TRANSFER_ERROR, ""));
        return result;
    }

    public synchronized void select(String id) throws Exception {
        JSONObject model = find(id);
        File file = modelFile(id);
        if (!verifiedModel(model, file)) throw new IllegalStateException("Сначала полностью загрузи и проверь модель");
        preferences.edit().putString("selected", id).apply();
    }

    public synchronized void remove(String id) throws Exception {
        find(id);
        if (id.equals(requested())) throw new IllegalStateException("Сначала приостанови загрузку");
        boolean selected = id.equals(preferences.getString("selected", ""));
        File target = modelFile(id), partial = partialFile(id);
        if (target.exists() && !target.delete()) throw new IllegalStateException("Не удалось удалить файл модели");
        if (partial.exists() && !partial.delete()) throw new IllegalStateException("Не удалось удалить незавершённый файл");
        verifiedModels.remove(id);
        if (selected) preferences.edit().remove("selected").apply();
    }

    public synchronized void start(String id, Updates updates) throws Exception {
        if (!requested().isEmpty()) throw new IllegalStateException("Сначала заверши или приостанови текущую загрузку");
        JSONObject model = find(id);
        File existing = modelFile(id);
        if (existing.isFile() && !verifiedModel(model, existing)) {
            throw new IllegalStateException("Файл этой модели повреждён. Удали его вручную в настройках и загрузи снова.");
        }
        if (existing.isFile()) throw new IllegalStateException("Эта модель уже загружена");
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        ((ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(memory);
        if (!DeviceModelPolicy.visibleOnDevice(memory.totalMem, model.getLong("minRamBytes"))) throw new IllegalStateException("Эта модель скрыта на устройстве с недостатком памяти");
        StatFs storage = new StatFs(modelDirectory().getAbsolutePath());
        if (storage.getAvailableBytes() < Math.max(model.getLong("minAvailableBytes"), model.getLong("bytes") - partialFile(id).length())) throw new IllegalStateException("Освободи место на телефоне и повтори загрузку");
        String url = DeviceModelPolicy.pinnedDownloadUrl(model.getString("repository"), model.getString("revision"), model.getString("filename"));
        if (url == null) throw new IllegalStateException("Некорректный источник модели");
        if (!preferences.edit().putString(REQUESTED, id).remove(TRANSFER_ERROR).commit()) throw new IllegalStateException("Не удалось сохранить очередь загрузки");
        observer = updates;
        transferState = "downloading";
        if (!restore()) {
            preferences.edit().remove(REQUESTED).commit();
            observer = null;
            throw new IllegalStateException("Android не поставил загрузку в очередь");
        }
    }

    private String requested() { return preferences.getString(REQUESTED, ""); }
    private JobScheduler scheduler() { return context.getSystemService(JobScheduler.class); }

    synchronized boolean restore() {
        if (requested().isEmpty() || scheduler().getPendingJob(JOB_ID) != null) return true;
        JobInfo job = new JobInfo.Builder(JOB_ID, new ComponentName(context, ModelTransferJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPersisted(true)
            .setBackoffCriteria(30_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
            .build();
        return scheduler().schedule(job) == JobScheduler.RESULT_SUCCESS;
    }

    synchronized boolean executeScheduled(Network network, java.util.function.Consumer<Boolean> complete) {
        String id = requested();
        if (id.isEmpty() || download != null) return false;
        AtomicBoolean stopToken = new AtomicBoolean(false);
        stopCurrent = stopToken; downloadingId = id; downloadedBytes = partialFile(id).length();
        long generation = ++downloadGeneration;
        download = worker.submit(() -> {
            boolean retry = false;
            try {
                JSONObject model = find(id);
                String url = DeviceModelPolicy.pinnedDownloadUrl(model.getString("repository"), model.getString("revision"), model.getString("filename"));
                if (url == null) throw new IllegalStateException("Некорректный источник модели");
                download(model, url, network, stopToken, generation);
            } catch (Exception failure) {
                retry = failure instanceof IOException;
                synchronized (this) {
                    if (generation == downloadGeneration && !retry && !stopToken.get()) {
                        preferences.edit().remove(REQUESTED).putString(TRANSFER_ERROR, failure.getMessage()).commit();
                        notifyObserver("failed", error(id, failure.getMessage()));
                        observer = null;
                    }
                }
            } finally {
                synchronized (this) {
                    if (generation != downloadGeneration) return;
                    downloadingId = null;
                    download = null;
                    transferState = "downloading";
                    complete.accept(retry && !requested().isEmpty());
                }
            }
        });
        return true;
    }

    public synchronized void pause() {
        preferences.edit().remove(REQUESTED).commit();
        observer = null;
        stopWork();
        scheduler().cancel(JOB_ID);
    }

    synchronized boolean stopWork() {
        stopCurrent.set(true);
        Future<?> task = download;
        if (task != null) task.cancel(true);
        download = null; downloadingId = null; downloadGeneration++;
        transferState = "downloading";
        return !requested().isEmpty();
    }

    synchronized void detach(Updates updates) { if (observer == updates) observer = null; }
    private synchronized void notifyObserver(String state, String payload) { if (observer != null) observer.send(state, payload); }

    private void download(JSONObject model, String initialUrl, Network network, AtomicBoolean stopToken, long generation) throws Exception {
        String id = model.optString("id"); File partial = partialFile(id);
        long expected = model.getLong("bytes"), offset = partial.isFile() ? partial.length() : 0;
        File target = modelFile(id);
        if (target.isFile()) {
            if (!verifiedModel(model, target)) {
                throw new IllegalStateException("Файл модели не прошёл проверку");
            }
            finishTransfer(id, expected, stopToken, generation, null, target);
            return;
        }
        if (offset != expected || !DeviceModelPolicy.validModelFile(offset, expected, sha256(partial), model.getString("sha256"))) {
            if (offset >= expected) offset = 0;
            HttpURLConnection connection = open(initialUrl, offset, network);
            int status = connection.getResponseCode();
            if (status == 200 && offset > 0) { offset = 0; downloadedBytes = 0; }
            if (status == 429 || status >= 500) { connection.disconnect(); throw new IOException("Сервер модели временно недоступен"); }
            if (status != 200 && !(status == 206 && offset > 0)) {
                connection.disconnect();
                throw new IllegalStateException("Сервер модели вернул HTTP " + status);
            }
            if (status == 206 && offset > 0) {
                String range = connection.getHeaderField("Content-Range");
                if (!("bytes " + offset + "-" + (expected - 1) + "/" + expected).equals(range)) {
                    connection.disconnect();
                    throw new IllegalStateException("Сервер вернул неверный диапазон файла");
                }
            }
            long expectedResponse = expected - offset;
            long declared = connection.getContentLengthLong();
            if (declared >= 0 && declared != expectedResponse) { connection.disconnect(); throw new IllegalStateException("Размер ответа сервера не совпал с каталогом"); }
            try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(partial, offset > 0)) {
                byte[] buffer = new byte[65536]; int count;
                long received = offset, lastReport = offset, lastReportAt = SystemClock.elapsedRealtime();
                while ((count = input.read(buffer)) != -1) {
                    if (stopToken.get() || Thread.currentThread().isInterrupted()) return;
                    if (received + count > expected) throw new IllegalStateException("Файл больше заявленного размера");
                    output.write(buffer, 0, count); received += count; downloadedBytes = received;
                    long now = SystemClock.elapsedRealtime();
                    if (received == expected || (received - lastReport >= 1048576 && now - lastReportAt >= 125)) {
                        if (!stopToken.get()) notifyObserver("downloading", progress(id, downloadedBytes, expected));
                        lastReport = received; lastReportAt = now;
                    }
                }
                output.getFD().sync();
            } finally { connection.disconnect(); }
        }
        if (stopToken.get() || Thread.currentThread().isInterrupted()) return;
        transferState = "verifying";
        notifyObserver("verifying", progress(id, expected, expected));
        if (partial.length() < expected) throw new IOException("Файл получен не полностью");
        if (!DeviceModelPolicy.validModelFile(partial.length(), expected, sha256(partial), model.getString("sha256"))) {
            throw new IllegalStateException("Контрольная сумма не совпала. Повтори загрузку, чтобы получить файл заново.");
        }
        finishTransfer(id, expected, stopToken, generation, partial, target);
    }

    private synchronized void finishTransfer(String id, long expected, AtomicBoolean stopped, long generation, File partial, File target) throws Exception {
        if (generation != downloadGeneration || stopped.get()) return;
        if (partial != null) {
            if (!partial.renameTo(target)) throw new IllegalStateException("Не удалось сохранить проверенную модель");
            String digest = find(id).getString("sha256");
            verifiedModels.put(id, new VerifiedModel(Os.stat(target.getPath()), target.lastModified(), digest, true));
        }
        preferences.edit().remove(REQUESTED).remove(TRANSFER_ERROR).putString("selected", id).commit();
        notifyObserver("installed", progress(id, expected, expected));
        observer = null;
    }

    private HttpURLConnection open(String initial, long offset, Network network) throws Exception {
        String address = initial;
        for (int redirects = 0; redirects <= 5; redirects++) {
            URL url = new URL(address);
            if (!"https".equalsIgnoreCase(url.getProtocol())) throw new IllegalStateException("Требуется защищённая загрузка HTTPS");
            HttpURLConnection connection = (HttpURLConnection) (network == null ? url.openConnection() : network.openConnection(url));
            connection.setInstanceFollowRedirects(false); connection.setConnectTimeout(20000); connection.setReadTimeout(30000);
            connection.setRequestProperty("User-Agent", "CodePath-Android/1");
            if (offset > 0) connection.setRequestProperty("Range", "bytes=" + offset + "-");
            int status = connection.getResponseCode();
            if (status >= 300 && status < 400) {
                String next = connection.getHeaderField("Location"); connection.disconnect();
                if (next == null || !DeviceModelPolicy.allowedRedirect(next)) throw new IllegalStateException("Источник перенаправил загрузку на неподдерживаемый адрес");
                address = next; continue;
            }
            return connection;
        }
        throw new IllegalStateException("Слишком много перенаправлений");
    }

    private JSONObject find(String id) throws Exception {
        if (id == null || !id.matches("[a-z0-9]+(?:[.-][a-z0-9]+)*") || id.length() > 64) throw new IllegalArgumentException("Неизвестная модель");
        try (InputStream input = context.getAssets().open("ai/models.json")) {
            java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream(); byte[] buffer = new byte[8192]; int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            JSONArray items = new JSONObject(output.toString("UTF-8")).getJSONArray("models");
            for (int index = 0; index < items.length(); index++) if (id.equals(items.getJSONObject(index).optString("id"))) return items.getJSONObject(index);
        }
        throw new IllegalArgumentException("Неизвестная модель");
    }
    private File modelDirectory() { return new File(context.getNoBackupFilesDir(), "models"); }
    public synchronized File selectedFile() throws Exception {
        String id = preferences.getString("selected", "");
        if (id.isEmpty()) return null;
        File file = modelFile(id);
        return verifiedModel(find(id), file) ? file : null;
    }
    public String selectedId() { return preferences.getString("selected", ""); }
    private File modelFile(String id) { return new File(modelDirectory(), id + ".gguf"); }
    private File partialFile(String id) { return new File(modelDirectory(), id + ".part"); }
    private static String sha256(File file) throws Exception { MessageDigest digest = MessageDigest.getInstance("SHA-256"); try (InputStream input = new FileInputStream(file)) { byte[] buffer = new byte[65536]; int count; while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count); } StringBuilder result = new StringBuilder(); for (byte value : digest.digest()) result.append(String.format(Locale.ROOT, "%02x", value & 255)); return result.toString(); }
    private static String progress(String id, long received, long total) throws Exception { return new JSONObject().put("modelId", id).put("downloadedBytes", received).put("totalBytes", total).toString(); }
    private static String error(String id, String message) { return "{\"modelId\":" + JSONObject.quote(id) + ",\"error\":" + JSONObject.quote(message == null ? "Загрузка не завершилась" : message) + "}"; }
}
