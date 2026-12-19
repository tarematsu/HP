package com.tarematsu.news;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Set;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Standalone Gmail access from the device: IMAP over TLS
 * (imap.gmail.com:993) with a Google app password, no Muse /
 * cloud intermediary. The app password is entered once in the
 * メール tab setup (or settings), stored AES-GCM encrypted with
 * an Android Keystore key, and only ever sent to Google.
 *
 * Read-only by construction: BODY.PEEK fetches never mark mail
 * as read, and no STORE/EXPUNGE/APPEND commands are issued.
 *
 * OAuth was rejected for this personal sideloaded app: it needs
 * a Google Cloud project + consent screen, gmail.readonly is a
 * restricted scope (verification for public use), and refresh
 * tokens issued while the consent screen is in "testing" expire
 * after 7 days. An app password needs one generation + paste.
 */
final class GmailImap {
    private static final String HOST = "imap.gmail.com";
    private static final int PORT = 993;
    private static final String PREFS = "gmail-imap";
    private static final String KEY_EMAIL = "email";
    private static final String KEY_PASSWORD_ENC = "passwordEnc";
    private static final String KEYSTORE_ALIAS = "kurashi-gmail";
    /** Inbox messages shown in the メール tab. */
    static final int INBOX_LIMIT = 100;
    /** Per-message fetch cap; text parts sit early in practice. */
    private static final int MESSAGE_CAP_BYTES = 192 * 1024;
    private static final int BODY_CAP_CHARS = 20_000;

    private GmailImap() {}

    // ---------- credentials ----------

    // isConfigured decrypts both credentials; it runs on
    // every mail-tab switch (twice), so cache the answer
    // until the account generation moves (save/delete).
    private static volatile int configuredGeneration = -1;
    private static volatile boolean configuredCache;

    static boolean isConfigured(Context context) {
        int generation = ACCOUNT_GENERATION.get();
        if (generation == configuredGeneration) {
            return configuredCache;
        }
        boolean configured = !email(context).isEmpty()
                && password(context) != null;
        configuredCache = configured;
        configuredGeneration = generation;
        return configured;
    }

    /**
     * Type-safe prefs read: a value stored under the wrong type
     * (corrupt/backup-restored prefs) must read as absent, not
     * throw ClassCastException from getString on every mail
     * path. Deliberately not under ACCOUNT_LOCK: fetchInbox
     * holds INBOX_LOCK while connecting (which reads these),
     * and save/delete hold ACCOUNT_LOCK while waiting on
     * INBOX_LOCK in resetAccountState, so locking reads here
     * would deadlock the two.
     */
    private static String stringPref(Context context, String key) {
        try {
            String value = prefs(context).getString(key, "");
            return value == null ? "" : value;
        } catch (ClassCastException e) {
            return "";
        }
    }

    static String email(Context context) {
        // Encrypted at rest like the app password; a legacy
        // plaintext address is migrated on first read.
        return KeystoreCrypto.loadSecret(prefs(context),
                KEY_EMAIL,
                KeystoreCrypto.forAlias(KEYSTORE_ALIAS)).trim();
    }

    // Bumped on every account save/delete so a slow delete
    // thread started before a re-save cannot wipe the new
    // account, and stale IDLE/pool connections are dropped.
    // Mutated only under ACCOUNT_LOCK; the atomic get lets
    // callers capture it without taking the lock.
    private static final java.util.concurrent.atomic.AtomicInteger
            ACCOUNT_GENERATION =
            new java.util.concurrent.atomic.AtomicInteger();

    /**
     * Serializes account save/delete end to end: generation
     * check, prefs write, generation bump, connection/cache
     * reset, and the caller's account-state cleanup callback
     * all happen inside it, so a delete that loses the race
     * to a re-save can never wipe the new account's state,
     * and a save whose connection check straddled a delete
     * cannot resurrect the deleted account.
     */
    private static final Object ACCOUNT_LOCK = new Object();

    static int accountGeneration() {
        return ACCOUNT_GENERATION.get();
    }

    static boolean saveCredentials(Context context, String email,
            String appPassword) throws Exception {
        return saveCredentials(context, email, appPassword,
                accountGeneration(), null);
    }

    /**
     * Save only if the account generation is still
     * {@code expectedGeneration} (captured before the slow
     * connection check): a delete or another save in between
     * makes this return false without touching prefs.
     * {@code onAccountChanged} runs under ACCOUNT_LOCK when
     * the address actually changed, so its cleanup cannot
     * race a later delete/re-save either.
     */
    static boolean saveCredentials(Context context, String email,
            String appPassword, int expectedGeneration,
            Runnable onAccountChanged) throws Exception {
        String cleaned = appPassword.replaceAll("\\s+", "");
        // Keystore work outside the lock; only the state
        // transition itself is serialized.
        String encrypted = encrypt(cleaned);
        String encryptedEmail = encrypt(email.trim());
        synchronized (ACCOUNT_LOCK) {
            if (accountGeneration() != expectedGeneration) {
                return false;
            }
            boolean changed = !email(context).equalsIgnoreCase(
                    email.trim());
            prefs(context).edit()
                    .putString(KEY_EMAIL + "Enc", encryptedEmail)
                    .remove(KEY_EMAIL)
                    .putString(KEY_PASSWORD_ENC, encrypted)
                    .apply();
            ACCOUNT_GENERATION.incrementAndGet();
            if (changed) {
                resetAccountState(context);
                runCleanup(onAccountChanged);
            }
            return true;
        }
    }

    /** Drop pooled/IDLE connections and the inbox cache, which
     *  all belong to the previous account. */
    static void resetAccountState(Context context) {
        closeIdle();
        synchronized (INBOX_LOCK) {
            memoryCache = null;
            bumpInboxCacheVersion();
            closePooledLocked();
            // Base snapshot, delta journal and their tmp
            // files all hold the old account's bodies.
            for (String name : new String[]{INBOX_CACHE_FILE,
                    INBOX_CACHE_FILE + ".tmp",
                    INBOX_JOURNAL_FILE,
                    INBOX_JOURNAL_FILE + ".tmp"}) {
                new File(context.getFilesDir(), name).delete();
            }
        }
    }

    static boolean clearCredentials(Context context) {
        return clearCredentials(context, accountGeneration(),
                null);
    }

    /**
     * Delete only if the generation still matches the one
     * captured when the user tapped delete; returns whether
     * anything was actually cleared. {@code onCleared} (the
     * caller's watermark/read-ids/article cleanup) runs under
     * ACCOUNT_LOCK and only on an actual clear, so a delete
     * thread delayed past a re-save leaves the new account
     * and all of its state untouched.
     */
    static boolean clearCredentials(Context context,
            int expectedGeneration, Runnable onCleared) {
        synchronized (ACCOUNT_LOCK) {
            if (accountGeneration() != expectedGeneration) {
                return false;
            }
            ACCOUNT_GENERATION.incrementAndGet();
            prefs(context).edit().clear().apply();
            resetAccountState(context);
            runCleanup(onCleared);
            return true;
        }
    }

    /** Cleanup callback under ACCOUNT_LOCK; its failure must
     *  not fail the already-completed save/delete. */
    private static void runCleanup(Runnable cleanup) {
        if (cleanup == null) return;
        try {
            cleanup.run();
        } catch (Exception ignored) {
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS,
                Context.MODE_PRIVATE);
    }

    private static String password(Context context) {
        String enc = stringPref(context, KEY_PASSWORD_ENC);
        if (enc.isEmpty()) return null;
        try {
            return decrypt(enc);
        } catch (Exception e) {
            return null;
        }
    }

    private static String encrypt(String plain) throws Exception {
        return KeystoreCrypto.encrypt(KEYSTORE_ALIAS, plain);
    }

    private static String decrypt(String encoded) throws Exception {
        return KeystoreCrypto.decrypt(KEYSTORE_ALIAS, encoded);
    }

    // ---------- public fetches ----------

    /** Verify credentials; returns inbox message count. */
    static int testConnection(Context context) throws Exception {
        try (Client client = connect(context)) {
            client.select("INBOX");
            return client.exists;
        }
    }

    /** Verify not-yet-saved credentials, so a typo cannot
     *  overwrite a working account. */
    static int testCredentials(String email, String appPassword)
            throws Exception {
        Client client = new Client();
        try {
            client.open(email.trim(),
                    appPassword.replaceAll("\\s+", ""));
            client.select("INBOX");
            return client.exists;
        } finally {
            client.close();
        }
    }

    // ---------- inbox snapshot (incremental) ----------
    //
    // Refresh used to SEARCH ALL and re-download the newest 100
    // messages with bodies (BODY.PEEK[]<0.192KB> each) on every
    // tap, which made the update button feel slow. Now the
    // window is read with one lightweight sequence FETCH
    // (UID FLAGS INTERNALDATE for the last 100), bodies are
    // downloaded only for UIDs not already in the on-device
    // cache, and the TLS+LOGIN connection is pooled for a few
    // minutes so repeat refreshes skip the handshake. A refresh
    // with no new mail is one SELECT + one small FETCH.

    private static final String INBOX_CACHE_FILE =
            "mail-inbox-cache.json";
    // Delta journal beside the base snapshot: each change
    // (new body / flag flip / window drop) appends one
    // AES-GCM line instead of re-encrypting and rewriting
    // the whole ~100-body cache on every IDLE push. The
    // journal is compacted back into the base once it grows
    // past the thresholds below, so the whole-file rewrite
    // is amortized over dozens of changes. Every record is
    // encrypted exactly like the base; there is no plaintext
    // form at any point.
    private static final String INBOX_JOURNAL_FILE =
            "mail-inbox-cache.journal";
    private static final long JOURNAL_COMPACT_BYTES =
            512L * 1024;
    private static final int JOURNAL_COMPACT_RECORDS = 64;
    private static final long JOURNAL_MAX_BYTES =
            16L * 1024 * 1024;
    private static final Object INBOX_LOCK = new Object();
    private static Client pooledClient;
    private static long pooledLastUsedMs;
    // 20 min: manual refreshes are usually minutes apart, and a
    // 4-minute pool meant almost every tap paid TLS+LOGIN again.
    // A dead pooled socket is detected with a 3s fail-fast below.
    private static final long POOLED_MAX_IDLE_MS = 20L * 60 * 1000;
    // Parsed inbox cache kept in memory: re-reading and
    // re-parsing the ~100-body JSON file on every refresh was
    // pure latency on the update-button path.
    private static InboxCache memoryCache;
    // Bumped whenever the in-memory inbox cache changes
    // (load, delta append, merge, flag patch, reset), so
    // readers can cache derived rows (the mail list) and
    // rebuild them only when the cache actually moved
    // instead of re-parsing 100 bodies per list load.
    private static volatile long inboxCacheVersion;

    static long inboxCacheVersion() {
        return inboxCacheVersion;
    }

    private static void bumpInboxCacheVersion() {
        inboxCacheVersion++;
    }

    /** First sequence number of the newest-INBOX_LIMIT window. */
    static int windowStart(int exists) {
        return Math.max(1, exists - INBOX_LIMIT + 1);
    }

    /** Window UIDs whose bodies are not cached yet, in order. */
    static List<Long> missingUids(List<Long> windowUids,
            Set<Long> cachedUids) {
        List<Long> missing = new ArrayList<>();
        for (Long uid : windowUids) {
            if (!cachedUids.contains(uid)) missing.add(uid);
        }
        return missing;
    }

    private static void closePooledLocked() {
        if (pooledClient != null) {
            pooledClient.close();
            pooledClient = null;
        }
    }

    private static final class InboxCache {
        long uidValidity;
        final Map<Long, JSONObject> byUid = new HashMap<>();
        // Delta-journal size as last loaded/appended, for
        // the compaction decision without stat-ing per mail.
        long journalBytes;
        int journalRecords;
        // Generation stamped into the base snapshot and
        // every delta record. A whole-base rewrite bumps
        // it, so journal lines written against an older
        // base (crash before the journal delete, or a
        // downgrade rewriting the base without knowing the
        // journal) are recognised as stale and dropped
        // instead of resurrecting deleted mail.
        long journalGen;
    }

    /** True when a delta belongs to the loaded base. */
    static boolean deltaGenMatches(long baseGen,
            JSONObject delta) {
        return delta.optLong("gen", 0) == baseGen;
    }

    /** True when the delta journal should fold into the base. */
    static boolean shouldCompactJournal(long journalBytes,
            int journalRecords) {
        return journalBytes > JOURNAL_COMPACT_BYTES
                || journalRecords > JOURNAL_COMPACT_RECORDS;
    }

    /**
     * Erase pre-encryption plaintext at app launch: the
     * stored address and the inbox cache file, even if the
     * mail tab is never opened again.
     */
    static void migrateLegacyStorage(Context context) {
        try {
            if (prefs(context).contains(KEY_EMAIL)) {
                email(context);
            }
            File file = new File(context.getFilesDir(),
                    INBOX_CACHE_FILE);
            if (file.exists() && file.length() > 0) {
                try (InputStream in = new FileInputStream(file)) {
                    if (in.read() == '{') {
                        synchronized (INBOX_LOCK) {
                            loadInboxCache(context);
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
    }

    private static InboxCache loadInboxCache(Context context) {
        if (memoryCache != null) return memoryCache;
        InboxCache cache = new InboxCache();
        File file = new File(context.getFilesDir(),
                INBOX_CACHE_FILE);
        try (InputStream in = new BufferedInputStream(
                new FileInputStream(file))) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int read;
            while ((read = in.read(buffer)) >= 0) {
                out.write(buffer, 0, read);
                if (out.size() > 32 * 1024 * 1024) {
                    // Oversized cache: delete it instead of
                    // re-reading and discarding it every process.
                    file.delete();
                    throw new IOException("inbox cache oversized");
                }
            }
            String text = out.toString(
                    StandardCharsets.UTF_8.name());
            boolean legacyPlaintext = text.startsWith("{");
            if (!legacyPlaintext) {
                text = decrypt(text.trim());
            }
            JSONObject root = new JSONObject(text);
            if (legacyPlaintext) {
                // Pre-encryption cache: rewrite encrypted now
                // (a failed encryption keeps the plaintext
                // for the next launch instead of losing it).
                saveInboxCache(context,
                        root.optLong("uidValidity", 0),
                        root.optJSONArray("messages") == null
                                ? new JSONArray()
                                : root.optJSONArray("messages"),
                        false, 0);
            }
            cache.uidValidity = root.optLong("uidValidity", 0);
            cache.journalGen = root.optLong("journalGen", 0);
            JSONArray messages = root.optJSONArray("messages");
            if (messages != null) {
                for (int i = 0; i < messages.length(); i++) {
                    JSONObject mail = messages.optJSONObject(i);
                    if (mail == null) continue;
                    long uid = mail.optLong("id", 0);
                    if (uid > 0) cache.byUid.put(uid, mail);
                }
                trimCacheLocked(cache);
            }
        } catch (Exception ignored) {
            // Missing/corrupt base: the journal deltas below
            // still apply onto an empty cache, and the next
            // window refresh refetches whatever bodies are
            // missing.
            cache.byUid.clear();
            cache.uidValidity = 0;
        }
        replayJournalLocked(context, cache);
        memoryCache = cache;
        bumpInboxCacheVersion();
        return cache;
    }

    /**
     * Replay encrypted delta lines over the base snapshot.
     * A torn final line (crash mid-append) stops the replay
     * and is truncated away so later appends stay reachable;
     * the mail it carried is refetched by the next refresh.
     */
    private static void replayJournalLocked(Context context,
            InboxCache cache) {
        File journal = new File(context.getFilesDir(),
                INBOX_JOURNAL_FILE);
        try {
            if (!journal.exists() || journal.length() == 0) {
                return;
            }
            if (journal.length() > JOURNAL_MAX_BYTES) {
                // Compaction must have been failing for a long
                // time; drop the journal rather than parsing
                // it on every process start.
                journal.delete();
                return;
            }
            List<String> validLines = new ArrayList<>();
            boolean torn = false;
            try (java.io.BufferedReader reader =
                    new java.io.BufferedReader(
                            new java.io.InputStreamReader(
                                    new FileInputStream(journal),
                                    StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.trim().isEmpty()) continue;
                    try {
                        JSONObject delta = new JSONObject(
                                decrypt(line.trim()));
                        if (!deltaGenMatches(cache.journalGen,
                                delta)) {
                            torn = true;
                            break;
                        }
                        cache.uidValidity = applyInboxDelta(
                                cache.byUid, cache.uidValidity,
                                delta);
                        validLines.add(line);
                    } catch (Exception e) {
                        torn = true;
                        break;
                    }
                }
            }
            trimCacheLocked(cache);
            if (torn) {
                truncateJournalLocked(context, validLines);
                long bytes = 0;
                for (String line : validLines) {
                    bytes += line.length() + 1;
                }
                cache.journalBytes = bytes;
            } else {
                cache.journalBytes = journal.length();
            }
            cache.journalRecords = validLines.size();
        } catch (Exception ignored) {
            // Journal is an optimisation layer over the base;
            // a read failure just means a fuller refetch.
        }
    }

    /** Rewrite the journal with only its valid prefix lines
     *  (ciphertext copied verbatim, never decrypted here). */
    private static void truncateJournalLocked(Context context,
            List<String> validLines) {
        File journal = new File(context.getFilesDir(),
                INBOX_JOURNAL_FILE);
        File tmp = new File(context.getFilesDir(),
                INBOX_JOURNAL_FILE + ".tmp");
        try {
            try (FileOutputStream out =
                    new FileOutputStream(tmp)) {
                for (String line : validLines) {
                    out.write(line.getBytes(
                            StandardCharsets.UTF_8));
                    out.write('\n');
                }
                out.getFD().sync();
            }
            if (!tmp.renameTo(journal)) {
                tmp.delete();
                journal.delete();
            }
        } catch (Exception ignored) {
            tmp.delete();
            journal.delete();
        }
    }

    /**
     * Apply one delta record {uidValidity, upserts:[message],
     * patches:[{id,unread}], deletes:[uid]} to the cache map;
     * returns the resulting UIDVALIDITY. A delta from a new
     * UIDVALIDITY resets the map first (the mailbox was
     * recreated; old UIDs mean different mail).
     */
    static long applyInboxDelta(Map<Long, JSONObject> byUid,
            long currentUidValidity, JSONObject delta) {
        long validity = delta.optLong("uidValidity", 0);
        if (validity != 0 && validity != currentUidValidity) {
            byUid.clear();
            currentUidValidity = validity;
        }
        JSONArray upserts = delta.optJSONArray("upserts");
        if (upserts != null) {
            for (int i = 0; i < upserts.length(); i++) {
                JSONObject mail = upserts.optJSONObject(i);
                if (mail == null) continue;
                long uid = mail.optLong("id", 0);
                if (uid > 0) byUid.put(uid, mail);
            }
        }
        JSONArray patches = delta.optJSONArray("patches");
        if (patches != null) {
            for (int i = 0; i < patches.length(); i++) {
                JSONObject patch = patches.optJSONObject(i);
                if (patch == null) continue;
                JSONObject mail =
                        byUid.get(patch.optLong("id", 0));
                if (mail == null) continue;
                try {
                    mail.put("unread",
                            patch.optBoolean("unread", false));
                } catch (Exception ignored) {
                }
            }
        }
        JSONArray deletes = delta.optJSONArray("deletes");
        if (deletes != null) {
            for (int i = 0; i < deletes.length(); i++) {
                byUid.remove(deletes.optLong(i, 0));
            }
        }
        return currentUidValidity;
    }

    /** Fresh message JSONs that differ from the cached copy
     *  (or are not cached yet): only these need a delta. */
    static List<JSONObject> changedUpserts(
            Map<Long, JSONObject> cached,
            List<JSONObject> fresh) {
        List<JSONObject> changed = new ArrayList<>();
        for (JSONObject mail : fresh) {
            long uid = mail.optLong("id", 0);
            if (uid <= 0) continue;
            JSONObject existing = cached.get(uid);
            if (existing == null
                    || !existing.toString()
                            .equals(mail.toString())) {
                changed.add(mail);
            }
        }
        return changed;
    }

    /**
     * Append one encrypted delta record and compact when the
     * journal outgrows its thresholds. Caller holds
     * INBOX_LOCK and has already applied the change to the
     * in-memory cache. Failure only loses the on-disk copy;
     * the next refresh refetches (no plaintext fallback).
     */
    private static void appendInboxDeltaLocked(Context context,
            InboxCache cache, JSONObject delta) {
        bumpInboxCacheVersion();
        try {
            String line = encrypt(delta.toString()) + "\n";
            File journal = new File(context.getFilesDir(),
                    INBOX_JOURNAL_FILE);
            try (FileOutputStream out =
                    new FileOutputStream(journal, true)) {
                out.write(line.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
            cache.journalBytes += line.length();
            cache.journalRecords++;
            if (shouldCompactJournal(cache.journalBytes,
                    cache.journalRecords)
                    && saveInboxCache(context,
                            cache.uidValidity,
                            cacheArrayLocked(cache), true,
                            cache.journalGen + 1)) {
                cache.journalGen++;
                cache.journalBytes = 0;
                cache.journalRecords = 0;
            }
        } catch (Exception ignored) {
            // Cache persistence is an optimisation.
        }
    }

    /** Delta record skeleton for one cache change. */
    private static JSONObject inboxDelta(long uidValidity,
            long gen, List<JSONObject> upserts,
            JSONArray patches, List<Long> deletes)
            throws Exception {
        JSONObject delta = new JSONObject();
        delta.put("uidValidity", uidValidity);
        delta.put("gen", gen);
        JSONArray upsertArray = new JSONArray();
        for (JSONObject mail : upserts) upsertArray.put(mail);
        delta.put("upserts", upsertArray);
        if (patches != null && patches.length() > 0) {
            delta.put("patches", patches);
        }
        JSONArray deleteArray = new JSONArray();
        for (Long uid : deletes) deleteArray.put(uid.longValue());
        delta.put("deletes", deleteArray);
        return delta;
    }

    /**
     * Inbox snapshot from the on-device cache only (no network):
     * mail prefetched at notification time is visible the moment
     * the tab opens, before any refresh completes.
     */
    static JSONObject cachedInboxSnapshot(Context context) {
        synchronized (INBOX_LOCK) {
            InboxCache cache = loadInboxCache(context);
            List<JSONObject> messages =
                    new ArrayList<>(cache.byUid.values());
            messages.sort((a, b) -> Long.compare(
                    b.optLong("dateMs", 0), a.optLong("dateMs", 0)));
            JSONArray array = new JSONArray();
            for (JSONObject mail : messages) array.put(mail);
            JSONObject snapshot = new JSONObject();
            try {
                snapshot.put("messages", array);
                snapshot.put("uidValidity", cache.uidValidity);
            } catch (Exception ignored) {
            }
            return snapshot;
        }
    }

    /**
     * Merge freshly fetched messages (bodies included) into the
     * inbox cache, keeping the newest INBOX_LIMIT by UID. Used
     * by the notification path so a tapped notification opens
     * with the body already on device. Returns merged count.
     */
    static int mergeIntoInboxCache(Context context,
            long uidValidity, List<Message> fresh) {
        if (fresh == null || fresh.isEmpty()) return 0;
        synchronized (INBOX_LOCK) {
            InboxCache cache = loadInboxCache(context);
            List<JSONObject> freshJson = new ArrayList<>();
            for (Message message : fresh) {
                try {
                    freshJson.add(message.toJson());
                } catch (Exception ignored) {
                }
            }
            int merged = freshJson.size();
            if (cache.uidValidity != uidValidity) {
                // Mailbox recreated: full base rewrite, the
                // journal of the old validity is discarded.
                cache.byUid.clear();
                cache.uidValidity = uidValidity;
                for (JSONObject mail : freshJson) {
                    cache.byUid.put(mail.optLong("id", 0), mail);
                }
                trimCacheLocked(cache);
                if (saveInboxCache(context, cache.uidValidity,
                        cacheArrayLocked(cache), true,
                        cache.journalGen + 1)) {
                    cache.journalGen++;
                    cache.journalBytes = 0;
                    cache.journalRecords = 0;
                }
                return merged;
            }
            List<JSONObject> upserts =
                    changedUpserts(cache.byUid, freshJson);
            for (JSONObject mail : upserts) {
                cache.byUid.put(mail.optLong("id", 0), mail);
            }
            List<Long> deletes = trimCacheLocked(cache);
            if (!upserts.isEmpty() || !deletes.isEmpty()) {
                try {
                    appendInboxDeltaLocked(context, cache,
                            inboxDelta(uidValidity,
                                    cache.journalGen, upserts,
                                    null, deletes));
                } catch (Exception ignored) {
                }
            }
            return merged;
        }
    }

    /** Trim to the newest INBOX_LIMIT; returns removed UIDs. */
    private static List<Long> trimCacheLocked(InboxCache cache) {
        List<Long> removed = new ArrayList<>();
        if (cache.byUid.size() <= INBOX_LIMIT) return removed;
        List<Long> uids = new ArrayList<>(cache.byUid.keySet());
        Collections.sort(uids);
        int excess = cache.byUid.size() - INBOX_LIMIT;
        for (int i = 0; i < excess; i++) {
            cache.byUid.remove(uids.get(i));
            removed.add(uids.get(i));
        }
        return removed;
    }

    private static JSONArray cacheArrayLocked(InboxCache cache) {
        List<JSONObject> messages =
                new ArrayList<>(cache.byUid.values());
        messages.sort((a, b) -> Long.compare(
                b.optLong("dateMs", 0), a.optLong("dateMs", 0)));
        JSONArray array = new JSONArray();
        for (JSONObject mail : messages) array.put(mail);
        return array;
    }

    /**
     * Whole-base rewrite (compaction / UIDVALIDITY reset /
     * legacy migration only; per-change writes go through
     * the delta journal). Returns whether the base landed;
     * the journal is deleted only after a successful base
     * write that already includes its deltas.
     */
    private static boolean saveInboxCache(Context context,
            long uidValidity, JSONArray messages,
            boolean clearJournal, long journalGen) {
        try {
            JSONObject root = new JSONObject();
            root.put("uidValidity", uidValidity);
            root.put("journalGen", journalGen);
            root.put("messages", messages);
            File file = new File(context.getFilesDir(),
                    INBOX_CACHE_FILE);
            File tmp = new File(context.getFilesDir(),
                    INBOX_CACHE_FILE + ".tmp");
            // Whole-file AES-GCM: bodies/subjects/senders are
            // never plaintext on disk. Encryption failure
            // skips the cache write (no plaintext fallback).
            String encoded = encrypt(root.toString());
            try (FileOutputStream out =
                    new FileOutputStream(tmp)) {
                out.write(encoded
                        .getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
            if (!tmp.renameTo(file)) {
                tmp.delete();
                return false;
            }
            if (clearJournal) {
                new File(context.getFilesDir(),
                        INBOX_JOURNAL_FILE).delete();
            }
            return true;
        } catch (Exception ignored) {
            // Cache is an optimisation; refresh still succeeded.
            return false;
        }
    }

    /**
     * Latest inbox messages in the snapshot shape NewsStore
     * already renders: {messages:[{id,from,subject,snippet,body,
     * dateMs,unread,attachments}]} newest first. Incremental:
     * only new UIDs download bodies (see above).
     */
    static JSONObject fetchInboxSnapshot(Context context)
            throws Exception {
        synchronized (INBOX_LOCK) {
            InboxCache cache = loadInboxCache(context);
            boolean reused = pooledClient != null
                    && System.currentTimeMillis() - pooledLastUsedMs
                            < POOLED_MAX_IDLE_MS;
            if (!reused) closePooledLocked();
            try {
                if (pooledClient == null) {
                    pooledClient = connect(context);
                } else {
                    // Fail fast if the pooled socket died while
                    // idle; restored after SELECT succeeds.
                    pooledClient.setTimeout(3000);
                }
                JSONObject snapshot = fetchInboxWith(
                        context, pooledClient, cache);
                pooledLastUsedMs = System.currentTimeMillis();
                return snapshot;
            } catch (Exception e) {
                closePooledLocked();
                if (!reused) throw e;
                // Stale pooled connection: one fresh retry.
                pooledClient = connect(context);
                try {
                    JSONObject snapshot = fetchInboxWith(
                            context, pooledClient, cache);
                    pooledLastUsedMs =
                            System.currentTimeMillis();
                    return snapshot;
                } catch (Exception retryError) {
                    closePooledLocked();
                    throw retryError;
                }
            }
        }
    }

    private static JSONObject fetchInboxWith(Context context,
            Client client, InboxCache cache) throws Exception {
        client.select("INBOX");
        client.setTimeout(30000);
        List<Client.FetchPart> window = client.fetchWindowMeta();
        boolean validityChanged =
                cache.uidValidity != client.uidValidity;
        if (validityChanged) {
            cache.byUid.clear();
            cache.uidValidity = client.uidValidity;
        }
        List<Long> windowUids = new ArrayList<>();
        for (Client.FetchPart part : window) {
            windowUids.add(part.uid);
        }
        List<Long> missing = missingUids(
                windowUids, cache.byUid.keySet());
        List<JSONObject> upserts = new ArrayList<>();
        for (Message message : client.fetch(missing)) {
            JSONObject json = message.toJson();
            cache.byUid.put(message.uid, json);
            upserts.add(json);
        }
        // Drop messages that fell out of the newest-100
        // window (or were deleted/archived server-side) so
        // the cache does not grow stale entries.
        Set<Long> windowSet = new HashSet<>(windowUids);
        List<Long> deletes = new ArrayList<>();
        for (Long uid : new ArrayList<>(cache.byUid.keySet())) {
            if (!windowSet.contains(uid)) {
                cache.byUid.remove(uid);
                deletes.add(uid);
            }
        }
        JSONArray patches = new JSONArray();
        List<JSONObject> messages = new ArrayList<>();
        for (Client.FetchPart part : window) {
            JSONObject mail = cache.byUid.get(part.uid);
            if (mail == null) continue;
            // Flags are authoritative from the window FETCH;
            // on-device read state is applied by the caller.
            boolean unread = !part.flags.contains("\\Seen");
            if (mail.optBoolean("unread", false) != unread) {
                mail.put("unread", unread);
                // A just-fetched body already rides in the
                // upsert with its final flag; only cached
                // rows need a (tiny) flag patch record.
                if (!upserts.contains(mail)) {
                    JSONObject patch = new JSONObject();
                    patch.put("id", part.uid);
                    patch.put("unread", unread);
                    patches.put(patch);
                }
            }
            messages.add(mail);
        }
        messages.sort((a, b) -> Long.compare(
                b.optLong("dateMs", 0), a.optLong("dateMs", 0)));
        JSONArray array = new JSONArray();
        for (JSONObject mail : messages) array.put(mail);
        // Persist only the change: a flag flip or one new
        // body appends one small encrypted delta instead of
        // re-encrypting all ~100 bodies; a no-change refresh
        // writes nothing. Only a UIDVALIDITY reset rewrites
        // the whole base (and drops the old journal).
        if (validityChanged) {
            if (saveInboxCache(context, client.uidValidity,
                    array, true, cache.journalGen + 1)) {
                cache.journalGen++;
                cache.journalBytes = 0;
                cache.journalRecords = 0;
            }
        } else if (!upserts.isEmpty() || !deletes.isEmpty()
                || patches.length() > 0) {
            appendInboxDeltaLocked(context, cache,
                    inboxDelta(client.uidValidity,
                            cache.journalGen, upserts,
                            patches, deletes));
        }
        JSONObject snapshot = new JSONObject();
        snapshot.put("messages", array);
        snapshot.put("uidValidity", client.uidValidity);
        return snapshot;
    }

    /**
     * New unread mail since a UID watermark (for notifications).
     * Returns messages ascending by UID; caller advances the
     * watermark to the mailbox UIDNEXT-1 it also returns via
     * {@code watermarkOut[0]}. First run (watermark 0) returns
     * nothing and only sets the watermark.
     */
    static List<Message> fetchNewUnread(Context context,
            long uidValidity, long watermarkUid, long[] watermarkOut)
            throws Exception {
        // Called from the IDLE loop's change callback (same
        // thread, between IDLE rounds): reuse that TLS
        // connection for SELECT+SEARCH+FETCH instead of a
        // fresh TLS+LOGIN per new mail. Any other caller
        // (15-min poll fallback, permission grant) connects
        // as before. A failure on the IDLE connection marks
        // it broken so runIdle reconnects instead of idling
        // on a dead socket.
        IdleFetch idle = IDLE_FETCH.get();
        if (idle != null && canReuseIdleClient(true,
                idle.client == activeIdleClient,
                idle.generation, accountGeneration())) {
            try {
                return fetchNewUnreadWith(context, idle.client,
                        uidValidity, watermarkUid, watermarkOut);
            } catch (Exception e) {
                idle.broken = true;
                throw e;
            }
        }
        try (Client client = connect(context)) {
            return fetchNewUnreadWith(context, client,
                    uidValidity, watermarkUid, watermarkOut);
        }
    }

    /** IDLE-connection reuse is only for the IDLE thread's
     *  own callback, on the still-active connection, under
     *  the same account generation it connected with. */
    static boolean canReuseIdleClient(boolean hasIdleFetch,
            boolean sameAsActive, int idleGeneration,
            int currentGeneration) {
        return hasIdleFetch && sameAsActive
                && idleGeneration == currentGeneration;
    }

    /**
     * UIDs to notify from a UID-range UNSEEN search: strictly
     * above the watermark (the range search always matches
     * the last message even below the range start), oldest
     * first, capped at 20 so the rest is notified on the
     * next check instead of being dropped.
     */
    static List<Long> selectNewUnreadUids(List<Long> searched,
            long watermarkUid) {
        List<Long> uids = new ArrayList<>();
        for (Long uid : searched) {
            if (uid != null && uid > watermarkUid) uids.add(uid);
        }
        Collections.sort(uids);
        return uids.size() > 20
                ? new ArrayList<>(uids.subList(0, 20)) : uids;
    }

    /** Watermark after a check: last notified UID, or the
     *  mailbox head when nothing was new. */
    static long nextWatermark(List<Long> selected,
            long watermarkUid, long uidNext) {
        return selected.isEmpty()
                ? Math.max(watermarkUid, uidNext - 1)
                : selected.get(selected.size() - 1);
    }

    private static List<Message> fetchNewUnreadWith(
            Context context, Client client, long uidValidity,
            long watermarkUid, long[] watermarkOut)
            throws Exception {
        client.select("INBOX");
        watermarkOut[1] = client.uidValidity;
        if (watermarkUid <= 0
                || uidValidity != client.uidValidity) {
            watermarkOut[0] = Math.max(0, client.uidNext - 1);
            return Collections.emptyList();
        }
        List<Long> uids = selectNewUnreadUids(client.search(
                "UID " + (watermarkUid + 1) + ":* UNSEEN"),
                watermarkUid);
        watermarkOut[0] = nextWatermark(uids, watermarkUid,
                client.uidNext);
        List<Message> fresh = client.fetch(uids);
        // Bodies are already downloaded for the notification;
        // keep them in the inbox cache so opening the mail
        // (notification tap or tab) shows the body at once
        // instead of waiting for a manual refresh.
        mergeIntoInboxCache(context, client.uidValidity, fresh);
        return fresh;
    }


    // ---------- realtime IDLE ----------

    private static volatile Client activeIdleClient;

    /**
     * The IDLE connection offered to fetchNewUnread while
     * the IDLE thread runs its change callback (ThreadLocal:
     * only that thread, only between IDLE rounds, may reuse
     * it; any other thread would corrupt the protocol).
     * {@code broken} is set when a fetch on it fails, so
     * runIdle reconnects instead of idling on a dead socket.
     */
    private static final class IdleFetch {
        final Client client;
        final int generation;
        boolean broken;

        IdleFetch(Client client, int generation) {
            this.client = client;
            this.generation = generation;
        }
    }

    private static final ThreadLocal<IdleFetch> IDLE_FETCH =
            new ThreadLocal<>();
    // Last moment the IDLE loop proved itself alive (entry
    // and every 25-min re-IDLE cycle). The 15-min poll job
    // skips its TLS+LOGIN+SEARCH while this is recent: IDLE
    // already pushes new mail within seconds, so polling
    // alongside a healthy IDLE was 96 redundant wakeups a
    // day. Same-process only by design -- if the process
    // died, this is 0 and the poll runs as before.
    private static volatile long idleAliveAtMs;
    static final long IDLE_HEALTHY_MS = 35L * 60 * 1000;

    static boolean idleHealthy(long now, long aliveAtMs) {
        return aliveAtMs > 0 && now >= aliveAtMs
                && now - aliveAtMs < IDLE_HEALTHY_MS;
    }

    static boolean idleHealthy() {
        return activeIdleClient != null
                && idleHealthy(System.currentTimeMillis(),
                        idleAliveAtMs);
    }

    /** Untagged IDLE line that means the mailbox changed. */
    static boolean isIdleChangeLine(String line) {
        if (line == null || !line.startsWith("* ")) return false;
        return line.matches("\\* \\d+ (EXISTS|RECENT|EXPUNGE).*")
                || line.contains(" FETCH (");
    }

    /** Close the running IDLE connection (service shutdown). */
    static void closeIdle() {
        Client client = activeIdleClient;
        if (client != null) client.closeSocketOnly();
    }

    /**
     * Hold one IMAP IDLE connection to INBOX and invoke
     * {@code onChanged} immediately when the server pushes a
     * mailbox change (new mail), plus once at entry to catch
     * up on anything that arrived while disconnected. The
     * callback runs on this thread between IDLE rounds and
     * fetchNewUnread reuses this connection (see IDLE_FETCH),
     * so a new mail costs SELECT+SEARCH+FETCH on the open
     * TLS socket, not a fresh TLS+LOGIN. This is the
     * realtime path: no polling, the socket sits idle and
     * only wakes on push, so battery cost is one re-IDLE
     * every 25 minutes (Gmail drops IDLE at ~29 min) plus a
     * packet per new mail. Returns when {@code keepRunning}
     * goes false; throws on connection failure so the caller
     * can back off/reconnect.
     */
    static void runIdle(Context context,
            java.util.function.BooleanSupplier keepRunning,
            Runnable onChanged, Runnable onCycle)
            throws Exception {
        try (Client client = connect(context)) {
            activeIdleClient = client;
            IdleFetch idleFetch = new IdleFetch(client,
                    accountGeneration());
            IDLE_FETCH.set(idleFetch);
            try {
                client.select("INBOX");
                client.socket.setKeepAlive(true);
                idleAliveAtMs = System.currentTimeMillis();
                if (keepRunning.getAsBoolean()) {
                    onChanged.run();
                    if (idleFetch.broken) {
                        throw new IOException(
                                "IDLE接続での新着取得に失敗しました");
                    }
                }
                while (keepRunning.getAsBoolean()) {
                    boolean changed = client.idleOnce(
                            25L * 60 * 1000);
                    idleAliveAtMs =
                            System.currentTimeMillis();
                    if (!keepRunning.getAsBoolean()) break;
                    if (changed) {
                        onChanged.run();
                        if (idleFetch.broken) {
                            throw new IOException(
                                    "IDLE接続での新着取得に"
                                            + "失敗しました");
                        }
                    }
                    // Every re-IDLE cycle (25 min) even without
                    // mail, so the persistent notification's
                    // room/CO2 line does not go stale for hours.
                    if (onCycle != null) onCycle.run();
                }
            } finally {
                IDLE_FETCH.remove();
                if (activeIdleClient == client) {
                    activeIdleClient = null;
                    idleAliveAtMs = 0;
                }
            }
        }
    }

    /**
     * Credit-card usage aggregated on-device from the same mail
     * the Muse job used to read: SMBC/Olive usage notices
     * (statement@vpass.ne.jp), the Octopus Energy bill, and
     * Amazon order confirmations for the detail annotation.
     * Same shape as the cloud /v1/card-usage response.
     */
    static JSONObject fetchCardUsage(Context context)
            throws Exception {
        Calendar now = Calendar.getInstance(
                TimeZone.getTimeZone("Asia/Tokyo"));
        Calendar prev = (Calendar) now.clone();
        prev.add(Calendar.MONTH, -1);
        String since = imapDate(prev.get(Calendar.YEAR),
                prev.get(Calendar.MONTH) + 1, 1);
        try (Client client = connect(context)) {
            client.select(client.allMailFolder());
            List<Long> noticeUids = capUids(client.search(
                    "SINCE " + since
                            + " FROM \"statement@vpass.ne.jp\""));
            List<Long> billUids = capUids(client.search(
                    "SINCE " + since
                            + " FROM \"hello@octopusenergy.co.jp\""));
            List<Long> orderUids = capUids(client.search(
                    "SINCE " + since
                            + " FROM \"auto-confirm@amazon.co.jp\""));
            // Differential aggregation: bodies are fetched
            // only for UIDs whose parsed result is not in
            // the encrypted parsed cache. The daily buffer
            // used to re-download two months of notice /
            // bill / order bodies every run; now a normal
            // day fetches only the new notices (often 0-1).
            // SEARCH still runs so deletions and the
            // two-month window prune the cache exactly.
            JSONObject cache = loadCardParsedCache(context,
                    client.uidValidity);
            JSONObject notices = cache.optJSONObject("notices");
            JSONObject bills = cache.optJSONObject("bills");
            JSONObject orders = cache.optJSONObject("orders");
            if (notices == null) notices = new JSONObject();
            if (bills == null) bills = new JSONObject();
            if (orders == null) orders = new JSONObject();
            for (Message message : client.fetch(
                    missingUids(noticeUids, notices))) {
                notices.put(String.valueOf(message.uid),
                        parsedNoticeJson(message));
            }
            for (Message message : client.fetch(
                    missingUids(billUids, bills))) {
                bills.put(String.valueOf(message.uid),
                        parsedBillJson(message));
            }
            for (Message message : client.fetch(
                    missingUids(orderUids, orders))) {
                orders.put(String.valueOf(message.uid),
                        parsedOrderJson(message));
            }
            pruneCardParsed(notices, noticeUids);
            pruneCardParsed(bills, billUids);
            pruneCardParsed(orders, orderUids);
            cache.put("uidValidity", client.uidValidity);
            cache.put("notices", notices);
            cache.put("bills", bills);
            cache.put("orders", orders);
            saveCardParsedCache(context, cache);
            return aggregateParsedCardUsage(
                    cardItemsFromParsed(notices, false),
                    cardItemsFromParsed(notices, true),
                    cardItemsFromParsed(bills, false),
                    cardItemsFromParsed(orders, false),
                    now.get(Calendar.YEAR),
                    now.get(Calendar.MONTH) + 1);
        }
    }

    /** UIDs in {@code uids} with no parsed-cache entry. */
    static List<Long> missingUids(List<Long> uids,
            JSONObject parsed) {
        List<Long> missing = new ArrayList<>();
        for (Long uid : uids) {
            if (!parsed.has(String.valueOf(uid))) {
                missing.add(uid);
            }
        }
        return missing;
    }

    private static void pruneCardParsed(JSONObject parsed,
            List<Long> keepUids) {
        Set<String> keep = new HashSet<>();
        for (Long uid : keepUids) keep.add(String.valueOf(uid));
        List<String> drop = new ArrayList<>();
        java.util.Iterator<String> keys = parsed.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (!keep.contains(key)) drop.add(key);
        }
        for (String key : drop) parsed.remove(key);
    }

    /**
     * Encrypted parsed-result cache for card aggregation,
     * kept in the card-usage-buffer prefs so account
     * delete/switch (clearCardUsageBuffer) wipes it with
     * the totals. A UIDVALIDITY change or account change
     * discards it: UIDs are only meaningful within one
     * folder generation of one account. Unparseable
     * messages are cached as {"skip":true} so their
     * bodies are not re-fetched every day either.
     */
    private static JSONObject loadCardParsedCache(
            Context context, long uidValidity) {
        try {
            SharedPreferences prefs =
                    context.getSharedPreferences(
                            "card-usage-buffer",
                            Context.MODE_PRIVATE);
            String json = KeystoreCrypto.loadSecret(prefs,
                    "parsed",
                    KeystoreCrypto.forAlias(KEYSTORE_ALIAS));
            if (json.isEmpty()) return new JSONObject();
            JSONObject cache = new JSONObject(json);
            if (cache.optLong("uidValidity", -1)
                    != uidValidity
                    || !cardAccountHash(context).equals(
                            cache.optString("account"))) {
                return new JSONObject();
            }
            return cache;
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static void saveCardParsedCache(Context context,
            JSONObject cache) {
        try {
            cache.put("account", cardAccountHash(context));
            SharedPreferences prefs =
                    context.getSharedPreferences(
                            "card-usage-buffer",
                            Context.MODE_PRIVATE);
            // Encrypted at rest; on failure the totals are
            // still shown, the next run just re-fetches
            // (never a plaintext fallback).
            KeystoreCrypto.saveSecret(prefs, "parsed",
                    cache.toString(),
                    KeystoreCrypto.forAlias(KEYSTORE_ALIAS));
        } catch (Exception ignored) {
        }
    }

    private static String cardAccountHash(Context context) {
        try {
            byte[] digest = java.security.MessageDigest
                    .getInstance("SHA-256").digest(
                            email(context).trim()
                                    .toLowerCase(Locale.ROOT)
                                    .getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (byte b : digest) {
                hex.append(String.format(Locale.ROOT,
                        "%02x", b));
            }
            return hex.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private static JSONObject cardItemJson(CardItem item,
            boolean cancel) throws Exception {
        JSONObject json = new JSONObject();
        json.put("date", item.date == null ? "" : item.date);
        json.put("place", item.place == null ? "" : item.place);
        json.put("amountYen", item.amountYen);
        json.put("epochMs", item.epochMs);
        if (item.detail != null && !item.detail.isEmpty()) {
            json.put("detail", item.detail);
        }
        if (cancel) json.put("cancel", true);
        return json;
    }

    private static JSONObject parsedNoticeJson(Message message)
            throws Exception {
        try {
            boolean[] cancel = {false};
            CardItem item = parseVpassNotice(message.body,
                    cancel);
            if (item != null) {
                return cardItemJson(item, cancel[0]);
            }
        } catch (Exception ignored) {
        }
        return new JSONObject().put("skip", true);
    }

    private static JSONObject parsedBillJson(Message message)
            throws Exception {
        try {
            long total = parseOctopusBill(message.subject,
                    message.body);
            if (total >= 0) {
                CardItem item = new CardItem();
                item.date = dateOf(message.dateMs);
                item.place = "オクトパスエナジー";
                item.amountYen = total;
                item.epochMs = message.dateMs;
                return cardItemJson(item, false);
            }
        } catch (Exception ignored) {
        }
        return new JSONObject().put("skip", true);
    }

    private static JSONObject parsedOrderJson(Message message)
            throws Exception {
        try {
            CardItem item = parseAmazonOrder(message);
            if (item != null) return cardItemJson(item, false);
        } catch (Exception ignored) {
        }
        return new JSONObject().put("skip", true);
    }

    /**
     * Parsed-cache entries as fresh CardItems (copies:
     * aggregation annotates detail and removes cancelled
     * purchases, which must never mutate cached state).
     * {@code cancelsOnly} selects 取消 notices; otherwise
     * non-cancel entries are returned.
     */
    static List<CardItem> cardItemsFromParsed(
            JSONObject parsed, boolean cancelsOnly) {
        List<CardItem> items = new ArrayList<>();
        java.util.Iterator<String> keys = parsed.keys();
        while (keys.hasNext()) {
            JSONObject json =
                    parsed.optJSONObject(keys.next());
            if (json == null || json.optBoolean("skip")) {
                continue;
            }
            if (json.optBoolean("cancel") != cancelsOnly) {
                continue;
            }
            CardItem item = new CardItem();
            item.date = json.optString("date");
            item.place = json.optString("place");
            item.amountYen = json.optLong("amountYen");
            item.epochMs = json.optLong("epochMs");
            item.detail = json.optString("detail");
            items.add(item);
        }
        return items;
    }

    /**
     * Per-sender UID cap for card aggregation (newest kept;
     * search returns ascending). Two months of genuine notices
     * is far below this; without a cap a flooded/spoofed sender
     * could make one aggregation download unbounded bodies.
     * Client.fetch additionally splits the FETCH itself.
     */
    private static final int CARD_UID_CAP = 500;

    private static List<Long> capUids(List<Long> uids) {
        if (uids.size() <= CARD_UID_CAP) return uids;
        return new ArrayList<>(uids.subList(
                uids.size() - CARD_UID_CAP, uids.size()));
    }

    private static String imapDate(int year, int month, int day) {
        String[] months = {"Jan", "Feb", "Mar", "Apr", "May",
                "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"};
        return day + "-" + months[month - 1] + "-" + year;
    }

    // ---------- card aggregation (pure, unit-tested) ----------

    static final class CardItem {
        String date;      // yyyy-MM-dd
        String place;
        long amountYen;
        String detail = "";
        long epochMs;
    }

    private static final Pattern VPASS_PATTERN = Pattern.compile(
            "ご利用日時[:：]\\s*(\\d{4})/(\\d{2})/(\\d{2})"
                    + "\\s+\\d{1,2}:\\d{2}\\s+(.+?)"
                    + "[（(](買物|取消|その他)[）)]\\s*"
                    + "([\\d,]+(?:\\.\\d+)?)\\s*(?:円|JPY)",
            Pattern.DOTALL);

    /**
     * Per-message amount ceiling: a single card purchase / bill
     * / order above this is a parse artifact or spoof, and
     * capping it also keeps totals far from long overflow.
     */
    private static final long MAX_AMOUNT_YEN = 100_000_000L;

    /**
     * Parse a yen amount, or -1 when malformed/oversized.
     * Never throws: one bad message must not kill the whole
     * aggregation. Digit-count is checked before parsing so a
     * thousand-digit amount cannot overflow or go infinite.
     */
    private static long parseAmountYen(String raw,
            boolean allowDecimal) {
        if (raw == null) return -1;
        String digits = raw.replace(",", "");
        String intPart = digits;
        int dot = digits.indexOf('.');
        if (dot >= 0) {
            if (!allowDecimal) return -1;
            intPart = digits.substring(0, dot);
        }
        if (intPart.isEmpty() || intPart.length() > 9) return -1;
        try {
            double value = Double.parseDouble(digits);
            if (!Double.isFinite(value) || value < 0
                    || value > MAX_AMOUNT_YEN) {
                return -1;
            }
            return Math.round(value);
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    /** Strict calendar date check (2026/02/31 is invalid). */
    private static boolean isValidDate(int year, int month,
            int day) {
        if (year < 2000 || year > 2100 || month < 1 || month > 12
                || day < 1 || day > 31) {
            return false;
        }
        Calendar cal = Calendar.getInstance(
                TimeZone.getTimeZone("Asia/Tokyo"));
        cal.setLenient(false);
        cal.clear();
        cal.set(year, month - 1, day);
        try {
            cal.getTimeInMillis();
            return cal.get(Calendar.YEAR) == year
                    && cal.get(Calendar.MONTH) == month - 1
                    && cal.get(Calendar.DAY_OF_MONTH) == day;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    /** Parse one usage notice; null when it is not one. */
    static CardItem parseVpassNotice(String body, boolean[] cancel) {
        if (body == null) return null;
        Matcher matcher = VPASS_PATTERN.matcher(body);
        if (!matcher.find()) return null;
        int year = Integer.parseInt(matcher.group(1));
        int month = Integer.parseInt(matcher.group(2));
        int day = Integer.parseInt(matcher.group(3));
        if (!isValidDate(year, month, day)) return null;
        long amount = parseAmountYen(matcher.group(6), true);
        if (amount < 0) return null;
        CardItem item = new CardItem();
        item.date = matcher.group(1) + "-" + matcher.group(2)
                + "-" + matcher.group(3);
        item.place = normalizePlace(matcher.group(4)
                .replaceAll("\\s+", " ").trim());
        cancel[0] = "取消".equals(matcher.group(5));
        item.amountYen = amount;
        item.epochMs = epochOfDate(item.date);
        return item;
    }

    /**
     * Usage notices carry romanized merchant names; Money Forward
     * statements confirm the readable store names. Fixed mappings
     * only where the notice name itself identifies the store.
     * ヤオコー is left alone here: the store suffix is confirmed
     * per item against Money Forward in the Muse aggregation.
     */
    static String normalizePlace(String place) {
        if (place == null) return "";
        switch (place) {
            case "AMAZON CO JP":
            case "AMAZON.CO.JP":
                return "Amazon";
            case "DRUG ACE KISHIMACHIMINAMI":
                return "ドラッグエース 岸町南店";
            default:
                return place;
        }
    }

    private static final Pattern OCTOPUS_TOTAL = Pattern.compile(
            "今回のご請求金額合計[^0-9]{0,24}([\\d,]+)\\s*円");

    /** Octopus bill total （割引適用後の請求金額合計）; -1 if none. */
    static long parseOctopusBill(String subject, String body) {
        if (subject == null || !subject.contains("電気料金")) {
            return -1;
        }
        Matcher matcher = OCTOPUS_TOTAL.matcher(
                body == null ? "" : body);
        return matcher.find()
                ? parseAmountYen(matcher.group(1), false)
                : -1;
    }

    private static final Pattern AMAZON_TOTAL = Pattern.compile(
            "注文合計[:：]?\\s*[￥¥]\\s*([\\d,]+)");

    /** Amazon order total + abbreviated product; null if none. */
    static CardItem parseAmazonOrder(Message message) {
        if (message == null || message.body == null) return null;
        Matcher matcher = AMAZON_TOTAL.matcher(message.body);
        if (!matcher.find()) return null;
        long amount = parseAmountYen(matcher.group(1), false);
        if (amount < 0) return null;
        CardItem item = new CardItem();
        item.amountYen = amount;
        item.epochMs = message.dateMs;
        item.detail = abbreviate(amazonProduct(message.body), 20);
        return item.detail.isEmpty() ? null : item;
    }

    private static String amazonProduct(String body) {
        for (String rawLine : body.split("\n")) {
            String line = rawLine.trim();
            if (line.length() < 4 || line.length() > 120) continue;
            if (line.contains("Amazon") || line.contains("注文")
                    || line.contains("お届け") || line.contains("合計")
                    || line.contains("￥") || line.contains("¥")
                    || line.contains("http")
                    || line.contains("数量")
                    || line.contains("こんにちは")
                    || line.contains("ありがとう")) {
                continue;
            }
            return line;
        }
        return "";
    }

    private static String abbreviate(String text, int max) {
        String cleaned = text.replaceAll("\\s+", " ").trim();
        return cleaned.length() <= max
                ? cleaned : cleaned.substring(0, max) + "…";
    }

    static JSONObject aggregateCardUsage(List<Message> notices,
            List<Message> bills, List<Message> orders,
            int year, int month) throws Exception {
        List<CardItem> purchases = new ArrayList<>();
        List<CardItem> cancels = new ArrayList<>();
        for (Message notice : notices) {
            try {
                boolean[] cancel = {false};
                CardItem item = parseVpassNotice(notice.body,
                        cancel);
                if (item == null) continue;
                (cancel[0] ? cancels : purchases).add(item);
            } catch (Exception ignored) {
            }
        }
        List<CardItem> billItems = new ArrayList<>();
        for (Message bill : bills) {
            try {
                long total = parseOctopusBill(bill.subject,
                        bill.body);
                if (total < 0) continue;
                CardItem item = new CardItem();
                item.date = dateOf(bill.dateMs);
                item.place = "オクトパスエナジー";
                item.amountYen = total;
                item.epochMs = bill.dateMs;
                billItems.add(item);
            } catch (Exception ignored) {
            }
        }
        List<CardItem> orderItems = new ArrayList<>();
        for (Message order : orders) {
            try {
                CardItem parsed = parseAmazonOrder(order);
                if (parsed != null) orderItems.add(parsed);
            } catch (Exception ignored) {
            }
        }
        return aggregateParsedCardUsage(purchases, cancels,
                billItems, orderItems, year, month);
    }

    static JSONObject aggregateParsedCardUsage(
            List<CardItem> purchasesIn,
            List<CardItem> cancels,
            List<CardItem> billItems,
            List<CardItem> amazonOrders,
            int year, int month) throws Exception {
        String monthKey = String.format(Locale.JAPAN,
                "%04d-%02d", year, month);
        Calendar prevCal = Calendar.getInstance(
                TimeZone.getTimeZone("Asia/Tokyo"));
        prevCal.set(year, month - 2, 1);
        String prevKey = String.format(Locale.JAPAN, "%04d-%02d",
                prevCal.get(Calendar.YEAR),
                prevCal.get(Calendar.MONTH) + 1);

        List<CardItem> purchases = new ArrayList<>(purchasesIn);
        // A 取消 notice pair-cancels the matching purchase.
        for (CardItem cancel : cancels) {
            CardItem match = null;
            for (CardItem purchase : purchases) {
                if (purchase.amountYen == cancel.amountYen
                        && purchase.place.equals(cancel.place)
                        && purchase.epochMs <= cancel.epochMs
                        && (match == null
                                || purchase.epochMs > match.epochMs)) {
                    match = purchase;
                }
            }
            if (match != null) purchases.remove(match);
        }
        // Electricity: latest bill in each month only, counted in
        // the month the bill mail arrived (no double counting).
        Map<String, CardItem> billByMonth = new HashMap<>();
        for (CardItem item : billItems) {
            String key = monthKeyOf(item.epochMs);
            CardItem existing = billByMonth.get(key);
            if (existing == null
                    || item.epochMs > existing.epochMs) {
                billByMonth.put(key, item);
            }
        }
        purchases.addAll(billByMonth.values());

        for (CardItem item : purchases) {
            if (!item.place.toUpperCase(Locale.ROOT)
                    .contains("AMAZON")) {
                continue;
            }
            CardItem match = null;
            int matches = 0;
            for (CardItem order : amazonOrders) {
                long diff = item.epochMs - order.epochMs;
                if (order.amountYen == item.amountYen
                        && diff >= -86400000L
                        && diff <= 7L * 86400000L) {
                    match = order;
                    matches++;
                }
            }
            if (matches == 1) item.detail = match.detail;
        }

        List<CardItem> current = new ArrayList<>();
        List<CardItem> previous = new ArrayList<>();
        for (CardItem item : purchases) {
            String key = item.date.substring(0, 7);
            if (key.equals(monthKey)) current.add(item);
            else if (key.equals(prevKey)) previous.add(item);
        }
        // User-confirmed one-off: the 2026-11 Octopus bill was
        // already paid, so it must not reappear in the December
        // Olive payment total. Expires on its own in January.
        if ("2026-11".equals(prevKey)) {
            previous.removeIf(item ->
                    "オクトパスエナジー".equals(item.place));
        }
        Comparator<CardItem> newestFirst = (a, b) ->
                Long.compare(b.epochMs, a.epochMs);
        current.sort(newestFirst);
        previous.sort(newestFirst);

        JSONObject card = new JSONObject();
        card.put("month", monthKey);
        card.put("prevMonth", prevKey);
        card.put("monthTotalYen", totalOf(current));
        card.put("prevMonthTotalYen", totalOf(previous));
        card.put("items", itemsJson(current));
        card.put("prevItems", itemsJson(previous));
        card.put("updatedAt", System.currentTimeMillis());
        return card;
    }

    private static long totalOf(List<CardItem> items) {
        long total = 0;
        for (CardItem item : items) {
            // Saturate instead of wrapping negative; per-item
            // caps make this unreachable in practice.
            if (item.amountYen > 0
                    && total > Long.MAX_VALUE - item.amountYen) {
                return Long.MAX_VALUE;
            }
            total += item.amountYen;
        }
        return total;
    }

    private static JSONArray itemsJson(List<CardItem> items)
            throws Exception {
        JSONArray array = new JSONArray();
        for (CardItem item : items) {
            if (array.length() >= 200) break;
            JSONObject json = new JSONObject();
            json.put("date", item.date);
            json.put("place", item.place);
            json.put("amountYen", item.amountYen);
            if (!item.detail.isEmpty()) {
                json.put("detail", item.detail);
            }
            array.put(json);
        }
        return array;
    }

    private static long epochOfDate(String yyyyMmDd) {
        try {
            SimpleDateFormat format = new SimpleDateFormat(
                    "yyyy-MM-dd", Locale.JAPAN);
            // Strict: 2026-02-31 must not roll into March.
            format.setLenient(false);
            format.setTimeZone(
                    TimeZone.getTimeZone("Asia/Tokyo"));
            return format.parse(yyyyMmDd).getTime();
        } catch (Exception e) {
            return 0;
        }
    }

    private static String monthKeyOf(long epochMs) {
        SimpleDateFormat format = new SimpleDateFormat(
                "yyyy-MM", Locale.JAPAN);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Tokyo"));
        return format.format(new java.util.Date(epochMs));
    }

    private static String dateOf(long epochMs) {
        SimpleDateFormat format = new SimpleDateFormat(
                "yyyy-MM-dd", Locale.JAPAN);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Tokyo"));
        return format.format(new java.util.Date(epochMs));
    }

    // ---------- message + MIME ----------

    static final class Message {
        long uid;
        boolean unread;
        long dateMs;
        String from = "";
        String subject = "";
        String body = "";
        List<String[]> attachments = new ArrayList<>();

        String snippet() {
            // Only the head matters: flattening a 20k-char
            // body to keep 140 chars was pure waste. Fall
            // back to the full body only when the head is
            // mostly whitespace and yields too little.
            int head = Math.min(body.length(), 4000);
            String flat = body.substring(0, head)
                    .replaceAll("\\s+", " ").trim();
            if (flat.length() < 140 && head < body.length()) {
                flat = body.replaceAll("\\s+", " ").trim();
            }
            return flat.length() <= 140
                    ? flat : flat.substring(0, 140);
        }

        JSONObject toJson() throws Exception {
            JSONObject json = new JSONObject();
            json.put("id", String.valueOf(uid));
            json.put("from", from);
            json.put("subject", subject);
            json.put("snippet", snippet());
            json.put("body", body);
            json.put("dateMs", dateMs);
            json.put("unread", unread);
            JSONArray array = new JSONArray();
            for (String[] attachment : attachments) {
                JSONObject entry = new JSONObject();
                entry.put("name", attachment[0]);
                entry.put("size", Long.parseLong(attachment[1]));
                array.put(entry);
            }
            json.put("attachments", array);
            return json;
        }
    }

    /** Parse a raw RFC822 message (possibly truncated). */
    static Message parseMessage(byte[] raw) {
        Message message = new Message();
        MimePart part = parsePart(raw, 0, raw.length, 0);
        message.subject = decodeHeader(
                part.headers.getOrDefault("subject", ""));
        message.from = decodeHeader(
                part.headers.getOrDefault("from", ""));
        String text = part.text == null ? "" : part.text;
        message.body = text.length() > BODY_CAP_CHARS
                ? text.substring(0, BODY_CAP_CHARS) : text;
        message.attachments = part.attachments;
        return message;
    }

    private static final class MimePart {
        Map<String, String> headers = new HashMap<>();
        /** Chosen body text (plain preferred, see chooseBody). */
        String text;
        String plainText;
        /** Formatted text extracted from a text/html part. */
        String htmlText;
        // Deferred HTML: range into the raw message, decoded
        // only when the plain part is missing or a stub.
        // Most multipart mail has a sufficient plain part,
        // and htmlToText runs ~15 regex passes over the
        // whole HTML just to be discarded by chooseBody.
        byte[] htmlRaw;
        int htmlStart;
        int htmlEnd;
        String htmlEncoding;
        String htmlCharset;
        List<String[]> attachments = new ArrayList<>();
    }

    /**
     * Plain text wins; the formatted HTML text is used only
     * when there is no plain part or it is a stub (empty,
     * extremely short, or an "HTML mail" placeholder notice)
     * while the HTML part carries the real body.
     */
    /** Bidi overrides / zero-width chars can visually
     *  disguise sender, subject and link text. */
    static String stripInvisibleControls(String text) {
        if (text == null) return null;
        return text.replaceAll(
                "[\u200b-\u200f\u202a-\u202e"
                        + "\u2066-\u2069\ufeff]", "");
    }

    static String chooseBody(String plain, String html) {
        plain = stripInvisibleControls(plain);
        html = stripInvisibleControls(html);
        if (html == null || html.trim().isEmpty()) return plain;
        if (plain == null) return html;
        String trimmed = plain.trim();
        boolean stub = trimmed.length() < 30
                || trimmed.contains("HTML形式")
                || trimmed.contains("HTMLメール")
                || trimmed.toLowerCase(Locale.ROOT)
                        .contains("view this email in your browser")
                || trimmed.toLowerCase(Locale.ROOT)
                        .contains("html version");
        return stub && html.trim().length() > trimmed.length()
                ? html : plain;
    }

    /** True when chooseBody would keep plain over any HTML. */
    private static boolean plainSufficient(String plain) {
        if (plain == null) return false;
        String trimmed = stripInvisibleControls(plain).trim();
        return trimmed.length() >= 30
                && !trimmed.contains("HTML形式")
                && !trimmed.contains("HTMLメール")
                && !trimmed.toLowerCase(Locale.ROOT)
                        .contains("view this email in your browser")
                && !trimmed.toLowerCase(Locale.ROOT)
                        .contains("html version");
    }

    private static String materializeHtml(MimePart part) {
        if (part.htmlText != null) return part.htmlText;
        if (part.htmlRaw == null) return null;
        part.htmlText = htmlToText(decodeCharset(
                decodeTransfer(part.htmlRaw, part.htmlStart,
                        part.htmlEnd,
                        part.htmlEncoding == null
                                ? "" : part.htmlEncoding),
                part.htmlCharset));
        part.htmlRaw = null;
        return part.htmlText;
    }

    private static MimePart parsePart(byte[] raw, int start,
            int end, int depth) {
        MimePart part = new MimePart();
        int headerEnd = findHeaderEnd(raw, start, end);
        String headerText = new String(raw, start,
                Math.max(0, headerEnd - start),
                StandardCharsets.ISO_8859_1);
        String currentName = null;
        for (String line : headerText.split("\r?\n")) {
            if ((line.startsWith(" ") || line.startsWith("\t"))
                    && currentName != null) {
                part.headers.put(currentName,
                        part.headers.get(currentName) + " "
                                + line.trim());
                continue;
            }
            int colon = line.indexOf(':');
            if (colon <= 0) continue;
            currentName = line.substring(0, colon).trim()
                    .toLowerCase(Locale.ROOT);
            part.headers.put(currentName,
                    line.substring(colon + 1).trim());
        }
        int bodyStart = headerEnd;
        while (bodyStart < end && (raw[bodyStart] == '\r'
                || raw[bodyStart] == '\n')) {
            bodyStart++;
        }
        String contentType = part.headers.getOrDefault(
                "content-type", "text/plain");
        String type = contentType.split(";")[0].trim()
                .toLowerCase(Locale.ROOT);
        String boundary = headerParam(contentType, "boundary");
        if (type.startsWith("multipart/") && boundary != null
                && depth < 12) {
            String plain = null;
            MimePart htmlChild = null;
            for (int[] range : splitBoundary(raw, bodyStart, end,
                    boundary)) {
                MimePart child = parsePart(raw, range[0],
                        range[1], depth + 1);
                part.attachments.addAll(child.attachments);
                if (plain == null && child.plainText != null) {
                    plain = child.plainText;
                }
                if (htmlChild == null
                        && (child.htmlText != null
                            || child.htmlRaw != null)) {
                    htmlChild = child;
                }
            }
            part.plainText = plain;
            if (htmlChild != null) {
                part.htmlText = htmlChild.htmlText;
                part.htmlRaw = htmlChild.htmlRaw;
                part.htmlStart = htmlChild.htmlStart;
                part.htmlEnd = htmlChild.htmlEnd;
                part.htmlEncoding = htmlChild.htmlEncoding;
                part.htmlCharset = htmlChild.htmlCharset;
            }
            // Skip the HTML decode entirely when the plain
            // part is sufficient (chooseBody would discard
            // the HTML anyway).
            part.text = plainSufficient(plain)
                    ? stripInvisibleControls(plain)
                    : chooseBody(plain, materializeHtml(part));
            return part;
        }
        String disposition = part.headers.getOrDefault(
                "content-disposition", "");
        String filename = headerParam(disposition, "filename");
        if (filename == null) {
            filename = headerParam(contentType, "name");
        }
        String encoding = part.headers.getOrDefault(
                "content-transfer-encoding", "");
        if (filename != null
                || disposition.toLowerCase(Locale.ROOT)
                        .startsWith("attachment")) {
            // Only the size is shown; decoding a whole
            // attachment just to measure it was waste.
            part.attachments.add(new String[] {
                decodeHeader(filename == null
                        ? "添付ファイル" : filename),
                String.valueOf(decodedLength(raw, bodyStart,
                        end, encoding))});
            return part;
        }
        if (type.equals("text/plain") || type.isEmpty()) {
            part.plainText = decodeCharset(
                    decodeTransfer(raw, bodyStart, end, encoding),
                    headerParam(contentType, "charset"));
            part.text = part.plainText;
        } else if (type.equals("text/html")) {
            part.htmlRaw = raw;
            part.htmlStart = bodyStart;
            part.htmlEnd = end;
            part.htmlEncoding = encoding;
            part.htmlCharset = headerParam(contentType, "charset");
            // A lone HTML part is the body; multipart
            // parents decide via plainSufficient instead.
            if (depth == 0) {
                part.text = materializeHtml(part);
            }
        }
        return part;
    }

    private static int findHeaderEnd(byte[] raw, int start,
            int end) {
        for (int i = start; i + 1 < end; i++) {
            if (raw[i] == '\n' && raw[i + 1] == '\n') return i;
            if (raw[i] == '\n' && i + 2 < end
                    && raw[i + 1] == '\r' && raw[i + 2] == '\n') {
                return i;
            }
        }
        return end;
    }

    private static List<int[]> splitBoundary(byte[] raw, int start,
            int end, String boundary) {
        List<int[]> ranges = new ArrayList<>();
        byte[] marker = ("--" + boundary)
                .getBytes(StandardCharsets.ISO_8859_1);
        int partStart = -1;
        int i = start;
        while (i < end) {
            int lineEnd = i;
            while (lineEnd < end && raw[lineEnd] != '\n') lineEnd++;
            int contentEnd = lineEnd;
            if (contentEnd > i && raw[contentEnd - 1] == '\r') {
                contentEnd--;
            }
            if (startsWith(raw, i, contentEnd, marker)) {
                if (partStart >= 0) {
                    ranges.add(new int[] {partStart,
                            Math.max(partStart, i - 1)});
                }
                boolean closing = contentEnd - i
                        >= marker.length + 2
                        && raw[i + marker.length] == '-'
                        && raw[i + marker.length + 1] == '-';
                partStart = closing ? -1 : Math.min(end, lineEnd + 1);
                if (closing) break;
            }
            i = lineEnd + 1;
        }
        if (partStart >= 0 && partStart < end) {
            ranges.add(new int[] {partStart, end});
        }
        return ranges;
    }

    private static boolean startsWith(byte[] raw, int start,
            int end, byte[] prefix) {
        if (end - start < prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) {
            if (raw[start + i] != prefix[i]) return false;
        }
        return true;
    }

    private static String headerParam(String header, String name) {
        if (header == null) return null;
        Matcher matcher = Pattern.compile(
                "(?i)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|([^;\\s]+))")
                .matcher(header);
        if (!matcher.find()) return null;
        return matcher.group(1) != null
                ? matcher.group(1) : matcher.group(2);
    }

    /** Exact decoded size without materializing the bytes. */
    static long decodedLength(byte[] raw, int start, int end,
            String encoding) {
        String enc = encoding.trim().toLowerCase(Locale.ROOT);
        if (enc.equals("base64")) {
            long chars = 0;
            long padding = 0;
            for (int i = start; i < end; i++) {
                byte b = raw[i];
                if (b == '=') {
                    padding++;
                    chars++;
                } else if ((b >= 'A' && b <= 'Z')
                        || (b >= 'a' && b <= 'z')
                        || (b >= '0' && b <= '9')
                        || b == '+' || b == '/') {
                    chars++;
                }
            }
            if (chars == 0) return 0;
            long full = (chars / 4) * 3;
            long rem = chars % 4;
            long tail = rem == 0 ? 0 : rem - 1;
            return Math.max(0, full + tail
                    - (rem == 0 ? padding : 0));
        }
        if (enc.equals("quoted-printable")) {
            long length = 0;
            for (int i = start; i < end; i++) {
                if (raw[i] == '=' && i + 2 < end
                        && isHex(raw[i + 1])
                        && isHex(raw[i + 2])) {
                    length++;
                    i += 2;
                } else if (raw[i] == '=' && i + 1 < end
                        && (raw[i + 1] == '\r'
                            || raw[i + 1] == '\n')) {
                    while (i + 1 < end && (raw[i + 1] == '\r'
                            || raw[i + 1] == '\n')) {
                        i++;
                    }
                } else {
                    length++;
                }
            }
            return length;
        }
        return Math.max(0, end - start);
    }

    private static byte[] decodeTransfer(byte[] raw, int start,
            int end, String encoding) {
        String enc = encoding.trim().toLowerCase(Locale.ROOT);
        if (enc.equals("base64")) {
            String text = new String(raw, start, end - start,
                    StandardCharsets.ISO_8859_1)
                    .replaceAll("[^A-Za-z0-9+/=]", "");
            try {
                return java.util.Base64.getMimeDecoder()
                        .decode(text);
            } catch (Exception e) {
                return new byte[0];
            }
        }
        if (enc.equals("quoted-printable")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            for (int i = start; i < end; i++) {
                if (raw[i] == '=' && i + 2 < end
                        && isHex(raw[i + 1]) && isHex(raw[i + 2])) {
                    out.write(Integer.parseInt(new String(raw,
                            i + 1, 2, StandardCharsets.ISO_8859_1),
                            16));
                    i += 2;
                } else if (raw[i] == '=' && i + 1 < end
                        && (raw[i + 1] == '\r' || raw[i + 1] == '\n')) {
                    // soft line break
                    while (i + 1 < end && (raw[i + 1] == '\r'
                            || raw[i + 1] == '\n')) {
                        i++;
                    }
                } else {
                    out.write(raw[i]);
                }
            }
            return out.toByteArray();
        }
        byte[] copy = new byte[Math.max(0, end - start)];
        System.arraycopy(raw, start, copy, 0, copy.length);
        return copy;
    }

    private static boolean isHex(byte b) {
        return (b >= '0' && b <= '9') || (b >= 'a' && b <= 'f')
                || (b >= 'A' && b <= 'F');
    }

    private static String decodeCharset(byte[] bytes,
            String charsetName) {
        Charset charset = StandardCharsets.UTF_8;
        if (charsetName != null) {
            try {
                charset = Charset.forName(charsetName.trim());
            } catch (Exception ignored) {
            }
        }
        return new String(bytes, charset);
    }

    private static final Pattern ENCODED_WORD = Pattern.compile(
            "=\\?([^?]+)\\?([bBqQ])\\?([^?]*)\\?=");

    /** RFC2047 encoded-word decoding for headers. */
    static String decodeHeader(String value) {
        if (value == null) return "";
        Matcher matcher = ENCODED_WORD.matcher(value);
        StringBuilder out = new StringBuilder();
        int last = 0;
        while (matcher.find()) {
            String between = value.substring(last, matcher.start());
            // Whitespace between adjacent encoded words is dropped.
            if (!(last > 0 && between.trim().isEmpty())) {
                out.append(between);
            }
            byte[] bytes;
            if (matcher.group(2).equalsIgnoreCase("b")) {
                try {
                    bytes = java.util.Base64.getMimeDecoder()
                            .decode(matcher.group(3));
                } catch (Exception e) {
                    bytes = new byte[0];
                }
            } else {
                bytes = decodeTransfer(
                        matcher.group(3).replace('_', ' ')
                                .getBytes(StandardCharsets.ISO_8859_1),
                        0, matcher.group(3).length(),
                        "quoted-printable");
            }
            out.append(decodeCharset(bytes, matcher.group(1)));
            last = matcher.end();
        }
        out.append(value.substring(last));
        return out.toString().replaceAll("\\s+", " ").trim();
    }

    /**
     * Extract readable formatted text from an HTML mail part.
     * No WebView, no script execution, no external images:
     * headings, lists, tables and links are flattened to
     * text; layout tables, hidden preheaders and tracking
     * elements are dropped. Links keep "text (URL)" form so
     * the existing linkify + anti-fraud check decides which
     * URLs become tappable.
     */
    static String htmlToText(String html) {
        if (html == null) return "";
        String text = html;
        // Comments (incl. Outlook conditional comments).
        text = text.replaceAll("(?s)<!--.*?-->", " ");
        // Non-content elements with their contents.
        text = text.replaceAll(
                "(?is)<(script|style|head|noscript|svg|form|"
                        + "button|select|textarea|iframe|object)"
                        + "\\b[^>]*>.*?</\\1\\s*>", " ");
        // Hidden elements (preheaders, tracking spacers):
        // display:none / visibility:hidden / opacity:0 /
        // font-size:0 / max-height:0 / aria-hidden / hidden.
        text = text.replaceAll(
                "(?is)<(\\w+)\\b[^>]*(?:style\\s*=\\s*\"[^\"]*"
                        + "(?:display\\s*:\\s*none"
                        + "|visibility\\s*:\\s*hidden"
                        + "|opacity\\s*:\\s*0(?:\\.0+)?(?:[;\"\\s]|$)"
                        + "|font-size\\s*:\\s*0(?:px)?(?:[;\"\\s]|$)"
                        + "|max-height\\s*:\\s*0(?:px)?(?:[;\"\\s]|$))"
                        + "[^\"]*\"|aria-hidden\\s*=\\s*\"true\""
                        + "|\\shidden(?:\\s|>|=))[^>]*>"
                        + ".*?</\\1\\s*>", " ");
        // Images never load; keep a meaningful alt as text.
        text = replaceAllWith(text,
                "(?is)<img\\b[^>]*?\\balt\\s*=\\s*\"([^\"]+)\""
                        + "[^>]*>", m -> {
                    String alt = decodeEntities(m.group(1)).trim();
                    return alt.isEmpty() ? " " : " " + alt + " ";
                });
        text = text.replaceAll("(?is)<img\\b[^>]*>", " ");
        // Links: keep text plus URL.
        text = replaceAllWith(text,
                "(?is)<a\\b[^>]*?\\bhref\\s*=\\s*\"([^\"]*)\""
                        + "[^>]*>(.*?)</a\\s*>", m -> {
                    String url = decodeEntities(m.group(1)).trim();
                    String label = stripTags(m.group(2)).trim();
                    if (url.isEmpty() || url.startsWith("#")
                            || url.toLowerCase(Locale.ROOT)
                                    .startsWith("javascript:")) {
                        return " " + label + " ";
                    }
                    if (label.isEmpty() || label.equals(url)) {
                        return " " + url + " ";
                    }
                    return " " + label + " (" + url + ") ";
                });
        // Headings stand out with a marker and blank line.
        text = replaceAllWith(text,
                "(?is)<h[1-6]\\b[^>]*>(.*?)</h[1-6]\\s*>",
                m -> "\n\n■ " + stripTags(m.group(1)).trim()
                        + "\n");
        // List items become bullets.
        text = text.replaceAll("(?i)<li\\b[^>]*>", "\n・");
        // Table cells: marker, joined per row below.
        text = text.replaceAll("(?i)<t[dh]\\b[^>]*>", "\u0001");
        text = text.replaceAll("(?i)</tr\\s*>", "\u0002");
        // Block boundaries.
        text = text.replaceAll("(?i)<br\\s*/?>", "\n");
        text = text.replaceAll("(?i)<hr\\b[^>]*>",
                "\n----------\n");
        text = text.replaceAll(
                "(?i)</(p|div|section|article|header|footer"
                        + "|main|blockquote|ul|ol|table|figure"
                        + "|figcaption)>", "\n");
        text = stripTags(text);
        text = decodeEntities(text);
        // Join table rows: "item: value" for two cells,
        // " / " between more; single-cell layout rows are
        // plain lines.
        StringBuilder joined = new StringBuilder();
        for (String chunk : text.split("\u0002", -1)) {
            String[] lines = chunk.split("\n", -1);
            for (int i = 0; i < lines.length; i++) {
                String line = lines[i];
                if (line.contains("\u0001")) {
                    List<String> cells = new ArrayList<>();
                    for (String cell : line.split("\u0001", -1)) {
                        String value = cell.replaceAll(
                                "[ \\t\\u00a0]+", " ").trim();
                        if (!value.isEmpty()) cells.add(value);
                    }
                    if (cells.isEmpty()) continue;
                    if (cells.size() == 2) {
                        joined.append(cells.get(0)).append(": ")
                                .append(cells.get(1)).append('\n');
                    } else {
                        joined.append(String.join(" / ", cells))
                                .append('\n');
                    }
                } else {
                    joined.append(line).append('\n');
                }
            }
        }
        // Final tidy: collapse spaces per line, drop blank
        // runs to a single blank line.
        StringBuilder out = new StringBuilder();
        boolean lastBlank = true;
        for (String line : joined.toString().split("\n", -1)) {
            String value = line.replaceAll("[ \\t\\u00a0]+", " ")
                    .trim();
            if (value.isEmpty()) {
                if (!lastBlank) out.append('\n');
                lastBlank = true;
            } else {
                out.append(value).append('\n');
                lastBlank = false;
            }
        }
        return out.toString().trim();
    }

    private interface MatchReplacer {
        String replace(Matcher matcher);
    }

    private static String replaceAllWith(String text,
            String regex, MatchReplacer replacer) {
        Matcher matcher = Pattern.compile(regex).matcher(text);
        StringBuilder out = new StringBuilder();
        while (matcher.find()) {
            matcher.appendReplacement(out, Matcher.quoteReplacement(
                    replacer.replace(matcher)));
        }
        matcher.appendTail(out);
        return out.toString();
    }

    private static String stripTags(String html) {
        return decodeEntities(html.replaceAll("<[^>]+>", " "))
                .replaceAll("[ \\t\\u00a0]+", " ");
    }

    /** Decode named and numeric HTML entities. */
    static String decodeEntities(String text) {
        if (text == null || !text.contains("&")) return text;
        String out = replaceAllWith(text,
                "&#(\\d+);", m -> {
                    try {
                        return new String(Character.toChars(
                                Integer.parseInt(m.group(1))));
                    } catch (Exception e) {
                        return " ";
                    }
                });
        out = replaceAllWith(out, "&#[xX]([0-9a-fA-F]+);", m -> {
            try {
                return new String(Character.toChars(
                        Integer.parseInt(m.group(1), 16)));
            } catch (Exception e) {
                return " ";
            }
        });
        return out.replace("&nbsp;", " ")
                .replace("&amp;", "&").replace("&lt;", "<")
                .replace("&gt;", ">").replace("&quot;", "\"")
                .replace("&apos;", "'").replace("&#39;", "'")
                .replace("&copy;", "©").replace("&reg;", "®")
                .replace("&trade;", "™").replace("&hellip;", "…")
                .replace("&mdash;", "—").replace("&ndash;", "–")
                .replace("&laquo;", "«").replace("&raquo;", "»")
                .replace("&yen;", "¥").replace("&middot;", "・");
    }

    // ---------- IMAP client ----------

    private static Client connect(Context context) throws Exception {
        String email = email(context);
        String password = password(context);
        if (email.isEmpty() || password == null) {
            throw new IOException("メール未設定（メールタブで"
                    + "Gmailアドレスとアプリパスワードを設定）");
        }
        Client client = new Client();
        try {
            client.open(email, password);
            return client;
        } catch (Exception e) {
            client.close();
            throw e;
        }
    }

    private static final class Client implements AutoCloseable {
        private SSLSocket socket;
        private BufferedInputStream in;
        private OutputStream out;
        private int tagSequence;
        int exists;
        // Compiled once: these matched every FETCH /
        // SELECT response line, and Pattern.compile per
        // line was pure waste on a 100-message refresh.
        private static final Pattern FETCH_UID =
                Pattern.compile("UID (\\d+)");
        private static final Pattern FETCH_FLAGS =
                Pattern.compile("FLAGS \\(([^)]*)\\)");
        private static final Pattern FETCH_INTERNAL_DATE =
                Pattern.compile("INTERNALDATE \"([^\"]*)\"");
        private static final Pattern LITERAL_TAIL =
                Pattern.compile("\\{(\\d+)\\}$");
        private static final Pattern EXISTS_COUNT =
                Pattern.compile("\\* (\\d+) EXISTS");
        private static final Pattern UIDVALIDITY =
                Pattern.compile("UIDVALIDITY (\\d+)");
        private static final Pattern UIDNEXT =
                Pattern.compile("UIDNEXT (\\d+)");
        private static final Pattern LIST_FOLDER =
                Pattern.compile("\"([^\"]*)\"\\s*$");
        long uidValidity;
        long uidNext;

        // Overall read deadline for the current phase
        // (greeting / one command / IDLE wait / IDLE drain).
        // SoTimeout alone resets on every read, so a server
        // dripping one byte or one untagged line just under
        // the timeout could hold a command (and INBOX_LOCK
        // behind it) or an IDLE round forever. Every read
        // loop checks this deadline and arms SoTimeout to
        // the remaining time, so expiry is prompt even when
        // no more bytes arrive.
        private long readDeadlineMs;
        /** Per-read SoTimeout ceiling for the phase; the IDLE
         *  wait raises it so a quiet mailbox wakes exactly
         *  at the deadline instead of every 30s. */
        private long readTimeoutCapMs = 30_000;
        private int armedTimeoutMs = -1;

        private void beginPhase(long deadlineMs, long capMs) {
            readDeadlineMs = deadlineMs;
            readTimeoutCapMs = capMs;
        }

        private void setSocketTimeout(int ms) throws Exception {
            if (socket != null && ms != armedTimeoutMs) {
                socket.setSoTimeout(ms);
                armedTimeoutMs = ms;
            }
        }

        /**
         * Throw SocketTimeoutException once the phase deadline
         * passes; otherwise arm SoTimeout to the remaining
         * time (capped per phase) so a silent server also
         * wakes at the deadline. Re-arms at most ~1s steps to
         * avoid a syscall per byte on fast reads.
         */
        private void checkDeadline() throws Exception {
            long remaining = readDeadlineMs
                    - System.currentTimeMillis();
            if (remaining <= 0) {
                throw new SocketTimeoutException(
                        "Gmail応答が時間切れになりました");
            }
            int want = (int) Math.max(1,
                    Math.min(readTimeoutCapMs, remaining));
            if (armedTimeoutMs < 0
                    || want < armedTimeoutMs - 1000
                    || want > armedTimeoutMs + 1000
                    || remaining <= 1000) {
                setSocketTimeout(want);
            }
        }

        void open(String email, String password) throws Exception {
            socket = (SSLSocket) SSLSocketFactory.getDefault()
                    .createSocket();
            socket.connect(new java.net.InetSocketAddress(HOST, PORT),
                    10000);
            setSocketTimeout(30000);
            // A raw SSLSocket validates the certificate chain
            // but not the hostname; without endpoint
            // identification a MITM with any valid certificate
            // would receive the app password at LOGIN.
            javax.net.ssl.SSLParameters params =
                    socket.getSSLParameters();
            params.setEndpointIdentificationAlgorithm("HTTPS");
            params.setServerNames(java.util.Collections
                    .singletonList(
                            new javax.net.ssl.SNIHostName(HOST)));
            socket.setSSLParameters(params);
            socket.startHandshake();
            in = new BufferedInputStream(socket.getInputStream(), 65536);
            out = socket.getOutputStream();
            beginPhase(System.currentTimeMillis() + 30_000,
                    30_000);
            readLine(); // greeting
            Response login = command("LOGIN " + quote(email)
                    + " " + quote(password));
            if (!login.ok) {
                throw new IOException("Gmailログイン失敗"
                        + "（アプリパスワードを確認してください）");
            }
        }

        private static String quote(String value) {
            // CR/LF can never be part of a credential; strip
            // them so input cannot inject IMAP commands.
            return "\"" + value.replaceAll("[\\r\\n]", "")
                    .replace("\\", "\\\\")
                    .replace("\"", "\\\"") + "\"";
        }

        void select(String folder) throws Exception {
            Response response = command("SELECT " + quote(folder));
            if (!response.ok) {
                throw new IOException("フォルダを開けません: "
                        + folder);
            }
            exists = 0;
            uidValidity = 0;
            uidNext = 0;
            for (String line : response.lines) {
                Matcher m = EXISTS_COUNT.matcher(line);
                if (m.find()) exists = Integer.parseInt(m.group(1));
                m = UIDVALIDITY.matcher(line);
                if (m.find()) uidValidity = Long.parseLong(m.group(1));
                m = UIDNEXT.matcher(line);
                if (m.find()) uidNext = Long.parseLong(m.group(1));
            }
        }

        /** Folder with the \\All attribute, else INBOX. */
        String allMailFolder() {
            try {
                Response response = command("LIST \"\" \"*\"");
                for (String line : response.lines) {
                    if (!line.contains("\\All")) continue;
                    Matcher m = LIST_FOLDER.matcher(line);
                    if (m.find()) return m.group(1);
                }
            } catch (Exception ignored) {
            }
            return "INBOX";
        }

        List<Long> search(String criteria) throws Exception {
            Response response = command("UID SEARCH " + criteria);
            List<Long> uids = new ArrayList<>();
            for (String line : response.lines) {
                if (!line.startsWith("* SEARCH")) continue;
                for (String token : line.substring(8).trim()
                        .split("\\s+")) {
                    if (!token.isEmpty()) {
                        uids.add(Long.parseLong(token));
                    }
                }
            }
            Collections.sort(uids);
            return uids;
        }

        void setTimeout(int ms) throws Exception {
            setSocketTimeout(ms);
        }

        /**
         * UID/FLAGS/INTERNALDATE for the newest INBOX_LIMIT
         * messages by sequence number: one small round trip,
         * no SEARCH ALL over the whole mailbox, no bodies.
         */
        List<FetchPart> fetchWindowMeta() throws Exception {
            if (exists <= 0) return new ArrayList<>();
            Response response = command("FETCH "
                    + windowStart(exists)
                    + ":* (UID FLAGS INTERNALDATE)");
            if (!response.ok) {
                throw new IOException("メール一覧の取得に失敗しました");
            }
            return response.fetches;
        }

        /**
         * Fetch bodies in bounded chunks: one giant UID FETCH
         * (card aggregation can ask for hundreds) would be a
         * single command whose response and memory grow with
         * the UID count, all under one 90s deadline. Each
         * chunk is its own command/deadline.
         */
        List<Message> fetch(List<Long> uids) throws Exception {
            List<Message> messages = new ArrayList<>();
            final int chunkSize = 50;
            for (int start = 0; start < uids.size();
                    start += chunkSize) {
                List<Long> chunk = uids.subList(start,
                        Math.min(uids.size(), start + chunkSize));
                StringBuilder set = new StringBuilder();
                for (Long uid : chunk) {
                    if (set.length() > 0) set.append(',');
                    set.append(uid);
                }
                Response response = command("UID FETCH " + set
                        + " (UID FLAGS INTERNALDATE BODY.PEEK[]<0."
                        + MESSAGE_CAP_BYTES + ">)");
                if (!response.ok) {
                    throw new IOException(
                            "メール取得に失敗しました");
                }
                for (FetchPart part : response.fetches) {
                    Message message = parseMessage(part.literal);
                    message.uid = part.uid;
                    message.unread =
                            !part.flags.contains("\\Seen");
                    message.dateMs =
                            parseInternalDate(part.internalDate);
                    messages.add(message);
                }
            }
            messages.sort((a, b) ->
                    Long.compare(b.dateMs, a.dateMs));
            return messages;
        }


        /**
         * One IDLE round: wait up to timeoutMs for a pushed
         * change, then DONE and drain the tagged reply.
         * Returns true when the mailbox changed.
         */
        boolean idleOnce(long timeoutMs) throws Exception {
            // Whole-round deadline anchored at the start:
            // untagged keepalive lines (or a slow byte drip
            // inside one line) must not extend the wait past
            // timeoutMs, or re-IDLE never happens and Gmail
            // drops the connection at ~29 minutes anyway.
            long startMs = System.currentTimeMillis();
            String tag = "a" + (++tagSequence);
            out.write((tag + " IDLE\r\n")
                    .getBytes(StandardCharsets.UTF_8));
            out.flush();
            beginPhase(startMs + 30_000, 30_000);
            String continuation = readRawLine();
            if (!continuation.startsWith("+")) {
                throw new IOException("IDLEを開始できません: "
                        + continuation);
            }
            boolean changed = false;
            beginPhase(startMs + timeoutMs, timeoutMs);
            try {
                while (true) {
                    String line = readRawLine();
                    if (isIdleChangeLine(line)) {
                        changed = true;
                        break;
                    }
                    // "* OK Still here" etc.: keep waiting,
                    // but only until the start-anchored
                    // deadline (checkDeadline in readRawLine).
                }
            } catch (SocketTimeoutException e) {
                // Quiet period elapsed: re-IDLE before Gmail's
                // ~29-minute IDLE limit drops the connection.
            }
            // DONE drain gets its own bounded phase; a dripping
            // drain must not hang the IDLE thread either.
            beginPhase(System.currentTimeMillis() + 30_000,
                    30_000);
            out.write("DONE\r\n".getBytes(StandardCharsets.UTF_8));
            out.flush();
            while (true) {
                String line = readRawLine();
                if (line.startsWith(tag + " ")) {
                    if (!line.startsWith(tag + " OK")) {
                        throw new IOException("IDLE終了エラー: "
                                + line);
                    }
                    return changed;
                }
            }
        }

        void closeSocketOnly() {
            try {
                if (socket != null) socket.close();
            } catch (Exception ignored) {
            }
        }

        private static long parseInternalDate(String value) {
            if (value == null) return 0;
            try {
                SimpleDateFormat format = new SimpleDateFormat(
                        "dd-MMM-yyyy HH:mm:ss Z", Locale.US);
                format.setLenient(false);
                return format.parse(value.trim()).getTime();
            } catch (Exception e) {
                return 0;
            }
        }

        static final class FetchPart {
            long uid;
            String flags = "";
            String internalDate;
            byte[] literal = new byte[0];
        }

        private static final class Response {
            boolean ok;
            List<String> lines = new ArrayList<>();
            List<FetchPart> fetches = new ArrayList<>();
        }

        private Response command(String command) throws Exception {
            String tag = "a" + (++tagSequence);
            out.write((tag + " " + command + "\r\n")
                    .getBytes(StandardCharsets.UTF_8));
            out.flush();
            Response response = new Response();
            FetchPart currentFetch = null;
            // Overall command deadline: SoTimeout resets per
            // read, so untagged-line spam or a byte drip
            // inside one line/literal could otherwise hold
            // INBOX_LOCK (and every mail refresh behind it)
            // indefinitely. readRawLine/readExactly enforce
            // this same deadline inside their loops. A shorter
            // armed timeout (pooled-socket 3s fail-fast) stays
            // the per-read cap for this command.
            long cap = armedTimeoutMs > 0 && armedTimeoutMs < 30_000
                    ? armedTimeoutMs : 30_000;
            beginPhase(System.currentTimeMillis() + 90_000, cap);
            while (true) {
                checkDeadline();
                Line line = readLineWithLiteral();
                String text = line.text;
                if (text.startsWith(tag + " ")) {
                    response.ok = text.startsWith(tag + " OK");
                    return response;
                }
                response.lines.add(text);
                if (text.contains(" FETCH (")) {
                    currentFetch = new FetchPart();
                    Matcher m = FETCH_UID.matcher(text);
                    if (m.find()) {
                        currentFetch.uid = Long.parseLong(m.group(1));
                    }
                    m = FETCH_FLAGS.matcher(text);
                    if (m.find()) currentFetch.flags = m.group(1);
                    m = FETCH_INTERNAL_DATE.matcher(text);
                    if (m.find()) {
                        currentFetch.internalDate = m.group(1);
                    }
                    if (line.literal != null) {
                        currentFetch.literal = line.literal;
                    }
                    response.fetches.add(currentFetch);
                } else if (currentFetch != null
                        && line.literal != null) {
                    currentFetch.literal = line.literal;
                }
            }
        }

        private static final class Line {
            String text;
            byte[] literal;
        }

        private String readLine() throws Exception {
            return readLineWithLiteral().text;
        }

        /**
         * One logical response line; a trailing {n} literal is
         * read as raw bytes and the remainder of the line (often
         * just ")") is appended to the text.
         */
        private Line readLineWithLiteral() throws Exception {
            Line line = new Line();
            StringBuilder text = new StringBuilder();
            while (true) {
                String segment = readRawLine();
                Matcher m = LITERAL_TAIL.matcher(segment);
                if (!m.find()) {
                    text.append(segment);
                    break;
                }
                text.append(segment, 0, m.start());
                int length = Integer.parseInt(m.group(1));
                if (length < 0 || length > 4 * 1024 * 1024) {
                    throw new IOException(
                            "Gmail応答が大きすぎます");
                }
                line.literal = readExactly(length);
            }
            line.text = text.toString();
            return line;
        }

        private String readRawLine() throws Exception {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            int b;
            while (true) {
                // Deadline check inside the byte loop: a line
                // dripped byte-by-byte under SoTimeout must
                // still die at the phase deadline.
                checkDeadline();
                b = in.read();
                if (b < 0) break;
                if (b == '\n') break;
                if (b != '\r') buffer.write(b);
                if (buffer.size() > 1024 * 1024) {
                    throw new IOException(
                            "Gmail応答が大きすぎます");
                }
            }
            if (b < 0 && buffer.size() == 0) {
                throw new IOException("Gmail接続が切断されました");
            }
            return buffer.toString(StandardCharsets.ISO_8859_1.name());
        }

        private byte[] readExactly(int length) throws Exception {
            byte[] bytes = new byte[length];
            int offset = 0;
            while (offset < length) {
                // Same phase deadline inside the literal loop:
                // a slow-dripped literal must not outlive the
                // command/IDLE deadline that contains it.
                checkDeadline();
                int read = in.read(bytes, offset, length - offset);
                if (read < 0) {
                    throw new IOException("Gmail接続が切断されました");
                }
                offset += read;
            }
            return bytes;
        }

        @Override
        public void close() {
            try {
                if (out != null) {
                    out.write("a999 LOGOUT\r\n"
                            .getBytes(StandardCharsets.UTF_8));
                    out.flush();
                }
            } catch (Exception ignored) {
            }
            try {
                if (socket != null) socket.close();
            } catch (Exception ignored) {
            }
        }
    }
}
