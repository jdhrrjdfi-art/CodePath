package dev.codepath.ai.preview;

public final class NativeAssistantStatus {
    private NativeAssistantStatus() {}

    public static String json(boolean bundled, boolean bridgeSupported) {
        if (!bundled) {
            return "{\"available\":false,\"configured\":false,\"session\":null,\"providerKind\":null,\"engine\":null,\"state\":\"bundle-missing\"}";
        }
        if (!bridgeSupported) {
            return "{\"available\":false,\"configured\":true,\"session\":null,\"providerKind\":\"local\",\"engine\":\"embedded\",\"state\":\"platform-unsupported\",\"model\":\"smollm2-135m-instruct-q3ks\"}";
        }
        return "{\"available\":true,\"configured\":true,\"session\":null,\"providerKind\":\"local\",\"engine\":\"embedded\",\"state\":\"model-idle\",\"connectionVerified\":false,\"model\":\"smollm2-135m-instruct-q3ks\"}";
    }

    public static String json(boolean embeddedModel, boolean deviceCatalog, boolean bridgeSupported) {
        if (deviceCatalog) {
            if (!bridgeSupported) return "{\"available\":false,\"configured\":true,\"session\":null,\"providerKind\":\"local\",\"engine\":\"llama.cpp\",\"state\":\"platform-unsupported\"}";
            return "{\"available\":true,\"configured\":true,\"session\":null,\"providerKind\":\"local\",\"engine\":\"llama.cpp\",\"state\":\"model-selectable\",\"connectionVerified\":false}";
        }
        return json(embeddedModel, bridgeSupported);
    }
}
