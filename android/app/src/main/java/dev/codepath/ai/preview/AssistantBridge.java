package dev.codepath.ai.preview;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;
import android.os.ParcelFileDescriptor;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class AssistantBridge {
    private final Context context;
    private final AndroidFileBridge files;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService preparation = Executors.newSingleThreadExecutor();
    private final DeviceModelStore models;
    private volatile DeviceModelStore.Updates downloadObserver;
    private String activeId;
    private JavaScriptReplyProxy reply;
    private ServiceConnection connection;
    private Messenger service;
    private boolean closed;
    private final Runnable timeout = () -> finish("error", "Модель не ответила вовремя. Попробуй ещё раз.");
    private final Messenger receiver = new Messenger(new Handler(Looper.getMainLooper(), message -> {
        Bundle data = message.getData();
        if (!data.getString("id", "").equals(activeId)) return true;
        String state = data.getString("state", "error");
        if (state.equals("complete") || state.equals("error")) finish(state, data.getString("text", ""));
        else emit(state, "", data.getInt("progress", -1));
        return true;
    }));
    public AssistantBridge(Context context, WebView webView, AndroidFileBridge files) {
        this.context = context;
        this.files = files;
        this.models = DeviceModelStore.shared(context);
        this.models.restore();
        if (BuildConfig.DEVICE_AI) preparation.execute(models::restore);
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        java.util.Set<String> allowedOrigins = new java.util.HashSet<>();
        allowedOrigins.add(AssetPolicy.ORIGIN);
        if (!BuildConfig.SHARED_SERVER_ORIGIN.isEmpty()) allowedOrigins.add(BuildConfig.SHARED_SERVER_ORIGIN);
        WebViewCompat.addWebMessageListener(webView, "CodePathDeviceAssistant", allowedOrigins, (view, message, origin, mainFrame, proxy) -> {
            if (closed || !AssistantPolicy.trustedFrame(origin.toString(), mainFrame, BuildConfig.SHARED_SERVER_ORIGIN)) return;
            String raw = message.getData();
            if (raw == null || raw.length() > 4_100_000) return;
            try {
                JSONObject data = new JSONObject(raw);
                String id = data.optString("id", "");
                String action = data.optString("action", "");
                if (action.equals("save-json")) {
                    files.saveJson(id, data.optString("name", "codepath-data.json"), data.optString("json", ""), proxy);
                    return;
                }
                if (!BuildConfig.EMBEDDED_AI && !BuildConfig.DEVICE_AI) return;
                if (BuildConfig.DEVICE_AI && !action.equals("ask") && !action.equals("cancel")) {
                    manageModels(id, action, data.optString("modelId", ""), proxy);
                    return;
                }
                if (action.equals("cancel")) { if (id.equals(activeId)) finish("cancelled", ""); return; }
                String question = data.optString("question", ""), lesson = data.optString("context", "");
                if (!action.equals("ask") || !AssistantPolicy.validRequest(id, question, lesson, data.optBoolean("consent", false))) return;
                if (activeId != null) { proxy.postMessage(new JSONObject().put("id", id).put("state", "error").put("error", "Модель уже выполняет другой запрос.").toString()); return; }
                int budget = data.optBoolean("lesson", false) ? (data.optBoolean("tasksOnly", false) ? 384 : 640) : 192;
                activeId = id; reply = proxy; emit("preparing", ""); main.postDelayed(timeout, budget == 640 ? 185000 : budget == 384 ? 120000 : 90000);
                preparation.execute(() -> {
                    try {
                        File model = BuildConfig.DEVICE_AI ? models.selectedFile() : CompactModel.verifiedFile(context);
                        if (model == null) throw new IllegalStateException("Сначала скачай и выбери локальную модель в настройках ИИ");
                        main.post(() -> { if (id.equals(activeId) && !closed) bind(id, question, lesson, model, budget); });
                    } catch (Exception unavailable) { main.post(() -> { if (id.equals(activeId)) finish("error", BuildConfig.DEVICE_AI ? "Сначала загрузи и выбери модель в настройках ИИ. Если она уже выбрана, проверь свободную память." : "Встроенные веса не прошли проверку или не хватает места. Подготовленные уроки доступны."); }); }
                });
            } catch (Exception invalid) { }
        });
    }
    private void manageModels(String id, String action, String modelId, JavaScriptReplyProxy proxy) {
        if (!id.matches("[a-zA-Z0-9-]{1,64}")) return;
        preparation.execute(() -> {
            try {
                switch (action) {
                    case "catalog": postLater(proxy, id, "catalog", models.catalog().toString()); break;
                    case "select": models.select(modelId); postLater(proxy, id, "selected", new org.json.JSONObject().put("modelId", modelId).toString()); break;
                    case "remove": models.remove(modelId); postLater(proxy, id, "removed", new org.json.JSONObject().put("modelId", modelId).toString()); break;
                    case "pause": models.pause(); postLater(proxy, id, "paused", "{}"); break;
                    case "download":
                        DeviceModelStore.Updates observer = (state, detail) -> main.post(() -> { if (!closed) post(proxy, id, state, detail); });
                        models.start(modelId, observer);
                        downloadObserver = observer;
                        if (closed) models.detach(observer);
                        postLater(proxy, id, "preparing-download", new org.json.JSONObject().put("modelId", modelId).toString());
                        break;
                    default: postLater(proxy, id, "error", new org.json.JSONObject().put("error", "Неизвестное действие с моделью").toString());
                }
            } catch (Exception failure) {
                String message = failure.getMessage() == null ? "Не удалось выполнить действие с моделью" : failure.getMessage();
                try { postLater(proxy, id, "error", new org.json.JSONObject().put("error", message).toString()); } catch (Exception ignored) { }
            }
        });
    }
    private void postLater(JavaScriptReplyProxy proxy, String id, String state, String payload) {
        main.post(() -> post(proxy, id, state, payload));
    }
    private static void post(JavaScriptReplyProxy proxy, String id, String state, String payload) {
        try { proxy.postMessage(new org.json.JSONObject().put("id", id).put("state", state).put("payload", new org.json.JSONTokener(payload).nextValue()).toString()); }
        catch (Exception ignored) { }
    }
    private void bind(String id, String question, String lesson, File model, int budget) {
        connection = new ServiceConnection() {
            @Override public void onServiceConnected(ComponentName name, IBinder binder) {
                if (!id.equals(activeId)) return;
                service = new Messenger(binder);
                try (ParcelFileDescriptor descriptor = ParcelFileDescriptor.open(model, ParcelFileDescriptor.MODE_READ_ONLY)) {
                    Bundle data = new Bundle(); data.putString("id", id); data.putString("question", question); data.putString("context", lesson); data.putBoolean("consent", true); data.putParcelable("model", descriptor);
                    data.putInt("tokenBudget", budget);
                    data.putBoolean("qwen", model.getName().startsWith("qwen3-"));
                    Message request = Message.obtain(null, 1); request.setData(data); request.replyTo = receiver; service.send(request);
                } catch (Exception failed) { finish("error", "Не удалось запустить встроенную модель."); }
            }
            @Override public void onServiceDisconnected(ComponentName name) { if (id.equals(activeId)) finish("error", "Android остановил модель. Попробуй ещё раз, закрыв другие приложения."); }
            @Override public void onBindingDied(ComponentName name) { if (id.equals(activeId)) finish("error", "Процесс модели завершился. Можно повторить запрос."); }
            @Override public void onNullBinding(ComponentName name) { if (id.equals(activeId)) finish("error", "Модель недоступна."); }
        };
        if (!context.bindService(new Intent(context, AssistantService.class), connection, Context.BIND_AUTO_CREATE)) finish("error", "Android не разрешил запустить модель.");
    }
    private void emit(String state, String text) { emit(state, text, -1); }
    private void emit(String state, String text, int progress) {
        if (reply == null || activeId == null) return;
        try {
            JSONObject result = new JSONObject().put("id", activeId).put("state", state);
            if (state.equals("error")) result.put("error", text); else if (state.equals("complete")) result.put("text", text);
            if (progress >= 0) result.put("progress", progress);
            reply.postMessage(result.toString());
        } catch (Exception pageGone) { }
    }
    private void finish(String state, String text) {
        emit(state, text);
        activeId = null; reply = null; main.removeCallbacks(timeout);
        if (service != null) { try { service.send(Message.obtain(null, 2)); } catch (Exception gone) { } service = null; }
        if (connection != null) { try { context.unbindService(connection); } catch (IllegalArgumentException notBound) { } connection = null; }
    }
    public void pause() { if (activeId != null) finish("cancelled", ""); }
    public void close() { pause(); closed = true; preparation.shutdownNow(); models.detach(downloadObserver); }
}
