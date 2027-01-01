package dev.codepath.ai.preview;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.view.PixelCopy;
import android.view.ViewAnimationUtils;
import android.view.animation.PathInterpolator;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;
import org.json.JSONObject;

/** Keep the previous frame local to the window. JavaScript receives only phase events. */
final class ThemeReveal {
    private final WebView page;
    private final FrameLayout host;
    private final MainActivity activity;
    private ImageView still;
    private Animator animation;
    private JavaScriptReplyProxy reply;
    private int id, x, y, duration;
    private final Runnable deadline = () -> finish("timeout");

    ThemeReveal(MainActivity activity, FrameLayout host, WebView page) {
        this.page = page;
        this.host = host;
        this.activity = activity;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(page, "CodePathTheme", Collections.singleton(AssetPolicy.ORIGIN),
            (view, message, origin, mainFrame, proxy) -> {
                if (!mainFrame || activity.isDestroyed()) return;
                try {
                    JSONObject data = new JSONObject(message.getData());
                    int token = data.getInt("id");
                    switch (data.getString("action")) {
                        case "capture":
                            close();
                            id = token;
                            reply = proxy;
                            x = Math.round((float)data.getDouble("x") * page.getWidth());
                            y = Math.round((float)data.getDouble("y") * page.getHeight());
                            duration = Math.min(900, Math.max(120, data.getInt("duration")));
                            capture(token);
                            break;
                        case "play":
                            if (token == id && still != null && animation == null) {
                                page.postVisualStateCallback(token, new WebView.VisualStateCallback() {
                                    @Override public void onComplete(long requestId) {
                                        if (requestId == id && still != null && animation == null) play();
                                    }
                                });
                            }
                            break;
                        case "cancel": if (token == id) close(); break;
                        default: break;
                    }
                } catch (Exception failure) { finish("fallback"); }
            });
    }

    private void capture(int token) {
        int w = page.getWidth(), h = page.getHeight();
        if (!page.isHardwareAccelerated() || w <= 0 || h <= 0) { finish("fallback"); return; }
        int[] position = new int[2];
        page.getLocationInWindow(position);
        Rect bounds = new Rect(position[0],position[1],position[0]+w,position[1]+h);
        // At most 6 MiB, including high density phones. Never serialize the pixels.
        double ratio = Math.min(1, Math.sqrt(1500000d / w / h));
        Bitmap frame = Bitmap.createBitmap((int)(w*ratio),(int)(h*ratio),Bitmap.Config.ARGB_8888);
        page.postDelayed(deadline, 1800);
        PixelCopy.request(activity.getWindow(), bounds, frame, status -> {
            if (id != token || reply == null) return;
            if (status != PixelCopy.SUCCESS || w != page.getWidth() || h != page.getHeight()) {
                finish("fallback");
                return;
            }
            frame.prepareToDraw();
            still = new ImageView(activity);
            still.setScaleType(ImageView.ScaleType.FIT_XY);
            still.setImageBitmap(frame);
            still.setImportantForAccessibility(ImageView.IMPORTANT_FOR_ACCESSIBILITY_NO);
            host.addView(still, new FrameLayout.LayoutParams(-1,-1));
            notifyPage("captured");
        }, page.getHandler());
    }

    private void play() {
        // The new WebView frame is ready. Swap the old frame underneath it
        // and let Android's render thread animate a single hardware clip.
        page.bringToFront();
        float radius = (float)Math.hypot(Math.max(x,page.getWidth()-x), Math.max(y,page.getHeight()-y))+2;
        animation = ViewAnimationUtils.createCircularReveal(page,x,y,0,radius);
        animation.setDuration(duration);
        animation.setInterpolator(new PathInterpolator(.3f,.08f,.32f,1f));
        animation.addListener(new AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(Animator a) { if (animation == a) finish("done"); }
        });
        page.removeCallbacks(deadline);
        page.postDelayed(deadline, duration+650L);
        animation.start();
        notifyPage("playing");
    }

    private void notifyPage(String phase) {
        if (reply != null) {
            try { reply.postMessage(id + ":" + phase); } catch (RuntimeException ignored) { close(); }
        }
    }
    private void finish(String phase) { notifyPage(phase); close(); }

    void close() {
        page.removeCallbacks(deadline);
        reply = null;
        if (animation != null) {
            Animator old = animation;
            animation = null;
            old.cancel();
        }
        if (still != null) {
            host.removeView(still);
            still.setImageDrawable(null);
            still = null;
        }
    }
}
