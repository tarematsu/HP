package com.tarematsu.news;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Attachment refs inside main-chat message text
 * (2026-12-25 user request: they showed as "[image]" tags
 * in the フェリス tab). Shapes seen in history:
 *   [image:image/jpeg workspace/user/files/x.png]
 *   ![alt](sandbox://workspace/your_files/x.webp)
 *   [label](sandbox://workspace/your_files/x.mp4)
 *   [label](https://example.com/page)
 *   bare sandbox://workspace/... and bare https URLs
 * Sandbox/workspace refs are fetched from the cloud
 * attachment store (VM uploader fills it, paired reads);
 * https refs load directly. Parsing strips the refs from
 * the displayed text and returns them in order.
 */
final class ChatAttachments {
    static final class Attachment {
        final String kind; // image|video|audio|file|link
        final String mime;
        final String ref; // workspace path or https URL
        final String label;

        Attachment(String kind, String mime, String ref,
                String label) {
            this.kind = kind;
            this.mime = mime;
            this.ref = ref;
            this.label = label;
        }

        boolean isRemote() {
            return ref.startsWith("http://")
                    || ref.startsWith("https://");
        }

        String name() {
            if (label != null && !label.isEmpty()
                    && !"image".equals(label)) return label;
            String path = ref;
            int q = path.indexOf('?');
            if (q >= 0) path = path.substring(0, q);
            int slash = path.lastIndexOf('/');
            String name = slash >= 0
                    ? path.substring(slash + 1) : path;
            try {
                name = java.net.URLDecoder.decode(name, "UTF-8");
            } catch (Exception ignored) {
            }
            return name.isEmpty() ? kind : name;
        }
    }

    static final class Parsed {
        final String text;
        final List<Attachment> attachments;
        // Choice buttons (2026-12-25 user request): the
        // bridge rewrites a muse.create_options widget
        // token into [[felis-options:[...json...]]] so
        // the tab can render tappable buttons; a raw
        // [[hatch_widget:...]] token (old history, or a
        // widget whose options never reached the bridge)
        // is stripped so it never shows as literal text.
        final List<String> options;
        // Appearance-order segments: String text runs and
        // Attachment objects interleaved as written, so
        // the bubble renders media where it sat in the
        // message instead of text-first / media-after
        // (2026-12-26 order report).
        final List<Object> segments;

        Parsed(String text, List<Attachment> attachments) {
            this(text, attachments, new ArrayList<>(),
                    new ArrayList<>());
        }

        Parsed(String text, List<Attachment> attachments,
                List<String> options) {
            this(text, attachments, options,
                    new ArrayList<>());
        }

        Parsed(String text, List<Attachment> attachments,
                List<String> options,
                List<Object> segments) {
            this.text = text;
            this.attachments = attachments;
            this.options = options;
            this.segments = segments;
        }
    }

    private static final Pattern OPTIONS_MARKER =
            Pattern.compile(
                    "\\[\\[felis-options:(\\[.*?\\])\\]\\]",
                    Pattern.DOTALL);
    private static final Pattern WIDGET_TOKEN =
            Pattern.compile(
                    "\\*{0,2}\\[\\[hatch_widget:[^\\]]+\\]\\]"
                            + "\\*{0,2}");

    /** Extract choice-button labels, removing the marker
     *  (and any raw widget token) from the text. */
    static List<String> extractOptions(StringBuilder text) {
        List<String> options = new ArrayList<>();
        Matcher marker = OPTIONS_MARKER.matcher(text);
        if (marker.find()) {
            try {
                org.json.JSONArray array =
                        new org.json.JSONArray(marker.group(1));
                for (int i = 0; i < array.length()
                        && options.size() < 8; i++) {
                    String label = array.optString(i, "")
                            .trim();
                    if (!label.isEmpty()
                            && label.length() <= 200) {
                        options.add(label);
                    }
                }
            } catch (Exception ignored) {
            }
            text.delete(marker.start(), marker.end());
        }
        Matcher token = WIDGET_TOKEN.matcher(text);
        while (token.find()) {
            text.delete(token.start(), token.end());
            token = WIDGET_TOKEN.matcher(text);
        }
        return options;
    }

    private static final Pattern TAG = Pattern.compile(
            "\\[(image|video|audio|file|document)"
                    + ":([^\\s\\]]+)\\s+([^\\]]+)\\]");
    private static final Pattern MD_IMAGE = Pattern.compile(
            "!\\[([^\\]]*)\\]\\(([^)\\s]+)\\)");
    private static final Pattern MD_LINK = Pattern.compile(
            "\\[([^\\]]+)\\]\\((sandbox://[^)\\s]+"
                    + "|https?://[^)\\s]+)\\)");
    private static final Pattern BARE_SANDBOX = Pattern.compile(
            "sandbox://[^\\s<>\")）]+");

    private ChatAttachments() {
    }

    static Parsed parse(String raw) {
        // Single pass in appearance order (2026-12-25
        // audio report): applying patterns one kind at a
        // time reordered mixed attachments (a tag-shaped
        // wav jumped ahead of an earlier markdown mp3).
        String text = raw == null ? "" : raw;
        List<Attachment> out = new ArrayList<>();
        List<Object> segments = new ArrayList<>();
        List<String> options = new ArrayList<>();
        StringBuilder kept = new StringBuilder();
        int pos = 0;
        while (pos < text.length()) {
            Matcher best = null;
            int bestKind = -1;
            Pattern[] patterns = {TAG, MD_IMAGE, MD_LINK,
                    BARE_SANDBOX};
            for (int i = 0; i < patterns.length; i++) {
                Matcher m = patterns[i].matcher(text);
                m.region(pos, text.length());
                if (m.find() && (best == null
                        || m.start() < best.start())) {
                    best = m;
                    bestKind = i;
                }
            }
            if (best == null) break;
            kept.append(text, pos, best.start());
            Attachment attachment = null;
            if (bestKind == 0) {
                attachment = new Attachment(
                        kindOf(best.group(1), best.group(2),
                                best.group(3)),
                        best.group(2),
                        normalizeRef(best.group(3).trim()), "");
            } else if (bestKind == 1) {
                String ref = best.group(2).trim();
                attachment = new Attachment(
                        kindOf("image", "", ref), "",
                        normalizeRef(ref),
                        best.group(1).trim());
            } else if (bestKind == 2) {
                String label = best.group(1).trim();
                String ref = best.group(2).trim();
                String kind = kindOf("", "", ref);
                if (ref.startsWith("sandbox://")
                        || !"file".equals(kind)) {
                    attachment = new Attachment(kind, "",
                            normalizeRef(ref), label);
                } else {
                    // Plain web link: keep label + URL so
                    // the bubble linkifier makes it
                    // tappable.
                    kept.append(label).append(" ").append(ref);
                }
            } else {
                String ref = best.group();
                attachment = new Attachment(
                        kindOf("", "", ref), "",
                        normalizeRef(ref), "");
            }
            if (attachment != null) {
                flushSegment(kept, segments, options);
                out.add(attachment);
                segments.add(attachment);
            }
            pos = best.end();
        }
        kept.append(text, pos, text.length());
        flushSegment(kept, segments, options);
        StringBuilder joined = new StringBuilder();
        for (Object segment : segments) {
            if (segment instanceof String) {
                if (joined.length() > 0) {
                    joined.append("\n\n");
                }
                joined.append((String) segment);
            }
        }
        return new Parsed(joined.toString(), out, options,
                segments);
    }

    private static void flushSegment(StringBuilder kept,
            List<Object> segments, List<String> options) {
        options.addAll(extractOptions(kept));
        // quoteReplacement: a bare backslash-n
        // replacement is read by Matcher as an
        // escaped 'n', turning blank lines into
        // literal "nn" in the bubble (found by
        // FelisPathsTest, 2026-12-25).
        String cleaned = kept.toString()
                .replaceAll("[ \t]+\n",
                        Matcher.quoteReplacement("\n"))
                .replaceAll("\n{3,}",
                        Matcher.quoteReplacement("\n\n"))
                .trim();
        kept.setLength(0);
        if (!cleaned.isEmpty()) segments.add(cleaned);
    }

    /** True when the message is only audio attachments
     *  (no body text). Such messages get no notification
     *  and no TTS placeholder (2026-12-26 user request:
     *  delete the 「音声が届いたよ」 notification); the
     *  bubble with its play button still shows in the tab. */
    static boolean isAudioOnly(String raw) {
        Parsed parsed = parse(raw);
        if (!parsed.text.isEmpty()
                || parsed.attachments.isEmpty()) {
            return false;
        }
        for (Attachment a : parsed.attachments) {
            if (!"audio".equals(a.kind)) return false;
        }
        return true;
    }

    /** Text safe for notification/TTS: refs removed, and a
     *  short placeholder when the message was only media.
     *  Audio-only messages yield "" (no placeholder). */
    static String displayText(String raw) {
        Parsed parsed = parse(raw);
        if (!parsed.text.isEmpty()) return parsed.text;
        for (Attachment a : parsed.attachments) {
            switch (a.kind) {
                case "image": return "画像が届いたよ";
                case "video": return "動画が届いたよ";
                case "audio": continue;
                default: return "ファイルが届いたよ";
            }
        }
        return "";
    }

    static String normalizeRef(String ref) {
        if (ref.startsWith("http://")
                || ref.startsWith("https://")) return ref;
        String path = ref.replaceFirst("^sandbox://", "")
                .replaceFirst("^~/", "")
                .replaceFirst("^workspace/", "");
        return path;
    }

    static String kindOf(String hint, String mime, String ref) {
        String m = mime == null ? ""
                : mime.toLowerCase(Locale.ROOT);
        if (m.startsWith("image/")) return "image";
        if (m.startsWith("video/")) return "video";
        if (m.startsWith("audio/")) return "audio";
        String path = ref == null ? ""
                : ref.toLowerCase(Locale.ROOT);
        int q = path.indexOf('?');
        if (q >= 0) path = path.substring(0, q);
        if (path.matches(".*\\.(png|jpe?g|gif|webp|bmp|avif)$")) {
            return "image";
        }
        if (path.matches(".*\\.(mp4|webm|mov|m4v|3gp)$")) {
            return "video";
        }
        if (path.matches(".*\\.(mp3|wav|ogg|m4a|aac|flac)$")) {
            return "audio";
        }
        if ("image".equals(hint) || "video".equals(hint)
                || "audio".equals(hint)) return hint;
        return "file";
    }

}
