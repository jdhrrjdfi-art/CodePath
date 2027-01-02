package dev.codepath.ai.preview;

import java.io.IOException;
import okhttp3.Dns;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.RequestBody;
import okio.BufferedSink;

final class ServiceTransport {
    private ServiceTransport() {}

    // Only coarse phase names cross the WebView boundary. Never expose
    // headers, addresses, payloads or exception messages.
    static final class Trace extends okhttp3.EventListener {
        volatile String phase = "start";
        volatile boolean startedWriting;
        @Override public void requestHeadersStart(okhttp3.Call call) { startedWriting=true; }
        @Override public void dnsStart(okhttp3.Call call, String host) { phase="dns"; }
        @Override public void connectStart(okhttp3.Call call, java.net.InetSocketAddress address,
                                          java.net.Proxy proxy) { phase="tcp"; }
        @Override public void secureConnectStart(okhttp3.Call call) { phase="tls"; }
        @Override public void connectionAcquired(okhttp3.Call call, okhttp3.Connection connection) {
            phase=connection.protocol()==okhttp3.Protocol.HTTP_2 ? "h2" : "http1";
        }
        @Override public void responseBodyStart(okhttp3.Call call) { phase="body"; }
    }

    static OkHttpClient client(Dns dns) {
        return new OkHttpClient.Builder().dns(dns)
            .followRedirects(false).followSslRedirects(false)
            .retryOnConnectionFailure(true).build();
    }

    // Allow OkHttp to try another route before sending. Once a code request,
    // login exchange or model prompt is written it must never be replayed.
    static RequestBody once(byte[] bytes) {
        return new RequestBody() {
            @Override public boolean isOneShot() { return true; }
            @Override public MediaType contentType() { return MediaType.get("application/json"); }
            @Override public long contentLength() { return bytes.length; }
            @Override public void writeTo(BufferedSink sink) throws IOException { sink.write(bytes); }
        };
    }
}
