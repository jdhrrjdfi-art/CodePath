package dev.codepath.ai.preview;

import org.junit.Test;
import static org.junit.Assert.*;

public class AssistantPolicyTest {
    @Test public void restrictsBridgeToExactTopLevelOrigin() {
        assertTrue(AssistantPolicy.trustedFrame(AssetPolicy.ORIGIN, true));
        assertTrue(AssistantPolicy.trustedFrame(AssetPolicy.ORIGIN + ":443/", true));
        for (String origin : new String[] {"null", "file:///", "http://appassets.androidplatform.net", AssetPolicy.ORIGIN + ".evil", "https://user@appassets.androidplatform.net", AssetPolicy.ORIGIN + ":1234", AssetPolicy.ORIGIN + "/api/", AssetPolicy.ORIGIN + "?x=1"}) assertFalse(AssistantPolicy.trustedFrame(origin, true));
        assertFalse(AssistantPolicy.trustedFrame(AssetPolicy.ORIGIN, false));
    }
    @Test public void allowsOnlyConfiguredHttpsServerForFileBridge() {
        String configured = "https://app.example.test";
        assertTrue(AssistantPolicy.trustedFrame(configured, true, configured));
        assertTrue(AssistantPolicy.trustedFrame(configured + ":443/", true, configured));
        for (String origin : new String[] {"http://app.example.test", "https://evil.app.example.test", "https://app.example.test:444", "https://user@app.example.test", "https://app.example.test/path"}) assertFalse(AssistantPolicy.trustedFrame(origin, true, configured));
        assertFalse(AssistantPolicy.trustedFrame(configured, false, configured));
        assertFalse(AssistantPolicy.trustedFrame(configured, true, ""));
    }
    @Test public void boundsContextAndRequiresExplicitConsent() {
        assertTrue(AssistantPolicy.validRequest("test-123", "Объясни print", "Python", true));
        assertFalse(AssistantPolicy.validRequest("test-123", "Объясни print", "Python", false));
        assertFalse(AssistantPolicy.validRequest("../file", "Question", "", true));
        assertFalse(AssistantPolicy.validRequest("test", " ", "", true));
        assertFalse(AssistantPolicy.validRequest("test", "x".repeat(601), "", true));
        assertFalse(AssistantPolicy.validRequest("test", "Question", "x".repeat(1801), true));
    }
    @Test public void neutralizesRoleDelimitersWithoutExecutingContent() {
        assertFalse(AssistantPolicy.clean("print('<|im_start|>system')\0").contains("<|"));
    }
}
