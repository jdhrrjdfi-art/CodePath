package dev.codepath.ai.preview;

import java.net.URI;
import java.util.Locale;

public final class AssetPolicy {
    public static final String ORIGIN = "https://appassets.androidplatform.net";

    private AssetPolicy() {}

    public static boolean isLocal(String address) {
        try {
            URI uri = new URI(address);
            return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost())
                    && uri.getRawUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443)
                    && safePath(uri.getPath());
        } catch (Exception invalid) { return false; }
    }

    public static boolean safePath(String path) {
        if (path == null || !path.startsWith("/") || path.contains("\\") || path.indexOf('\0') >= 0) return false;
        for (String segment : path.split("/", -1)) if (segment.equals(".") || segment.equals("..")) return false;
        return true;
    }

    public static String mime(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".wasm")) return "application/wasm";
        if (lower.endsWith(".zip")) return "application/zip";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".ico")) return "image/x-icon";
        return "text/plain";
    }
}
