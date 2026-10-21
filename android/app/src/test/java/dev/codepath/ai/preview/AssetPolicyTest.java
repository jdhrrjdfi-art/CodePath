package dev.codepath.ai.preview;

import org.junit.Test;
import static org.junit.Assert.*;

public class AssetPolicyTest {
    @Test public void acceptsOnlyReservedHttpsOrigin() {
        assertTrue(AssetPolicy.isLocal(AssetPolicy.ORIGIN + "/assets/editor.js"));
        for (String address : new String[] { "http://appassets.androidplatform.net/", "https://appassets.androidplatform.net.evil/", "https://evil@appassets.androidplatform.net/", "https://appassets.androidplatform.net:8787/", "file:///data/data/", "content://private", "https://example.com/" }) assertFalse(address, AssetPolicy.isLocal(address));
    }
    @Test public void deniesTraversalAndEncodedSeparators() {
        for (String address : new String[] { "/../private", "/%2e%2e/private", "/assets/%2e%2e/private", "/assets/%5cprivate", "/%00" }) assertFalse(address, AssetPolicy.isLocal(AssetPolicy.ORIGIN + address));
    }
    @Test public void usesRealRuntimeMimeTypes() {
        assertEquals("application/wasm", AssetPolicy.mime("assets/python.wasm"));
        assertEquals("application/javascript", AssetPolicy.mime("assets/editor.js"));
        assertEquals("application/zip", AssetPolicy.mime("assets/python_stdlib.zip"));
        assertEquals("font/woff2", AssetPolicy.mime("fonts/JetBrains.woff2"));
    }
}
