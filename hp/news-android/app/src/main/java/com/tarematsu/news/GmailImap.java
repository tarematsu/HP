package com.tarematsu.news;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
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

    static boolean isConfigured(Context context) {
        return !email(context).isEmpty()
                && password(context) != null;
    }

    static String email(Context context) {
        return prefs(context).getString(KEY_EMAIL, "").trim();
    }

    static void saveCredentials(Context context, String email,
            String appPassword) throws Exception {
        String cleaned = appPassword.replaceAll("\\s+", "");
        prefs(context).edit()
                .putString(KEY_EMAIL, email.trim())
                .putString(KEY_PASSWORD_ENC, encrypt(cleaned))
                .apply();
    }

    static void clearCredentials(Context context) {
        prefs(context).edit().clear().apply();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS,
                Context.MODE_PRIVATE);
    }

    private static String password(Context context) {
        String enc = prefs(context).getString(KEY_PASSWORD_ENC, "");
        if (enc == null || enc.isEmpty()) return null;
        try {
            return decrypt(enc);
        } catch (Exception e) {
            return null;
        }
    }

    private static SecretKey keystoreKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEYSTORE_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) store.getEntry(
                    KEYSTORE_ALIAS, null)).getSecretKey();
        }
        KeyGenerator generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
                KEYSTORE_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT
                        | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(
                        KeyProperties.ENCRYPTION_PADDING_NONE)
                .build());
        return generator.generateKey();
    }

    private static String encrypt(String plain) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, keystoreKey());
        byte[] iv = cipher.getIV();
        byte[] body = cipher.doFinal(
                plain.getBytes(StandardCharsets.UTF_8));
        byte[] joined = new byte[iv.length + body.length];
        System.arraycopy(iv, 0, joined, 0, iv.length);
        System.arraycopy(body, 0, joined, iv.length, body.length);
        return Base64.encodeToString(joined, Base64.NO_WRAP);
    }

    private static String decrypt(String encoded) throws Exception {
        byte[] joined = Base64.decode(encoded, Base64.NO_WRAP);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, keystoreKey(),
                new GCMParameterSpec(128, joined, 0, 12));
        return new String(cipher.doFinal(joined, 12,
                joined.length - 12), StandardCharsets.UTF_8);
    }

    // ---------- public fetches ----------

    /** Verify credentials; returns inbox message count. */
    static int testConnection(Context context) throws Exception {
        try (Client client = connect(context)) {
            client.select("INBOX");
            return client.exists;
        }
    }

    /**
     * Latest inbox messages in the snapshot shape NewsStore
     * already renders: {messages:[{id,from,subject,snippet,body,
     * dateMs,unread,attachments}]} newest first.
     */
    static JSONObject fetchInboxSnapshot(Context context)
            throws Exception {
        try (Client client = connect(context)) {
            client.select("INBOX");
            List<Long> uids = client.search("ALL");
            if (uids.size() > INBOX_LIMIT) {
                uids = uids.subList(uids.size() - INBOX_LIMIT,
                        uids.size());
            }
            List<Message> messages = client.fetch(uids);
            JSONArray array = new JSONArray();
            for (Message message : messages) {
                array.put(message.toJson());
            }
            JSONObject snapshot = new JSONObject();
            snapshot.put("messages", array);
            snapshot.put("uidValidity", client.uidValidity);
            return snapshot;
        }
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
        try (Client client = connect(context)) {
            client.select("INBOX");
            watermarkOut[0] = Math.max(0, client.uidNext - 1);
            watermarkOut[1] = client.uidValidity;
            if (watermarkUid <= 0
                    || uidValidity != client.uidValidity) {
                return Collections.emptyList();
            }
            List<Long> uids = client.search(
                    "UID " + (watermarkUid + 1) + ":* UNSEEN");
            // UID range search always matches the last message
            // even when its UID is below the range start.
            uids.removeIf(uid -> uid <= watermarkUid);
            if (uids.size() > 20) {
                uids = uids.subList(uids.size() - 20, uids.size());
            }
            return client.fetch(uids);
        }
    }


    // ---------- realtime IDLE ----------

    private static volatile Client activeIdleClient;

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
     * mailbox change (new mail). This is the realtime path:
     * no polling, the socket sits idle and only wakes on push,
     * so battery cost is one re-IDLE every 25 minutes (Gmail
     * drops IDLE at ~29 min) plus a packet per new mail.
     * Returns when {@code keepRunning} goes false; throws on
     * connection failure so the caller can back off/reconnect.
     */
    static void runIdle(Context context,
            java.util.function.BooleanSupplier keepRunning,
            Runnable onChanged) throws Exception {
        try (Client client = connect(context)) {
            activeIdleClient = client;
            try {
                client.select("INBOX");
                client.socket.setKeepAlive(true);
                while (keepRunning.getAsBoolean()) {
                    boolean changed = client.idleOnce(
                            25L * 60 * 1000);
                    if (!keepRunning.getAsBoolean()) break;
                    if (changed) onChanged.run();
                }
            } finally {
                if (activeIdleClient == client) {
                    activeIdleClient = null;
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
            List<Message> notices = client.fetch(client.search(
                    "SINCE " + since
                            + " FROM \"statement@vpass.ne.jp\""));
            List<Message> bills = client.fetch(client.search(
                    "SINCE " + since
                            + " FROM \"hello@octopusenergy.co.jp\""));
            List<Message> orders = client.fetch(client.search(
                    "SINCE " + since
                            + " FROM \"auto-confirm@amazon.co.jp\""));
            return aggregateCardUsage(notices, bills, orders,
                    now.get(Calendar.YEAR),
                    now.get(Calendar.MONTH) + 1);
        }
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

    /** Parse one usage notice; null when it is not one. */
    static CardItem parseVpassNotice(String body, boolean[] cancel) {
        if (body == null) return null;
        Matcher matcher = VPASS_PATTERN.matcher(body);
        if (!matcher.find()) return null;
        CardItem item = new CardItem();
        item.date = matcher.group(1) + "-" + matcher.group(2)
                + "-" + matcher.group(3);
        item.place = matcher.group(4).replaceAll("\\s+", " ")
                .trim();
        cancel[0] = "取消".equals(matcher.group(5));
        item.amountYen = Math.round(Double.parseDouble(
                matcher.group(6).replace(",", "")));
        item.epochMs = epochOfDate(item.date);
        return item;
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
                ? Long.parseLong(matcher.group(1).replace(",", ""))
                : -1;
    }

    private static final Pattern AMAZON_TOTAL = Pattern.compile(
            "注文合計[:：]?\\s*[￥¥]\\s*([\\d,]+)");

    /** Amazon order total + abbreviated product; null if none. */
    static CardItem parseAmazonOrder(Message message) {
        Matcher matcher = AMAZON_TOTAL.matcher(message.body);
        if (!matcher.find()) return null;
        CardItem item = new CardItem();
        item.amountYen = Long.parseLong(
                matcher.group(1).replace(",", ""));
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
        String monthKey = String.format(Locale.JAPAN,
                "%04d-%02d", year, month);
        Calendar prevCal = Calendar.getInstance(
                TimeZone.getTimeZone("Asia/Tokyo"));
        prevCal.set(year, month - 2, 1);
        String prevKey = String.format(Locale.JAPAN, "%04d-%02d",
                prevCal.get(Calendar.YEAR),
                prevCal.get(Calendar.MONTH) + 1);

        List<CardItem> purchases = new ArrayList<>();
        List<CardItem> cancels = new ArrayList<>();
        for (Message notice : notices) {
            boolean[] cancel = {false};
            CardItem item = parseVpassNotice(notice.body, cancel);
            if (item == null) continue;
            (cancel[0] ? cancels : purchases).add(item);
        }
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
        for (Message bill : bills) {
            long total = parseOctopusBill(bill.subject, bill.body);
            if (total < 0) continue;
            String key = monthKeyOf(bill.dateMs);
            CardItem existing = billByMonth.get(key);
            if (existing == null || bill.dateMs > existing.epochMs) {
                CardItem item = new CardItem();
                item.date = dateOf(bill.dateMs);
                item.place = "オクトパスエナジー";
                item.amountYen = total;
                item.epochMs = bill.dateMs;
                billByMonth.put(key, item);
            }
        }
        purchases.addAll(billByMonth.values());

        List<CardItem> amazonOrders = new ArrayList<>();
        for (Message order : orders) {
            CardItem parsed = parseAmazonOrder(order);
            if (parsed != null) amazonOrders.add(parsed);
        }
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
        for (CardItem item : items) total += item.amountYen;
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
            String flat = body.replaceAll("\\s+", " ").trim();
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
        MimePart part = parsePart(raw, 0, raw.length);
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
        String text;
        /** Set when text came from text/html, so a real
         * text/plain part wins in multipart/alternative. */
        String htmlText;
        List<String[]> attachments = new ArrayList<>();
    }

    private static MimePart parsePart(byte[] raw, int start,
            int end) {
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
        if (type.startsWith("multipart/") && boundary != null) {
            String plain = null;
            String html = null;
            for (int[] range : splitBoundary(raw, bodyStart, end,
                    boundary)) {
                MimePart child = parsePart(raw, range[0], range[1]);
                part.attachments.addAll(child.attachments);
                if (child.text != null && plain == null
                        && child.htmlText == null) {
                    plain = child.text;
                } else if (child.htmlText != null && html == null) {
                    html = child.htmlText;
                }
            }
            part.text = plain != null ? plain : html;
            part.htmlText = plain == null ? html : null;
            return part;
        }
        String disposition = part.headers.getOrDefault(
                "content-disposition", "");
        String filename = headerParam(disposition, "filename");
        if (filename == null) {
            filename = headerParam(contentType, "name");
        }
        byte[] decoded = decodeTransfer(raw, bodyStart, end,
                part.headers.getOrDefault(
                        "content-transfer-encoding", ""));
        if (filename != null
                || disposition.toLowerCase(Locale.ROOT)
                        .startsWith("attachment")) {
            part.attachments.add(new String[] {
                decodeHeader(filename == null
                        ? "添付ファイル" : filename),
                String.valueOf(decoded.length)});
            return part;
        }
        if (type.equals("text/plain") || type.isEmpty()) {
            part.text = decodeCharset(decoded,
                    headerParam(contentType, "charset"));
        } else if (type.equals("text/html")) {
            part.htmlText = htmlToText(decodeCharset(decoded,
                    headerParam(contentType, "charset")));
            part.text = part.htmlText;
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

    static String htmlToText(String html) {
        String text = html
                .replaceAll("(?is)<(script|style)[^>]*>.*?</\\1>", " ")
                .replaceAll("(?i)<br\\s*/?>", "\n")
                .replaceAll("(?i)</(p|div|tr|li|h[1-6])>", "\n")
                .replaceAll("<[^>]+>", " ");
        text = text.replace("&nbsp;", " ")
                .replace("&amp;", "&").replace("&lt;", "<")
                .replace("&gt;", ">").replace("&quot;", "\"")
                .replace("&#39;", "'");
        return text.replaceAll("[ \\t]+", " ")
                .replaceAll("\n{3,}", "\n\n").trim();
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
        long uidValidity;
        long uidNext;

        void open(String email, String password) throws Exception {
            socket = (SSLSocket) SSLSocketFactory.getDefault()
                    .createSocket(HOST, PORT);
            socket.setSoTimeout(30000);
            socket.startHandshake();
            in = new BufferedInputStream(socket.getInputStream());
            out = socket.getOutputStream();
            readLine(); // greeting
            Response login = command("LOGIN " + quote(email)
                    + " " + quote(password));
            if (!login.ok) {
                throw new IOException("Gmailログイン失敗"
                        + "（アプリパスワードを確認してください）");
            }
        }

        private static String quote(String value) {
            return "\"" + value.replace("\\", "\\\\")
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
                Matcher m = Pattern.compile(
                        "\\* (\\d+) EXISTS").matcher(line);
                if (m.find()) exists = Integer.parseInt(m.group(1));
                m = Pattern.compile("UIDVALIDITY (\\d+)")
                        .matcher(line);
                if (m.find()) uidValidity = Long.parseLong(m.group(1));
                m = Pattern.compile("UIDNEXT (\\d+)").matcher(line);
                if (m.find()) uidNext = Long.parseLong(m.group(1));
            }
        }

        /** Folder with the \\All attribute, else INBOX. */
        String allMailFolder() {
            try {
                Response response = command("LIST \"\" \"*\"");
                for (String line : response.lines) {
                    if (!line.contains("\\All")) continue;
                    Matcher m = Pattern.compile(
                            "\"([^\"]*)\"\\s*$").matcher(line);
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

        List<Message> fetch(List<Long> uids) throws Exception {
            List<Message> messages = new ArrayList<>();
            if (uids.isEmpty()) return messages;
            StringBuilder set = new StringBuilder();
            for (Long uid : uids) {
                if (set.length() > 0) set.append(',');
                set.append(uid);
            }
            Response response = command("UID FETCH " + set
                    + " (UID FLAGS INTERNALDATE BODY.PEEK[]<0."
                    + MESSAGE_CAP_BYTES + ">)");
            if (!response.ok) {
                throw new IOException("メール取得に失敗しました");
            }
            for (FetchPart part : response.fetches) {
                Message message = parseMessage(part.literal);
                message.uid = part.uid;
                message.unread = !part.flags.contains("\\Seen");
                message.dateMs = parseInternalDate(part.internalDate);
                messages.add(message);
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
            String tag = "a" + (++tagSequence);
            out.write((tag + " IDLE\r\n")
                    .getBytes(StandardCharsets.UTF_8));
            out.flush();
            socket.setSoTimeout(30000);
            String continuation = readRawLine();
            if (!continuation.startsWith("+")) {
                throw new IOException("IDLEを開始できません: "
                        + continuation);
            }
            boolean changed = false;
            socket.setSoTimeout((int) timeoutMs);
            try {
                while (true) {
                    String line = readRawLine();
                    if (isIdleChangeLine(line)) {
                        changed = true;
                        break;
                    }
                    // "* OK Still here" etc.: keep waiting.
                }
            } catch (SocketTimeoutException e) {
                // Quiet period elapsed: re-IDLE before Gmail's
                // ~29-minute IDLE limit drops the connection.
            }
            socket.setSoTimeout(30000);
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
                return format.parse(value.trim()).getTime();
            } catch (Exception e) {
                return 0;
            }
        }

        private static final class FetchPart {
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
            while (true) {
                Line line = readLineWithLiteral();
                String text = line.text;
                if (text.startsWith(tag + " ")) {
                    response.ok = text.startsWith(tag + " OK");
                    return response;
                }
                response.lines.add(text);
                if (text.contains(" FETCH (")) {
                    currentFetch = new FetchPart();
                    Matcher m = Pattern.compile("UID (\\d+)")
                            .matcher(text);
                    if (m.find()) {
                        currentFetch.uid = Long.parseLong(m.group(1));
                    }
                    m = Pattern.compile("FLAGS \\(([^)]*)\\)")
                            .matcher(text);
                    if (m.find()) currentFetch.flags = m.group(1);
                    m = Pattern.compile(
                            "INTERNALDATE \"([^\"]*)\"")
                            .matcher(text);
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
                Matcher m = Pattern.compile("\\{(\\d+)\\}$")
                        .matcher(segment);
                if (!m.find()) {
                    text.append(segment);
                    break;
                }
                text.append(segment, 0, m.start());
                int length = Integer.parseInt(m.group(1));
                line.literal = readExactly(length);
            }
            line.text = text.toString();
            return line;
        }

        private String readRawLine() throws Exception {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            int b;
            while ((b = in.read()) >= 0) {
                if (b == '\n') break;
                if (b != '\r') buffer.write(b);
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
