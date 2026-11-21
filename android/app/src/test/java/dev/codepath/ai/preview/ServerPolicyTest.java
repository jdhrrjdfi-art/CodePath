package dev.codepath.ai.preview;
import org.junit.Test;
import static org.junit.Assert.*;
public class ServerPolicyTest {
    @Test public void requiresExactConfiguredHttpsOrigin() {
        String origin="https://codepath.example";
        assertTrue(ServerPolicy.allows(origin,origin+"/api/accounts/me"));
        assertTrue(ServerPolicy.allows(origin,origin+":443/assets/main.js"));
        for(String address:new String[]{"http://codepath.example/","https://codepath.example.evil/","https://other.example/","https://user@codepath.example/","https://codepath.example:444/","file:///private","https://codepath.example/%2e%2e/private"})assertFalse(address,ServerPolicy.allows(origin,address));
        assertFalse(ServerPolicy.allows("",origin+"/"));
        assertFalse(ServerPolicy.allows(origin+"/other",origin+"/"));
        assertFalse(ServerPolicy.allows(origin+"?credential=placeholder",origin+"/"));
    }
}
