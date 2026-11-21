package dev.codepath.ai.preview;

import java.net.URI;

public final class AssistantPolicy {
    private AssistantPolicy() {}
    public static boolean trustedFrame(String address, boolean mainFrame) {
        return trustedFrame(address, mainFrame, "");
    }
    public static boolean trustedFrame(String address, boolean mainFrame, String serverOrigin) {
        if (!mainFrame) return false;
        try {
            URI uri = new URI(address);
            if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getRawUserInfo() != null
                || (uri.getPath() != null && !uri.getPath().isEmpty() && !uri.getPath().equals("/"))
                || uri.getQuery() != null || uri.getFragment() != null) return false;
            int port = uri.getPort() == -1 ? 443 : uri.getPort();
            if (uri.getHost().equalsIgnoreCase("appassets.androidplatform.net") && port == 443) return true;
            if (serverOrigin == null || serverOrigin.isEmpty()) return false;
            URI configured = new URI(serverOrigin);
            int configuredPort = configured.getPort() == -1 ? 443 : configured.getPort();
            return "https".equals(configured.getScheme()) && configured.getHost() != null
                && configured.getRawUserInfo() == null && configured.getQuery() == null && configured.getFragment() == null
                && uri.getHost().equalsIgnoreCase(configured.getHost()) && port == configuredPort;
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
