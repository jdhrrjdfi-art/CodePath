package dev.codepath.ai.preview;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.JavaScriptReplyProxy;
import org.json.JSONObject;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** User-mediated JSON import/export for the packaged Android WebView. */
public final class AndroidFileBridge {
    private static final int MAX_JSON_BYTES = 2_000_000;
    private final ComponentActivity activity;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();
    private ActivityResultLauncher<Intent> openDocument;
    private ActivityResultLauncher<String> createDocument;
    private ValueCallback<Uri[]> pendingFile;
    private String pendingJson;
    private String pendingId;
    private JavaScriptReplyProxy pendingReply;

    public AndroidFileBridge(ComponentActivity activity) {
        this.activity = activity;
        openDocument = activity.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            ValueCallback<Uri[]> callback = pendingFile;
            pendingFile = null;
            if (callback == null) return;
            Uri uri = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
            callback.onReceiveValue(uri != null && "content".equals(uri.getScheme()) ? new Uri[]{uri} : null);
        });
        createDocument = activity.registerForActivityResult(new ActivityResultContracts.CreateDocument("application/json"), uri -> writeDocument(uri));
    }

    public boolean openJson(ValueCallback<Uri[]> callback) {
        if (pendingFile != null) pendingFile.onReceiveValue(null);
        pendingFile = callback;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        openDocument.launch(intent);
        return true;
    }

    public void saveJson(String id, String name, String json, JavaScriptReplyProxy reply) {
        if (id == null || !id.matches("[a-zA-Z0-9-]{1,64}") || json == null || json.getBytes(StandardCharsets.UTF_8).length > MAX_JSON_BYTES) {
            post(reply, id, "error", "Файл истории слишком большой или некорректный");
            activity.runOnUiThread(() -> Toast.makeText(activity, "Файл истории слишком большой или некорректный", Toast.LENGTH_SHORT).show());
            return;
        }
        String safeName = name == null ? "codepath-data.json" : name.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!safeName.toLowerCase(java.util.Locale.ROOT).endsWith(".json")) safeName += ".json";
        final String suggestedName = safeName;
        activity.runOnUiThread(() -> {
            if (pendingJson != null) {
                post(reply, id, "error", "Дождись завершения сохранения файла");
                Toast.makeText(activity, "Дождись завершения сохранения файла", Toast.LENGTH_SHORT).show();
                return;
            }
            pendingJson = json;
            pendingId = id;
            pendingReply = reply;
            createDocument.launch(suggestedName);
        });
    }

    private void writeDocument(Uri uri) {
        String json = pendingJson;
        String id = pendingId;
        JavaScriptReplyProxy reply = pendingReply;
        pendingJson = null;
        pendingId = null;
        pendingReply = null;
        if (json == null) return;
        if (uri == null) { post(reply, id, "cancelled", ""); return; }
        writer.execute(() -> {
            boolean success = false;
            try (OutputStream stream = activity.getContentResolver().openOutputStream(uri, "wt")) {
                if (stream == null) throw new IllegalStateException("Storage provider did not open the file");
                stream.write(json.getBytes(StandardCharsets.UTF_8));
                success = true;
            } catch (Exception ignored) { }
            boolean saved = success;
            activity.runOnUiThread(() -> {
                Toast.makeText(activity, saved ? "Файл CodePath сохранён" : "Не удалось сохранить файл", Toast.LENGTH_SHORT).show();
                post(reply, id, saved ? "saved" : "error", saved ? "" : "Не удалось сохранить файл");
            });
        });
    }

    private static void post(JavaScriptReplyProxy reply, String id, String state, String error) {
        if (reply == null || id == null) return;
        try {
            JSONObject message = new JSONObject().put("id", id).put("state", state);
            if (!error.isEmpty()) message.put("error", error);
            reply.postMessage(message.toString());
        } catch (Exception ignored) { }
    }

    public void close() {
        if (pendingFile != null) pendingFile.onReceiveValue(null);
        pendingFile = null;
        pendingJson = null;
        pendingId = null;
        pendingReply = null;
        writer.shutdown();
    }
}
