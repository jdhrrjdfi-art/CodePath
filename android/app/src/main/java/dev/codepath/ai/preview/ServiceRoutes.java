package dev.codepath.ai.preview;

/** Only the packaged main frame calls these first-party JSON endpoints. */
final class ServiceRoutes {
    static final String ORIGIN = "https://cpdth.pages.dev";
    private static final String JOB = "/api/tutor/jobs/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}";

    static boolean allowed(boolean tutor, String method, String path) {
        if (!tutor) {
            return ("GET".equals(method) || "POST".equals(method))
                && path.length() <= 100 && path.matches("[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*");
        }
        if ("/api/tutor".equals(path)) return "POST".equals(method);
        if (path.matches(JOB)) {
            return "GET".equals(method) || "POST".equals(method) || "DELETE".equals(method);
        }
        return "GET".equals(method) && ("/api/tutor/status".equals(path)
            || "/api/tutor/status?model=auto".equals(path)
            || "/api/tutor/status?model=auto&routes=1".equals(path));
    }

    private ServiceRoutes() {}
}
