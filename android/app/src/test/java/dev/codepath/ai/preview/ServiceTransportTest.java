package dev.codepath.ai.preview;

import java.io.*;
import java.net.*;
import java.util.Arrays;
import java.util.concurrent.*;
import okhttp3.*;
import org.junit.Test;
import static org.junit.Assert.*;

public class ServiceTransportTest {
    @Test public void acceptsExactServiceWithAndWithoutTrailingDot() {
        assertTrue(ServiceDns.answerForService("cpdth.pages.dev."));
        assertTrue(ServiceDns.answerForService("cpdth.pages.dev"));
        assertFalse(ServiceDns.answerForService("cpdth.pages.dev.invalid"));
    }

    @Test public void failoverBeforeSendingButNoReplayOnLostReply() throws Exception {
        InetAddress live = InetAddress.getByName("127.0.0.1");
        InetAddress dead = InetAddress.getByName("127.0.0.2");
        try (ServerSocket server = new ServerSocket(0,2,live)) {
            server.setSoTimeout(3000);
            ServiceTransport.Trace trace = new ServiceTransport.Trace();
            OkHttpClient client = ServiceTransport.client(host -> Arrays.asList(dead, live))
                .newBuilder().eventListener(trace).proxy(Proxy.NO_PROXY).callTimeout(4, TimeUnit.SECONDS).build();
            Request request = new Request.Builder().url("http://local.test:"+server.getLocalPort()+"/")
                .post(ServiceTransport.once(new byte[]{123,125})).build();
            CompletableFuture<String> received = CompletableFuture.supplyAsync(() -> {
                try (Socket peer = server.accept()) {
                    peer.setSoTimeout(2000);
                    BufferedReader reader = new BufferedReader(new InputStreamReader(peer.getInputStream()));
                    String line;
                    while ((line=reader.readLine())!=null && !line.isEmpty()) { /* headers */ }
                    return ""+(char)reader.read()+(char)reader.read();
                } catch (IOException error) { throw new CompletionException(error); }
            });
            assertThrows(IOException.class, () -> client.newCall(request).execute());
            assertTrue(trace.startedWriting);
            assertEquals("{}",received.get(5,TimeUnit.SECONDS));
            server.setSoTimeout(300);
            assertThrows(SocketTimeoutException.class,server::accept);
        }
    }
}
