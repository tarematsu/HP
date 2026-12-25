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

        Parsed(String text, List<Attachment> attachments) {
            this.text = text;
            this.attachments = attachments;
        }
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
        List<Attachment> out = new ArrayList<>();
        String text = raw == null ? "" : raw;
        text = replace(text, TAG, m -> {
            String kind = kindOf(m.group(1), m.group(2),
                    m.group(3));
            out.add(new Attachment(kind, m.group(2),
                    normalizeRef(m.group(3).trim()), ""));
            return "";
        });
        text = replace(text, MD_IMAGE, m -> {
            String ref = m.group(2).trim();
            out.add(new Attachment(
                    kindOf("image", "", ref), "",
                    normalizeRef(ref), m.group(1).trim()));
            return "";
        });
        text = replace(text, MD_LINK, m -> {
            String label = m.group(1).trim();
            String ref = m.group(2).trim();
            String kind = kindOf("", "", ref);
            if (ref.startsWith("sandbox://")
                    || !"file".equals(kind)) {
                out.add(new Attachment(kind, "",
                        normalizeRef(ref), label));
                return "";
            }
            // Plain web link: keep label + URL so the
            // bubble linkifier makes it tappable.
            return label + " " + ref;
        });
        text = replace(text, BARE_SANDBOX, m -> {
            String ref = m.group();
            out.add(new Attachment(kindOf("", "", ref), "",
                    normalizeRef(ref), ""));
            return "";
        });
        text = text.replaceAll("[ \\t]+\\n", "\n")
                .replaceAll("\\n{3,}", "\n\n").trim();
        return new Parsed(text, out);
    }

    /** Text safe for notification/TTS: refs removed, and a
     *  short placeholder when the message was only media. */
    static String displayText(String raw) {
        Parsed parsed = parse(raw);
        if (!parsed.text.isEmpty()) return parsed.text;
        for (Attachment a : parsed.attachments) {
            switch (a.kind) {
                case "image": return "画像が届いたよ";
                case "video": return "動画が届いたよ";
                case "audio": return "音声が届いたよ";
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

    private interface Replacer {
        String apply(Matcher matcher);
    }

    private static String replace(String text, Pattern pattern,
            Replacer replacer) {
        Matcher matcher = pattern.matcher(text);
        StringBuffer out = new StringBuffer();
        while (matcher.find()) {
            matcher.appendReplacement(out,
                    Matcher.quoteReplacement(
                            replacer.apply(matcher)));
        }
        matcher.appendTail(out);
        return out.toString();
    }
}
