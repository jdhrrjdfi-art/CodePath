package dev.codepath.ai.preview;

import org.junit.Test;
import static org.junit.Assert.*;

public class ServiceRoutesTest {
    @Test public void fallbackAcceptsOnlyPublicIpv4Literals() throws Exception {
        assertEquals("cpdth.pages.dev",ServiceDns.HOST);
        assertEquals("1.1.1.1",ServiceDns.publicAddress("1.1.1.1").getHostAddress());
        for(String invalid : new String[]{"localhost","0.0.0.0","127.0.0.1","169.254.1.1","10.0.0.1",
            "172.16.0.1","192.168.1.1","100.64.0.1","224.0.0.1","999.1.1.1","1.2.3","1.2.3.4."})
            assertNull(invalid,ServiceDns.publicAddress(invalid));
    }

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
