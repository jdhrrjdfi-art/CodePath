package dev.codepath.ai.preview;

import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import java.io.IOException;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.Future;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import okhttp3.Dns;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Resolve only the public service hostname. The API URL and TLS identity never change. */
final class ServiceDns implements Dns {
    static final String HOST = URI.create(ServiceRoutes.ORIGIN).getHost();
    private final ConnectivityManager manager;
    private final ExecutorService resolvers = Executors.newFixedThreadPool(2);
    private final ExecutorService system = Executors.newSingleThreadExecutor();
    private Future<List<InetAddress>> pending;
    private Network previous;
    private List<InetAddress> cached;
    private long expires;
    private int next;

    void close() {
        resolvers.shutdownNow();
        system.shutdownNow();
        resolver.dispatcher().cancelAll();
    }
    private final OkHttpClient resolver = new OkHttpClient.Builder()
        .callTimeout(2500,TimeUnit.MILLISECONDS).followRedirects(false)
        .followSslRedirects(false).retryOnConnectionFailure(true).build();

    ServiceDns(ConnectivityManager manager) { this.manager = manager; }

    private boolean ordinaryNetwork() {
        if (manager == null) return false;
        Network network = manager.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities caps = manager.getNetworkCapabilities(network);
        LinkProperties link = manager.getLinkProperties(network);
        return caps != null && link != null &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN) &&
            (Build.VERSION.SDK_INT < 28 || link.getPrivateDnsServerName() == null);
    }

    // config, me and tutor status often start together. Share one bounded
    // lookup on the active network. Android DNS itself can outlive an HTTP call.
    @Override public synchronized List<InetAddress> lookup(String host) throws UnknownHostException {
        if (!HOST.equals(host) || !ordinaryNetwork()) {
            cached = null;
            return Dns.SYSTEM.lookup(host);
        }
        Network network = manager.getActiveNetwork();
        if (network == null) throw new UnknownHostException(host);
        if (!network.equals(previous)) {
            previous = network;
            cached = null;
            if (pending != null) pending.cancel(true);
            pending = null;
        }
        if (cached == null || System.nanoTime() >= expires) {
            if (pending == null || pending.isDone()) pending = system.submit(() ->
                java.util.Arrays.asList(network.getAllByName(host)));
            try {
                cached = pending.get(450,TimeUnit.MILLISECONDS);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new UnknownHostException(host);
            } catch (ExecutionException | TimeoutException failure) {
                if (!network.equals(manager.getActiveNetwork()) || !ordinaryNetwork())
                    throw new UnknownHostException(host);
                try { cached = fallback(); }
                catch (UnknownHostException unavailable) {
                    if (!pending.isDone()) throw unavailable;
                    try { cached = pending.get(); }
                    catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        throw unavailable;
                    } catch (ExecutionException failed) { throw unavailable; }
                }
            }
            expires = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
            next = 0;
        }
        // A second read also tries a different first address if the previous
        // connection stalled after TCP connect, before receiving any HTTP data.
        List<InetAddress> result = new ArrayList<>(cached);
        java.util.Collections.rotate(result, -next);
        next = (next+1)%result.size();
        return result;
    }

    // Some Android networks cannot complete the OS validation probe even
    // though HTTPS works. Never override a VPN, captive portal or custom DNS.
    private List<InetAddress> fallback() throws UnknownHostException {
        java.util.concurrent.CompletionService<List<InetAddress>> ready =
            new java.util.concurrent.ExecutorCompletionService<>(resolvers);
        Future<List<InetAddress>> google = ready.submit(() -> query("https://dns.google/resolve"));
        Future<List<InetAddress>> cloudflare = null;
        try {
            Future<List<InetAddress>> first = ready.poll(250,TimeUnit.MILLISECONDS);
            if (first != null) {
                try { return first.get(); } catch (ExecutionException failed) { /* try the other resolver */ }
            }
            cloudflare = ready.submit(() -> query("https://cloudflare-dns.com/dns-query"));
            long until = System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(2400);
            for (int left=first==null?2:1;left>0;left--) {
                Future<List<InetAddress>> answer=ready.poll(until-System.nanoTime(),TimeUnit.NANOSECONDS);
                if(answer==null) break;
                try { return answer.get(); } catch (ExecutionException failed) { /* other request may succeed */ }
            }
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
        } finally {
            google.cancel(true);
            if (cloudflare!=null) cloudflare.cancel(true);
        }
        throw new UnknownHostException(HOST);
    }

    private List<InetAddress> query(String endpoint) throws UnknownHostException {
        UnknownHostException unavailable = new UnknownHostException(HOST);
        // An isolated client sends no session, provider, email or prompt.
        Request query = new Request.Builder().url(endpoint+"?name="+HOST+"&type=A")
            .header("Accept","application/dns-json").build();
        try (Response reply = resolver.newCall(query).execute()) {
            if (reply.isSuccessful() && reply.body()!=null) {
                JSONObject json = new JSONObject(reply.peekBody(8192).string());
                List<InetAddress> addresses = new ArrayList<>();
                JSONArray answers = json.getJSONArray("Answer");
                if (json.getInt("Status")!=0) throw unavailable;
                for(int i=0;i<answers.length();i++) {
                    JSONObject record = answers.getJSONObject(i);
                    if (record.getInt("type")!=1 || !answerForService(record.getString("name"))) continue;
                    InetAddress address = publicAddress(record.getString("data"));
                    if (address!=null) addresses.add(address);
                }
                if (!addresses.isEmpty()) return addresses;
            }
        } catch (IOException | JSONException ignored) { /* Report the original lookup failure. */ }
        throw unavailable;
    }

    static boolean answerForService(String name) {
        return HOST.equalsIgnoreCase(name) || (HOST+".").equalsIgnoreCase(name);
    }

    static InetAddress publicAddress(String literal) throws UnknownHostException {
        String[] parts = literal.split("[.]",-1);
        if (parts.length!=4) return null;
        byte[] bytes = new byte[4];
        for (int i=0;i<4;i++) {
            if (!parts[i].matches("[0-9]{1,3}")) return null;
            int value = Integer.parseInt(parts[i]);
            if (value>255) return null;
            bytes[i]=(byte)value;
        }
        InetAddress address = InetAddress.getByAddress(HOST,bytes);
        if (bytes[0]==0 || (bytes[0]&255)>=224 || address.isLoopbackAddress()
            || address.isSiteLocalAddress() || address.isLinkLocalAddress()
            || (bytes[0]==100 && (bytes[1]&192)==64)) return null;
        return address;
    }
}
