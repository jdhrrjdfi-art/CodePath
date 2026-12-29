package dev.codepath.ai.preview;

import org.junit.Test;
import static org.junit.Assert.*;

public class ServiceRoutesTest {
    @Test public void sameServiceAndSeparateRoutes() {
        assertEquals("https://cpdth.pages.dev", ServiceRoutes.ORIGIN);
        assertTrue(ServiceRoutes.allowed(false, "GET", "me"));
        assertTrue(ServiceRoutes.allowed(false, "POST", "email/verify"));
        assertTrue(ServiceRoutes.allowed(false, "POST", "ai/select"));
        assertFalse(ServiceRoutes.allowed(false, "GET", "/api/tutor/status"));
        assertFalse(ServiceRoutes.allowed(false, "POST", "../tutor"));
        assertTrue(ServiceRoutes.allowed(true, "GET", "/api/tutor/status?model=auto&routes=1"));
        assertTrue(ServiceRoutes.allowed(true, "POST", "/api/tutor"));
        String job = "/api/tutor/jobs/61891e2d-0928-4eb6-b136-b811b43f7e3b";
        for (String method : new String[]{"GET","POST","DELETE"}) {
            assertTrue(ServiceRoutes.allowed(true, method, job));
            assertFalse(ServiceRoutes.allowed(true, method, "/api/accounts/me"));
            assertFalse(ServiceRoutes.allowed(true, method, "/api/tutor/internal/service-inference"));
            assertFalse(ServiceRoutes.allowed(true, method, "https://example.com/"));
        }
        assertFalse(ServiceRoutes.allowed(true, "DELETE", "/api/tutor"));
        assertFalse(ServiceRoutes.allowed(true, "POST", "/api/tutor/status"));
    }
}
