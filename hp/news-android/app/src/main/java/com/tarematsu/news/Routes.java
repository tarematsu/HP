package com.tarematsu.news;

import java.nio.charset.StandardCharsets;

/**
 * Connection destinations that must not sit in the APK as
 * plaintext strings: the homepanel-cloud endpoints (assets /
 * card usage / environment), the XXX destination and its
 * manga / novel sites, and the self-update manifest route.
 * Stored XOR-obfuscated and decoded at runtime; nothing
 * here is ever shown in settings or UI.
 * Public reading sources (news, weather, Kakuyomu, mail)
 * are not routes to Muse / the cloud and stay plain.
 */
final class Routes {
    private static final String KEY = "kurashi-routes-v1";

    private static final int[] CLOUD_BASE = {3,1,6,17,0,82,70,2,26,0,24,17,21,18,67,19,93,70,22,30,14,6,12,71,89,19,29,16,25,4,7,94,3,31,28,26,0,10,22,26,26,3,22,10,3};
    private static final int[] ASSETS_PATH = {68,3,67,78,18,27,26,72,6,28};
    private static final int[] CARD_USAGE_PATH = {68,3,67,78,16,9,27,73,95,26,6,21,2,22};
    private static final int[] ENVIRONMENT_PATH = {68,3,67,78,22,6,31,68,0,0,27,25,0,29,89};
    private static final int[] AI_NEWS_PATH = {68,3,67,78,18,1,68,67,23,24,6};
    private static final int[] WEATHER_PATH = {68,3,67,78,4,13,8,89,26,10,7};
    private static final int[] FELIS_INBOX_PATH = {68,3,67,78,21,13,5,68,1,66,28,26,7,28,85};
    private static final int[] LOCAL_LLM_PATH = {68,3,67,78,31,7,10,76,30,66,25,24,8};
    // llm-local-direct-v1: tablet bridge on the home LAN.
    private static final int[] LOCAL_DIRECT_URL = {3,1,6,17,73,71,70,28,75,93,91,69,83,75,3,66,1,69,66,64,91,66,95,90,25,67,64,3,69,74,31,66,21,80,7,88,30,13,30};
    private static final int[] PAIRING_REGISTER_PATH = {68,3,67,78,3,9,0,95,27,1,18,91,23,22,74,31,66,31,16,0};
    private static final int[] MANIFEST_PATH = {68,3,67,78,24,29,27,76,1,7,28,89,16,3,73,23,69,14,90,31,0,29,1,15,72,1,27};
    private static final int[] MANGA1_URL = {3,1,6,17,0,82,70,2,28,7,16,26,17,18,68,88,95,14,1,93,13,18,6,14,88,19,8,16,91,15,18,93,23,95,14,6,23,78,76,27,6,95,6,82,5,27,21,6,65,23,67,70,2,23,4,24};
    private static final int[] MANGA2_URL = {3,1,6,17,0,82,70,2,5,24,2,90,8,18,67,17,80,7,16,19,19,93,10,5,66,21,64};
    private static final int[] MANGA3_URL = {3,1,6,17,0,82,70,2,31,0,24,27,11,94,74,23,31,7,20,93,17,28,24,28,65,19,29,28,0,28,92};
    private static final int[] MANGA1_HOST = {5,29,23,15,7,9,0,3,28,10,1};
    private static final int[] MANGA2_HOST = {6,20,28,6,18,4,12,76,0,65,23,24,10,20};
    private static final int[] MANGA3_HOST = {6,26,31,14,29,69,14,76,92,3,20};
    // manga4-v1
    private static final int[] MANGA4_URL = {3,1,6,17,0,82,70,2,26,6,1,27,8,26,3,26,80,68,5,29,17,6,4,8,95,93,24,16,17,14,94,76,26,93,69,29,6,12,31};
    private static final int[] MANGA4_HOST = {3,28,6,14,30,1,71,65,19};
    private static final int[] NOVEL_API = {3,1,6,17,0,82,70,2,19,31,28,90,22,10,66,5,84,31,0,92,2,28,5,70,67,29,25,16,24,84,75,76,6,88,68,20,2,8,92};
    private static final int[] NOVEL_WORK_BASE = {3,1,6,17,0,82,70,2,28,0,3,17,9,66,21,88,66,18,26,1,4,7,29,71,78,29,2,90};
    private static final int[] NOVEL_FALLBACK_1 = {3,1,6,17,0,82,70,2,28,0,3,17,9,66,21,88,66,18,26,1,4,7,29,71,78,29,2};
    private static final int[] NOVEL_FALLBACK_2 = {3,1,6,17,0,82,70,2,28,0,22,90,22,10,66,5,84,31,0,92,2,28,5};
    private static final int[] NOVEL_HOST_SUFFIX = {69,6,11,14,0,13,29,88,92,12,26,25};
    private static final int[] NOVEL_HOST = {24,12,29,18,22,28,28,3,17,0,24};

    private Routes() {}

    private static String decode(int[] data) {
        byte[] key = KEY.getBytes(StandardCharsets.UTF_8);
        byte[] raw = new byte[data.length];
        for (int i = 0; i < data.length; i++) {
            raw[i] = (byte) (data[i] ^ key[i % key.length]);
        }
        return new String(raw, StandardCharsets.UTF_8);
    }

    static String cloudBase() {
        return decode(CLOUD_BASE);
    }

    /** XXX tab destination (video player on homepanel-cloud). */
    static String xxxUrl() {
        return cloudBase() + "/";
    }

    static String assetsUrl() {
        return cloudBase() + decode(ASSETS_PATH);
    }

    static String cardUsageUrl() {
        return cloudBase() + decode(CARD_USAGE_PATH);
    }

    static String environmentUrl() {
        return cloudBase() + decode(ENVIRONMENT_PATH);
    }


 
    static String aiNewsUrl() {
        return cloudBase() + decode(AI_NEWS_PATH);
    }

 
    static String weatherUrl() {
        return cloudBase() + decode(WEATHER_PATH);
    }

    static String felisInboxUrl() {
        return cloudBase() + decode(FELIS_INBOX_PATH);
    }

    static String localLlmUrl() {
        return cloudBase() + decode(LOCAL_LLM_PATH);
    }

    /** llm-local-direct-v1: bridge mailbox on the LAN. */
    static String localDirectUrl() {
        return decode(LOCAL_DIRECT_URL);
    }

    /** lan-sync-v1: bridge origin (mailbox path stripped). */
    static String localDirectBase() {
        String url = localDirectUrl();
        int path = url.indexOf("/v1/");
        return path < 0 ? url : url.substring(0, path);
    }

    static String pairingRegisterUrl() {
        return cloudBase() + decode(PAIRING_REGISTER_PATH);
    }

    static String manifestUrl() {
        return cloudBase() + decode(MANIFEST_PATH);
    }

    static String[] mangaUrls() {
        return new String[] {
                decode(MANGA1_URL), decode(MANGA2_URL),
                decode(MANGA3_URL), decode(MANGA4_URL)};
    }

    static String[] mangaHosts() {
        return new String[] {
                decode(MANGA1_HOST), decode(MANGA2_HOST),
                decode(MANGA3_HOST), decode(MANGA4_HOST)};
    }

    static String novelApi() {
        return decode(NOVEL_API);
    }

    static String novelWorkBase() {
        return decode(NOVEL_WORK_BASE);
    }

    static String[] novelFallbackOrigins() {
        return new String[] {
                decode(NOVEL_FALLBACK_1),
                decode(NOVEL_FALLBACK_2)};
    }

    static boolean isNovelHost(String host) {
        return host != null
                && (host.equals(decode(NOVEL_HOST))
                        || host.endsWith(
                                decode(NOVEL_HOST_SUFFIX)));
    }
}
