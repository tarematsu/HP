package com.tarematsu.news;

import android.graphics.Color;
import android.graphics.Typeface;
import android.text.Spannable;
import android.text.SpannableStringBuilder;
import android.text.style.BackgroundColorSpan;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StrikethroughSpan;
import android.text.style.StyleSpan;
import android.text.style.TypefaceSpan;
import android.text.style.URLSpan;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Basic Markdown for chat bubbles (2026-12-25 user
 * request: **bold** showed literally in the Felis tab).
 * Covers bold, italic, strikethrough, inline code and
 * fenced blocks, links (label + bare URL), headings,
 * bullet/numbered lists, quotes and rules. Deliberately
 * small: anything unrecognized stays literal text, and
 * the caller keeps the raw source for long-press copy,
 * so rendering never destroys the original.
 */
final class ChatMarkdown {
    private static final int CODE_BG = Color.rgb(38, 43, 52);
    private static final int QUOTE_INK = Color.rgb(170, 178, 190);
    private static final Pattern HEADING =
            Pattern.compile("^(#{1,6})\\s+(.*)$");
    private static final Pattern BULLET =
            Pattern.compile("^\\s*[-*+]\\s+(.*)$");
    private static final Pattern NUMBERED =
            Pattern.compile("^\\s*(\\d{1,3})[.)]\\s+(.*)$");
    private static final Pattern QUOTE =
            Pattern.compile("^>\\s?(.*)$");
    private static final Pattern RULE =
            Pattern.compile("^\\s*(?:-{3,}|\\*{3,}|_{3,})\\s*$");

    private ChatMarkdown() {
    }

    /** Plain text for notifications (2026-12-26 user
     *  request): bracketed instruction segments
     *  (［…］, […], 【…】) and Markdown emphasis symbols
     *  (** etc.) are removed; the message body itself is
     *  unchanged everywhere else. Link labels survive,
     *  image embeds and bare URLs do not. */
    static String notificationText(String raw) {
        String out = raw == null ? "" : raw;
        out = out.replaceAll(
                "!\\[[^\\]]*\\]\\([^)]*\\)", "");
        out = out.replaceAll(
                "\\[([^\\]]+)\\]\\((?:https?|sandbox)://[^)]*\\)",
                "$1");
        // Bracketed segments, innermost first so nested
        // brackets cannot leave a tail behind.
        String prev;
        do {
            prev = out;
            out = out.replaceAll("［[^［］]*］", "")
                    .replaceAll("【[^【】]*】", "")
                    .replaceAll("\\[[^\\[\\]]*\\]", "");
        } while (!out.equals(prev));
        out = out.replaceAll("(?m)^\\s*```.*$", "")
                .replaceAll("(?m)^#{1,6}\\s+", "")
                .replaceAll("(?m)^>\\s?", "")
                .replaceAll("(?m)^\\s*[-*+]\\s+", "")
                .replaceAll("\\*\\*|__|~~|`", "")
                .replaceAll("(?<!\\*)\\*(?!\\*)", "")
                .replaceAll("(?<![A-Za-z0-9])_"
                        + "|_(?![A-Za-z0-9])", "")
                .replaceAll("[ \\t]+", " ")
                .replaceAll("(?m)^[ \\t]+|[ \\t]+$", "")
                .replaceAll("\\n{3,}", "\n\n")
                .trim();
        return out;
    }

    static SpannableStringBuilder render(String raw) {
        SpannableStringBuilder out = new SpannableStringBuilder();
        String text = raw == null ? "" : raw;
        String[] lines = text.split("\n", -1);
        boolean inFence = false;
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            if (line.trim().startsWith("```")) {
                inFence = !inFence;
                continue;
            }
            if (out.length() > 0) out.append("\n");
            if (inFence) {
                int start = out.length();
                out.append(line);
                span(out, new TypefaceSpan("monospace"),
                        start, out.length());
                span(out, new BackgroundColorSpan(CODE_BG),
                        start, out.length());
                continue;
            }
            Matcher heading = HEADING.matcher(line);
            Matcher bullet = BULLET.matcher(line);
            Matcher numbered = NUMBERED.matcher(line);
            Matcher quote = QUOTE.matcher(line);
            if (RULE.matcher(line).matches()) {
                int start = out.length();
                out.append("──────────");
                span(out, new ForegroundColorSpan(QUOTE_INK),
                        start, out.length());
            } else if (heading.matches()) {
                int start = out.length();
                appendInline(out, heading.group(2));
                span(out, new StyleSpan(Typeface.BOLD),
                        start, out.length());
                float size = heading.group(1).length() <= 2
                        ? 1.18f : 1.08f;
                span(out, new RelativeSizeSpan(size),
                        start, out.length());
            } else if (bullet.matches()) {
                out.append("• ");
                appendInline(out, bullet.group(1));
            } else if (numbered.matches()) {
                out.append(numbered.group(1)).append(". ");
                appendInline(out, numbered.group(2));
            } else if (quote.matches()) {
                int start = out.length();
                out.append("│ ");
                appendInline(out, quote.group(1));
                span(out, new ForegroundColorSpan(QUOTE_INK),
                        start, out.length());
            } else {
                appendInline(out, line);
            }
        }
        return out;
    }

    private static void span(SpannableStringBuilder out,
            Object what, int start, int end) {
        if (end > start) {
            out.setSpan(what, start, end,
                    Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
    }

    /** Inline pass: code first (literal inside), then
     *  bold/italic/strike/link/bare-URL, recursing into
     *  emphasis bodies so **太字の中の[リンク](url)** and
     *  similar nesting still renders. */
    private static void appendInline(
            SpannableStringBuilder out, String text) {
        int pos = 0;
        while (pos < text.length()) {
            int[] hit = nextInline(text, pos);
            if (hit == null) {
                out.append(text, pos, text.length());
                return;
            }
            out.append(text, pos, hit[0]);
            String body = text.substring(hit[2], hit[3]);
            int start = out.length();
            switch (hit[4]) {
                case 0: // `code`
                    out.append(body);
                    span(out, new TypefaceSpan("monospace"),
                            start, out.length());
                    span(out, new BackgroundColorSpan(CODE_BG),
                            start, out.length());
                    break;
                case 1: // **bold** / __bold__
                    appendInline(out, body);
                    span(out, new StyleSpan(Typeface.BOLD),
                            start, out.length());
                    break;
                case 2: // *italic* / _italic_
                    appendInline(out, body);
                    span(out, new StyleSpan(Typeface.ITALIC),
                            start, out.length());
                    break;
                case 3: // ~~strike~~
                    appendInline(out, body);
                    span(out, new StrikethroughSpan(),
                            start, out.length());
                    break;
                case 4: // [label](url)
                    appendInline(out, body);
                    span(out, new URLSpan(text.substring(
                            hit[5], hit[6])), start, out.length());
                    break;
                default: // bare URL
                    out.append(body);
                    span(out, new URLSpan(body),
                            start, out.length());
                    break;
            }
            pos = hit[1];
        }
    }

    private static final Pattern[] INLINE = {
        Pattern.compile("`([^`\\n]+)`"),
        Pattern.compile("\\*\\*([^\\n]+?)\\*\\*"
                + "|__([^\\n]+?)__"),
        Pattern.compile("(?<!\\*)\\*([^\\s*][^\\n]*?)\\*(?!\\*)"
                + "|(?<![A-Za-z0-9_])_([^\\s_][^\\n]*?)_"
                + "(?![A-Za-z0-9_])"),
        Pattern.compile("~~([^\\n]+?)~~"),
        Pattern.compile("\\[([^\\]\\n]+)\\]"
                + "\\((https?://[^)\\s]+)\\)"),
        Pattern.compile("https?://[^\\s<>\"'）)]+"),
    };

    /** Earliest inline match at/after pos as
     *  {start, end, bodyStart, bodyEnd, kind, urlStart,
     *  urlEnd}, or null. Bold wins ties over italic so
     *  ** is never read as two * markers. */
    private static int[] nextInline(String text, int pos) {
        int[] best = null;
        for (int kind = 0; kind < INLINE.length; kind++) {
            Matcher m = INLINE[kind].matcher(text);
            m.region(pos, text.length());
            if (!m.find()) continue;
            if (best != null && m.start() > best[0]) continue;
            int bodyGroup = 1;
            if (kind == 1 || kind == 2) {
                bodyGroup = m.group(1) != null ? 1 : 2;
            }
            int[] hit = {
                m.start(), m.end(),
                kind == 5 ? m.start() : m.start(bodyGroup),
                kind == 5 ? m.end() : m.end(bodyGroup),
                kind,
                kind == 4 ? m.start(2) : -1,
                kind == 4 ? m.end(2) : -1,
            };
            if (best == null || hit[0] < best[0]
                    || (hit[0] == best[0]
                            && hit[1] > best[1])) {
                best = hit;
            }
        }
        return best;
    }
}
