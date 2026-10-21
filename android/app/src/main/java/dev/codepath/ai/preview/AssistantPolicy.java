package dev.codepath.ai.preview;

import java.net.URI;

public final class AssistantPolicy {
    private AssistantPolicy() {}
    public static boolean trustedFrame(String address, boolean mainFrame) {
        if (!mainFrame) return false;
        try {
            URI uri = new URI(address);
            return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost())
                && uri.getRawUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443)
                && (uri.getPath().isEmpty() || uri.getPath().equals("/")) && uri.getQuery() == null && uri.getFragment() == null;
        } catch (Exception invalid) { return false; }
    }
    public static boolean validRequest(String id, String question, String context, boolean consent) {
        return consent && id != null && id.matches("[a-zA-Z0-9-]{1,64}") && question != null && !question.trim().isEmpty()
            && question.length() <= 600 && context != null && context.length() <= 1800;
    }
    public static String clean(String value) {
        return value.replace("<|", "< | ").replace("|>", " | >").replace('\0', ' ');
    }
}
