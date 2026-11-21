package dev.codepath.ai.preview;
import java.net.URI;
public final class ServerPolicy {
    private ServerPolicy() {}
    public static boolean allows(String origin, String address) {
        if (origin == null || origin.isEmpty()) return false;
        try {
            URI base = new URI(origin), target = new URI(address);
            return "https".equals(base.getScheme()) && "https".equals(target.getScheme())
                && base.getHost() != null && base.getHost().equalsIgnoreCase(target.getHost())
                && base.getRawUserInfo() == null && target.getRawUserInfo() == null
                && (base.getPath().isEmpty() || "/".equals(base.getPath()))
                && base.getRawQuery() == null && base.getRawFragment() == null
                && port(base)>0 && port(base)<=65535 && port(base) == port(target) && AssetPolicy.safePath(target.getPath());
        } catch (Exception invalid) { return false; }
    }
    private static int port(URI uri) { return uri.getPort() == -1 ? 443 : uri.getPort(); }
}
