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
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class AssistantBridge {
    private final Context context;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService preparation = Executors.newSingleThreadExecutor();
    private String activeId;
    private JavaScriptReplyProxy reply;
    private ServiceConnection connection;
    private Messenger service;
    private boolean closed;
    private final Runnable timeout = () -> finish("error", "Модель не ответила за 90 секунд. Попробуй более короткий вопрос.");
    private final Messenger receiver = new Messenger(new Handler(Looper.getMainLooper(), message -> {
        Bundle data = message.getData();
        if (!data.getString("id", "").equals(activeId)) return true;
        String state = data.getString("state", "error");
        if (state.equals("complete") || state.equals("error")) finish(state, data.getString("text", ""));
        else emit(state, "");
        return true;
    }));
    public AssistantBridge(Context context, WebView webView) {
        this.context = context;
        if (!BuildConfig.EMBEDDED_AI || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(webView, "CodePathDeviceAssistant", Collections.singleton(AssetPolicy.ORIGIN), (view, message, origin, mainFrame, proxy) -> {
            if (closed || !AssistantPolicy.trustedFrame(origin.toString(), mainFrame) || !AssetPolicy.isLocal(view.getUrl())) return;
            String raw = message.getData();
            if (raw == null || raw.length() > 8192) return;
            try {
                JSONObject data = new JSONObject(raw);
                String id = data.optString("id", "");
                String action = data.optString("action", "");
                if (action.equals("cancel")) { if (id.equals(activeId)) finish("cancelled", ""); return; }
                String question = data.optString("question", ""), lesson = data.optString("context", "");
                if (!action.equals("ask") || !AssistantPolicy.validRequest(id, question, lesson, data.optBoolean("consent", false))) return;
                if (activeId != null) { proxy.postMessage(new JSONObject().put("id", id).put("state", "error").put("error", "Модель уже выполняет другой запрос.").toString()); return; }
                activeId = id; reply = proxy; emit("preparing", ""); main.postDelayed(timeout, 90000);
                preparation.execute(() -> {
                    try {
                        File model = CompactModel.verifiedFile(context);
                        main.post(() -> { if (id.equals(activeId) && !closed) bind(id, question, lesson, model); });
                    } catch (Exception unavailable) { main.post(() -> { if (id.equals(activeId)) finish("error", "Встроенные веса не прошли проверку или не хватает места. Подготовленные уроки доступны."); }); }
                });
            } catch (Exception invalid) { }
        });
    }
    private void bind(String id, String question, String lesson, File model) {
        connection = new ServiceConnection() {
            @Override public void onServiceConnected(ComponentName name, IBinder binder) {
                if (!id.equals(activeId)) return;
                service = new Messenger(binder);
                try (ParcelFileDescriptor descriptor = ParcelFileDescriptor.open(model, ParcelFileDescriptor.MODE_READ_ONLY)) {
                    Bundle data = new Bundle(); data.putString("id", id); data.putString("question", question); data.putString("context", lesson); data.putBoolean("consent", true); data.putParcelable("model", descriptor);
                    Message request = Message.obtain(null, 1); request.setData(data); request.replyTo = receiver; service.send(request);
                } catch (Exception failed) { finish("error", "Не удалось запустить встроенную модель."); }
            }
            @Override public void onServiceDisconnected(ComponentName name) { if (id.equals(activeId)) finish("error", "Android остановил модель. Попробуй ещё раз, закрыв другие приложения."); }
            @Override public void onBindingDied(ComponentName name) { if (id.equals(activeId)) finish("error", "Процесс модели завершился. Можно повторить запрос."); }
            @Override public void onNullBinding(ComponentName name) { if (id.equals(activeId)) finish("error", "Модель недоступна."); }
        };
        if (!context.bindService(new Intent(context, AssistantService.class), connection, Context.BIND_AUTO_CREATE)) finish("error", "Android не разрешил запустить модель.");
    }
    private void emit(String state, String text) {
        if (reply == null || activeId == null) return;
        try {
            JSONObject result = new JSONObject().put("id", activeId).put("state", state);
            if (state.equals("error")) result.put("error", text); else if (state.equals("complete")) result.put("text", text);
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
    public void close() { pause(); closed = true; preparation.shutdownNow(); }
}
