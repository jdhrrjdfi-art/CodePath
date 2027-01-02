package dev.codepath.ai.preview;

final class AndroidReleaseOrder {
    private AndroidReleaseOrder() {}

    static boolean stableName(String name) {
        return name.matches("(?i)(?:CodePath(?: Android)? +)?v?[0-9]+(?:[.][0-9]+){2,3}(?:[ _-]release)?");
    }

    static int version(String tag) {
        if (!tag.matches("android-[1-9][0-9]{0,9}")) return 0;
        try { return Integer.parseInt(tag.substring("android-".length())); }
        catch (NumberFormatException invalid) { return 0; }
    }
}
