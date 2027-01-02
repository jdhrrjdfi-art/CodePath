package dev.codepath.ai.preview;

import org.junit.Test;
import java.net.URI;
import static org.junit.Assert.*;

public class AndroidReleaseRedirectTest {
    @Test public void stableFeedRejectsLegacyClosedBuildsAndPreviews() {
        assertTrue(AndroidReleaseOrder.stableName("0.9.1"));
        assertTrue(AndroidReleaseOrder.stableName("CodePath Android 0.9.1.207"));
        assertFalse(AndroidReleaseOrder.stableName("0.8.0_Closed_Beta_Patch8"));
        assertFalse(AndroidReleaseOrder.stableName("0.9.1-rc1"));
    }

    @Test public void readsNumericVersionsFromOfficialUpdateTags() {
        assertTrue(AndroidReleaseOrder.version("android-30810") > AndroidReleaseOrder.version("android-30809"));
        assertTrue(AndroidReleaseOrder.version("android-10") > AndroidReleaseOrder.version("android-9"));
        assertEquals(0, AndroidReleaseOrder.version("android-09"));
        assertEquals(0, AndroidReleaseOrder.version("android-2147483648"));
        assertEquals(0, AndroidReleaseOrder.version("android-30810-preview"));
    }

    @Test public void allowsOnlyReleaseAssetsForConfiguredGithubRepository() {
        URI feed = URI.create("https://github.com/test-owner/android-apks/releases/latest/download/update.json");
        String root = AndroidUpdates.githubReleaseRoot(feed);
        assertEquals("/test-owner/android-apks/releases", root);
        URI asset = URI.create("https://github.com/test-owner/android-apks/releases/download/android-30622/update.json");
        URI cdn = URI.create("https://release-assets.githubusercontent.com/github-production-release-asset/sample?ticket=fake");
        assertTrue(AndroidUpdates.allowsReleaseRedirect(root, feed, asset));
        assertTrue(AndroidUpdates.allowsReleaseRedirect(root, asset, cdn));
        assertFalse(AndroidUpdates.allowsReleaseRedirect(root, cdn, asset));
        assertFalse(AndroidUpdates.allowsReleaseRedirect(root, feed, URI.create("https://github.com/other/android-apks/releases/download/android-30622/update.json")));
        assertFalse(AndroidUpdates.allowsReleaseRedirect(root, feed, URI.create("http://release-assets.githubusercontent.com/app.apk")));
        assertFalse(AndroidUpdates.allowsReleaseRedirect(root, feed, URI.create("https://release-assets.githubusercontent.com.evil.test/app.apk")));
        assertNull(AndroidUpdates.githubReleaseRoot(URI.create("https://example.com/update.json")));
    }
    @Test public void restrictsPrivateDownloadToGitHubAssetHosts() {
        assertTrue(PrivateUpdates.isAssetRedirect(URI.create("https://release-assets.githubusercontent.com/asset?ticket=sample")));
        assertFalse(PrivateUpdates.isAssetRedirect(URI.create("https://release-assets.githubusercontent.com.evil.test/asset")));
        assertFalse(PrivateUpdates.isAssetRedirect(URI.create("https://user@release-assets.githubusercontent.com/asset")));
        assertFalse(PrivateUpdates.isAssetRedirect(URI.create("https://release-assets.githubusercontent.com:8443/asset")));
    }
}
