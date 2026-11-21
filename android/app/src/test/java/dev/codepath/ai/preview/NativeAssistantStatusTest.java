package dev.codepath.ai.preview;

import org.junit.Test;
import static org.junit.Assert.*;

public class NativeAssistantStatusTest {
    @Test public void reportsMissingBundleWithoutStartingTheModel() {
        String status = NativeAssistantStatus.json(false, true);
        assertTrue(status.contains("\"available\":false"));
        assertTrue(status.contains("\"state\":\"bundle-missing\""));
        assertFalse(status.contains("\"engine\":\"embedded\""));
    }

    @Test public void reportsUnsupportedWebViewWithoutClaimingAvailability() {
        String status = NativeAssistantStatus.json(true, false);
        assertTrue(status.contains("\"available\":false"));
        assertTrue(status.contains("\"state\":\"platform-unsupported\""));
        assertTrue(status.contains("\"model\":\"smollm2-135m-instruct-q3ks\""));
    }

    @Test public void reportsBundledExperimentalModelAsIdleWithoutLoadingIt() {
        String status = NativeAssistantStatus.json(true, true);
        assertTrue(status.contains("\"available\":true"));
        assertTrue(status.contains("\"state\":\"model-idle\""));
        assertTrue(status.contains("\"connectionVerified\":false"));
        assertTrue(status.contains("\"model\":\"smollm2-135m-instruct-q3ks\""));
    }

    @Test public void reportsDeviceDownloadRuntimeWithoutClaimingASelectedOrVerifiedModel() {
        String status = NativeAssistantStatus.json(false, true, true);
        assertTrue(status.contains("\"engine\":\"llama.cpp\""));
        assertTrue(status.contains("\"state\":\"model-selectable\""));
        assertTrue(status.contains("\"connectionVerified\":false"));
        assertFalse(status.contains("\"model\":"));
    }
}
