package com.tarematsu.news;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;

import org.json.JSONArray;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Trusted Wi-Fi list for automatic sync.
 *
 * Automatic refresh / periodic sync used to run on any
 * unmetered network, which includes public Wi-Fi. The user
 * can register the current SSID from settings
 * ("このWi-Fiを信頼する"); once at least one SSID is
 * registered, automatic sync runs only on a registered
 * SSID and every other Wi-Fi (public Wi-Fi included) is
 * treated like mobile data. Manual pull-to-refresh is
 * unaffected. With an empty list the legacy behaviour
 * (any unmetered network) is kept, so automatic sync does
 * not silently stop before the first registration -- and
 * removing the last entry returns to that behaviour.
 *
 * Reading the SSID needs a runtime permission: on
 * Android 13+ NEARBY_WIFI_DEVICES (declared with
 * neverForLocation), below that ACCESS_FINE_LOCATION with
 * location services switched on. Without it the SSID is
 * redacted ("<unknown ssid>"); with a non-empty trusted
 * list an unreadable SSID is treated as untrusted (the
 * safe side: no automatic sync), and settings explains
 * how to grant the permission.
 */
final class TrustedWifi {
    static final String PREF = "trustedWifiSsids";
    static final int PERMISSION_REQUEST_CODE = 4205;
    private static final String PREF_LAST_HANDLE =
            "lastWifiHandle";
    private static final String PREF_LAST_SSID =
            "lastWifiSsid";

    // SSID per connected Wi-Fi network handle, fed by the
    // location-info NetworkCallback below (2026-12-26
    // background-speech report). Pull-style reads
    // (getNetworkCapabilities, WifiManager) redact the SSID
    // on Android 12+, and with a while-in-use grant they
    // redact it whenever the app is backgrounded, which
    // silenced every background utterance after the
    // trusted-Wi-Fi speech gate landed in 1.8.254.
    private static final Map<Long, String> ssidByHandle =
            new ConcurrentHashMap<>();
    private static volatile boolean tracking;
    private static volatile Context appContext;

    private TrustedWifi() {
    }

    /** Strips the quotes WifiInfo wraps the SSID in and
     *  maps the redacted / absent forms to null. */
    static String normalizeSsid(String raw) {
        if (raw == null) return null;
        String ssid = raw.trim();
        if (ssid.length() >= 2 && ssid.startsWith("\"")
                && ssid.endsWith("\"")) {
            ssid = ssid.substring(1, ssid.length() - 1);
        }
        if (ssid.isEmpty() || "<unknown ssid>".equals(ssid)) {
            return null;
        }
        return ssid;
    }

    /**
     * Pure decision, unit-tested: automatic sync may run
     * when the network is unmetered and either it is not
     * Wi-Fi (ethernet etc.), no SSID is registered yet
     * (legacy), or the current SSID is registered. An
     * unreadable SSID with a non-empty list is untrusted.
     */
    static boolean autoSyncAllowed(boolean unmetered,
            boolean wifi, String ssid, List<String> trusted) {
        if (!unmetered) return false;
        if (!wifi) return true;
        if (trusted == null || trusted.isEmpty()) return true;
        return ssid != null && trusted.contains(ssid);
    }

    static List<String> trustedSsids(Context context) {
        List<String> result = new ArrayList<>();
        if (context == null) return result;
        try {
            String raw = prefs(context).getString(PREF, "");
            if (raw == null || raw.isEmpty()) return result;
            JSONArray array = new JSONArray(raw);
            for (int i = 0; i < array.length(); i++) {
                String ssid = normalizeSsid(array.optString(i));
                if (ssid != null && !result.contains(ssid)) {
                    result.add(ssid);
                }
            }
        } catch (Exception ignored) {
            // Corrupt pref: fall back to the empty (legacy)
            // list rather than blocking all automatic sync.
            result.clear();
        }
        Collections.sort(result);
        return result;
    }

    static boolean addTrusted(Context context, String ssid) {
        String normalized = normalizeSsid(ssid);
        if (normalized == null) return false;
        List<String> list = trustedSsids(context);
        if (!list.contains(normalized)) {
            list.add(normalized);
            save(context, list);
        }
        return true;
    }

    static void removeTrusted(Context context, String ssid) {
        List<String> list = trustedSsids(context);
        if (list.remove(ssid)) save(context, list);
    }

    private static void save(Context context,
            List<String> list) {
        Collections.sort(list);
        JSONArray array = new JSONArray();
        for (String ssid : list) array.put(ssid);
        prefs(context).edit()
                .putString(PREF, array.toString()).apply();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("news-ui",
                Context.MODE_PRIVATE);
    }

    static boolean hasSsidPermission(Context context) {
        if (context.checkSelfPermission(
                "android.permission.ACCESS_FINE_LOCATION")
                == PackageManager.PERMISSION_GRANTED) {
            return true;
        }
        return Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission(
                        "android.permission.NEARBY_WIFI_DEVICES")
                        == PackageManager.PERMISSION_GRANTED;
    }

    /** The single permission to ask for on this Android
     *  version (nearby-Wi-Fi on 13+, fine location below). */
    static String permissionToRequest() {
        return Build.VERSION.SDK_INT >= 33
                ? "android.permission.NEARBY_WIFI_DEVICES"
                : "android.permission.ACCESS_FINE_LOCATION";
    }

    /**
     * SSIDs of every connected Wi-Fi network, not just
     * the active/default one (2026-12-26 report: the
     * register button vanished from settings). A Wi-Fi
     * without internet (public Wi-Fi, router rebooting)
     * is not the active network -- mobile data is -- so
     * active-network-only checks reported "Wi-Fi未接続"
     * and the panel offered no button at all.
     */
    /**
     * Register (once per process) the Wi-Fi callback that
     * keeps ssidByHandle current. FLAG_INCLUDE_LOCATION_INFO
     * is the documented route to unredacted WifiInfo on
     * Android 12+; registering from the resident foreground
     * service keeps it alive in the background, and priming
     * it from the foreground lets the first verified SSID
     * land in the persisted cache below.
     */
    static void ensureSsidTracking(Context context) {
        if (context == null || tracking) return;
        synchronized (TrustedWifi.class) {
            if (tracking) return;
            tracking = true;
            appContext = context.getApplicationContext();
        }
        try {
            ConnectivityManager cm = appContext
                    .getSystemService(
                            ConnectivityManager.class);
            if (cm == null) return;
            NetworkRequest request =
                    new NetworkRequest.Builder()
                            .addTransportType(
                                    NetworkCapabilities
                                            .TRANSPORT_WIFI)
                            .removeCapability(
                                    NetworkCapabilities
                                            .NET_CAPABILITY_INTERNET)
                            .build();
            ConnectivityManager.NetworkCallback callback =
                    Build.VERSION.SDK_INT >= 31
                            ? new ConnectivityManager
                                    .NetworkCallback(
                                            ConnectivityManager
                                                    .NetworkCallback
                                                    .FLAG_INCLUDE_LOCATION_INFO) {
                                // Only constructed under the
                                // SDK >= 31 guard above; the
                                // initializer keeps that guard
                                // visible to check-api-level
                                // in this synthetic constructor.
                                { noteApi31(); }

                                @Override
                                public void onCapabilitiesChanged(
                                        Network network,
                                        NetworkCapabilities caps) {
                                    noteCapabilities(
                                            network, caps);
                                }

                                @Override
                                public void onLost(
                                        Network network) {
                                    noteLost(network);
                                }
                            }
                            : new ConnectivityManager
                                    .NetworkCallback() {
                                @Override
                                public void onCapabilitiesChanged(
                                        Network network,
                                        NetworkCapabilities caps) {
                                    noteCapabilities(
                                            network, caps);
                                }

                                @Override
                                public void onLost(
                                        Network network) {
                                    noteLost(network);
                                }
                            };
            cm.registerNetworkCallback(request, callback);
        } catch (RuntimeException ignored) {
            // Tracking is best-effort; the persisted
            // verified-handle cache still covers the
            // background case for a live connection.
        }
    }

    private static boolean noteApi31() {
        return Build.VERSION.SDK_INT >= 31;
    }

    private static void noteCapabilities(Network network,
            NetworkCapabilities caps) {
        if (network == null || caps == null
                || !caps.hasTransport(NetworkCapabilities
                        .TRANSPORT_WIFI)) {
            return;
        }
        String ssid = null;
        if (Build.VERSION.SDK_INT >= 29
                && caps.getTransportInfo()
                        instanceof WifiInfo) {
            ssid = normalizeSsid(((WifiInfo) caps
                    .getTransportInfo()).getSSID());
        }
        if (ssid != null && appContext != null) {
            rememberSsid(appContext,
                    network.getNetworkHandle(), ssid);
        }
    }

    private static void noteLost(Network network) {
        if (network == null) return;
        long handle = network.getNetworkHandle();
        ssidByHandle.remove(handle);
        Context context = appContext;
        if (context != null && prefs(context).getLong(
                PREF_LAST_HANDLE, -1) == handle) {
            prefs(context).edit()
                    .remove(PREF_LAST_HANDLE)
                    .remove(PREF_LAST_SSID).apply();
        }
    }

    /** Record a verified SSID for a live connection, in
     *  memory and persisted, so a background utterance on
     *  the same connection can trust it even when Android
     *  redacts the SSID from background reads. */
    private static void rememberSsid(Context context,
            long handle, String ssid) {
        if (ssid == null) return;
        ssidByHandle.put(handle, ssid);
        SharedPreferences prefs = prefs(context);
        if (prefs.getLong(PREF_LAST_HANDLE, -1) != handle
                || !ssid.equals(prefs.getString(
                        PREF_LAST_SSID, null))) {
            prefs.edit().putLong(PREF_LAST_HANDLE, handle)
                    .putString(PREF_LAST_SSID, ssid)
                    .apply();
        }
    }

    /** Handles of every connected Wi-Fi network. */
    static List<Long> wifiHandles(Context context) {
        List<Long> result = new ArrayList<>();
        ConnectivityManager cm = context.getSystemService(
                ConnectivityManager.class);
        if (cm != null) {
            try {
                for (Network network : cm.getAllNetworks()) {
                    NetworkCapabilities caps =
                            cm.getNetworkCapabilities(network);
                    if (caps != null && caps.hasTransport(
                            NetworkCapabilities
                                    .TRANSPORT_WIFI)) {
                        result.add(
                                network.getNetworkHandle());
                    }
                }
            } catch (RuntimeException ignored) {
            }
        }
        return result;
    }

    static List<String> wifiSsids(Context context) {
        ensureSsidTracking(context);
        List<String> result = new ArrayList<>();
        ConnectivityManager cm = context.getSystemService(
                ConnectivityManager.class);
        if (cm != null) {
            try {
                for (Network network : cm.getAllNetworks()) {
                    NetworkCapabilities caps =
                            cm.getNetworkCapabilities(network);
                    if (caps == null || !caps.hasTransport(
                            NetworkCapabilities
                                    .TRANSPORT_WIFI)) {
                        continue;
                    }
                    long handle =
                            network.getNetworkHandle();
                    String ssid = null;
                    if (Build.VERSION.SDK_INT >= 29
                            && caps.getTransportInfo()
                                    instanceof WifiInfo) {
                        ssid = normalizeSsid(((WifiInfo) caps
                                .getTransportInfo()).getSSID());
                    }
                    if (ssid != null) {
                        rememberSsid(context, handle, ssid);
                    } else {
                        // Redacted pull read: fall back to
                        // the callback cache, then to the
                        // persisted verified pair for this
                        // exact connection.
                        ssid = ssidByHandle.get(handle);
                        if (ssid == null && prefs(context)
                                .getLong(PREF_LAST_HANDLE, -1)
                                == handle) {
                            ssid = normalizeSsid(
                                    prefs(context).getString(
                                            PREF_LAST_SSID,
                                            null));
                        }
                    }
                    if (ssid != null
                            && !result.contains(ssid)) {
                        result.add(ssid);
                    }
                }
            } catch (RuntimeException ignored) {
            }
        }
        if (result.isEmpty()) {
            String ssid = wifiManagerSsid(context);
            if (ssid != null) result.add(ssid);
        }
        return result;
    }

    private static String wifiManagerSsid(Context context) {
        try {
            WifiManager wifi = (WifiManager) context
                    .getApplicationContext()
                    .getSystemService(Context.WIFI_SERVICE);
            if (wifi != null && wifi.getConnectionInfo() != null
                    && wifi.getConnectionInfo()
                            .getNetworkId() != -1) {
                return normalizeSsid(
                        wifi.getConnectionInfo().getSSID());
            }
        } catch (RuntimeException ignored) {
        }
        return null;
    }

    /** Current Wi-Fi SSID, or null when not on Wi-Fi or
     *  the SSID is redacted (no permission / location off). */
    static String currentSsid(Context context) {
        List<String> ssids = wifiSsids(context);
        return ssids.isEmpty() ? null : ssids.get(0);
    }

    static boolean isOnWifi(Context context) {
        ConnectivityManager cm = context.getSystemService(
                ConnectivityManager.class);
        if (cm != null) {
            try {
                for (Network network : cm.getAllNetworks()) {
                    NetworkCapabilities caps =
                            cm.getNetworkCapabilities(network);
                    if (caps != null && caps.hasTransport(
                            NetworkCapabilities
                                    .TRANSPORT_WIFI)) {
                        return true;
                    }
                }
            } catch (RuntimeException ignored) {
            }
        }
        return wifiManagerSsid(context) != null;
    }

    /**
     * Pure decision, unit-tested: read-aloud speech may
     * play when no SSID is registered yet (legacy, so
     * speech does not silently stop before the first
     * registration) or a connected Wi-Fi SSID is
     * registered (2026-12-26 user request: the phone
     * speaks only on a trusted Wi-Fi).
     */
    static boolean speechAllowed(List<String> connected,
            List<String> trusted) {
        if (trusted == null || trusted.isEmpty()) return true;
        if (connected == null) return false;
        for (String ssid : connected) {
            if (ssid != null && trusted.contains(ssid)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Pure decision, unit-tested: like speechAllowed, plus
     * the verified-connection cache. When the SSID is
     * unreadable (background redaction) but a connected
     * Wi-Fi handle is the exact connection whose SSID was
     * verified earlier and that SSID is trusted, speech is
     * allowed; a readable untrusted SSID always wins over
     * the cache, and an unknown handle stays silent.
     */
    static boolean speechAllowedCached(
            List<String> connected,
            List<Long> presentHandles, long cachedHandle,
            String cachedSsid, List<String> trusted) {
        if (trusted == null || trusted.isEmpty()) return true;
        if (connected != null && !connected.isEmpty()) {
            return speechAllowed(connected, trusted);
        }
        return cachedSsid != null
                && trusted.contains(cachedSsid)
                && presentHandles != null
                && presentHandles.contains(cachedHandle);
    }

    static boolean speechAllowed(Context context) {
        List<String> trusted = trustedSsids(context);
        if (trusted.isEmpty()) return true;
        ensureSsidTracking(context);
        return speechAllowedCached(wifiSsids(context),
                wifiHandles(context),
                prefs(context).getLong(PREF_LAST_HANDLE, -1),
                normalizeSsid(prefs(context).getString(
                        PREF_LAST_SSID, null)),
                trusted);
    }

    /**
     * The automatic-sync network gate: unmetered, and --
     * once the user registered any SSID -- on a trusted
     * Wi-Fi. Public Wi-Fi counts as mobile data.
     */
    static boolean isAutoSyncNetwork(Context context) {
        ConnectivityManager cm = context.getSystemService(
                ConnectivityManager.class);
        if (cm == null) return false;
        Network network = cm.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities caps =
                cm.getNetworkCapabilities(network);
        if (caps == null) return false;
        boolean unmetered = caps.hasCapability(
                NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
        boolean wifi = caps.hasTransport(
                NetworkCapabilities.TRANSPORT_WIFI);
        // Only pay the SSID lookup when it can change the
        // answer (Wi-Fi with a non-empty trusted list).
        List<String> trusted = wifi && unmetered
                ? trustedSsids(context)
                : Collections.emptyList();
        String ssid = wifi && unmetered && !trusted.isEmpty()
                ? currentSsid(context) : null;
        return autoSyncAllowed(unmetered, wifi, ssid, trusted);
    }
}
