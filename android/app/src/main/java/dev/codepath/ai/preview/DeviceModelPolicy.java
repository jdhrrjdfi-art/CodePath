package dev.codepath.ai.preview;

import java.net.URI;

public final class DeviceModelPolicy {
    private DeviceModelPolicy() {}

    public static boolean visibleOnDevice(long totalRamBytes, long minimumRamBytes) {
        return totalRamBytes >= minimumRamBytes;
    }

    public static String pinnedDownloadUrl(String repository, String revision, String filename) {
        if (repository == null || !repository.matches("[A-Za-z0-9_.-]{1,80}/[A-Za-z0-9_.-]{1,120}")) return null;
        if (revision == null || !revision.matches("[a-f0-9]{40}")) return null;
        if (filename == null || !filename.matches("[A-Za-z0-9_.-]{1,180}\\.gguf")) return null;
        return "https://huggingface.co/" + repository + "/resolve/" + revision + "/" + filename + "?download=true";
    }

    public static boolean allowedRedirect(String value) {
        try {
            URI uri = new URI(value);
            String host = uri.getHost();
            return "https".equals(uri.getScheme()) && host != null &&
                (host.equalsIgnoreCase("huggingface.co") || host.toLowerCase(java.util.Locale.ROOT).endsWith(".hf.co") || host.toLowerCase(java.util.Locale.ROOT).endsWith(".huggingface.co")) &&
                uri.getRawUserInfo() == null && uri.getRawFragment() == null;
        } catch (Exception invalid) { return false; }
    }

    public static boolean validModelFile(long actualBytes, long expectedBytes, String actualSha256, String expectedSha256) {
        return actualBytes == expectedBytes && actualSha256 != null && expectedSha256 != null &&
            actualSha256.matches("[a-f0-9]{64}") && actualSha256.equals(expectedSha256);
    }
}
