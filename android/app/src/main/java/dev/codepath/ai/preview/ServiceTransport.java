package dev.codepath.ai.preview;

import java.io.IOException;
import okhttp3.Dns;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.RequestBody;
import okio.BufferedSink;

final class ServiceTransport {
    private ServiceTransport() {}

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
