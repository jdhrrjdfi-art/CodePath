package dev.codepath.ai.preview;

import org.junit.Test;
import static org.junit.Assert.*;

public class DeviceModelPolicyTest {
    @Test public void createsOnlyRevisionPinnedModelUrls() {
        assertEquals("https://huggingface.co/org/model/resolve/0123456789abcdef0123456789abcdef01234567/model.gguf?download=true",
            DeviceModelPolicy.pinnedDownloadUrl("org/model", "0123456789abcdef0123456789abcdef01234567", "model.gguf"));
        assertNull(DeviceModelPolicy.pinnedDownloadUrl("org/model/../../other", "0123456789abcdef0123456789abcdef01234567", "model.gguf"));
        assertNull(DeviceModelPolicy.pinnedDownloadUrl("org/model", "main", "model.gguf"));
        assertNull(DeviceModelPolicy.pinnedDownloadUrl("org/model", "0123456789abcdef0123456789abcdef01234567", "../model.gguf"));
    }

    @Test public void permitsOnlyHttpsModelHostsForRedirects() {
        assertTrue(DeviceModelPolicy.allowedRedirect("https://huggingface.co/org/model/file"));
        assertTrue(DeviceModelPolicy.allowedRedirect("https://cas-bridge.xethub.hf.co/signed/file"));
        assertFalse(DeviceModelPolicy.allowedRedirect("http://huggingface.co/model"));
        assertFalse(DeviceModelPolicy.allowedRedirect("https://huggingface.co.evil.example/model"));
        assertFalse(DeviceModelPolicy.allowedRedirect("https://user@huggingface.co/model"));
    }

    @Test public void verifiesSizeAndShaBeforeActivation() {
        String sha = "a".repeat(64);
        assertTrue(DeviceModelPolicy.validModelFile(20, 20, sha, sha));
        assertFalse(DeviceModelPolicy.validModelFile(19, 20, sha, sha));
        assertFalse(DeviceModelPolicy.validModelFile(20, 20, sha, "b".repeat(64)));
        assertFalse(DeviceModelPolicy.validModelFile(20, 20, "bad", sha));
    }

    @Test public void filtersModelsByDeviceMemory() {
        assertTrue(DeviceModelPolicy.visibleOnDevice(8L << 30, 6L << 30));
        assertFalse(DeviceModelPolicy.visibleOnDevice(4L << 30, 6L << 30));
    }
}
