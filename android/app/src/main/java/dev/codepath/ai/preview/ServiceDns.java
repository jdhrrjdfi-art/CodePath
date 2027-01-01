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
    private final OkHttpClient resolver = new OkHttpClient.Builder()
        .callTimeout(2500,TimeUnit.MILLISECONDS).followRedirects(false)
        .followSslRedirects(false).retryOnConnectionFailure(false).build();

    ServiceDns(ConnectivityManager manager) { this.manager = manager; }

    private boolean ordinaryNetwork() {
        if (manager == null) return false;
        Network network = manager.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities caps = manager.getNetworkCapabilities(network);
        LinkProperties link = manager.getLinkProperties(network);
        return caps != null && link != null &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN) &&
            (Build.VERSION.SDK_INT < 28 || link.getPrivateDnsServerName() == null);
    }

    @Override public List<InetAddress> lookup(String host) throws UnknownHostException {
        try { return Dns.SYSTEM.lookup(host); }
        catch (UnknownHostException unavailable) {
            if (!HOST.equals(host) || !ordinaryNetwork()) throw unavailable;
            // An isolated client sends no session, provider, email or prompt.
            Request query = new Request.Builder().url("https://dns.google/resolve?name="+HOST+"&type=A").build();
            try (Response reply = resolver.newCall(query).execute()) {
                if (reply.isSuccessful() && reply.body()!=null) {
                    JSONObject json = new JSONObject(reply.peekBody(8192).string());
                    List<InetAddress> addresses = new ArrayList<>();
                    JSONArray answers = json.getJSONArray("Answer");
                    if (json.getInt("Status")!=0) throw unavailable;
                    for(int i=0;i<answers.length();i++) {
                        JSONObject record = answers.getJSONObject(i);
                        if (record.getInt("type")!=1 || !(HOST+".").equals(record.getString("name"))) continue;
                        InetAddress address = publicAddress(record.getString("data"));
                        if (address!=null) addresses.add(address);
                    }
                    if (!addresses.isEmpty()) return addresses;
                }
            } catch (IOException | JSONException ignored) { /* Report the original lookup failure. */ }
            throw unavailable;
        }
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
