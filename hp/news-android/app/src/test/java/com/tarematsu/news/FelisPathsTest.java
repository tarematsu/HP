package com.tarematsu.news;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Looper;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowLooper;
import org.robolectric.shadows.ShadowNotificationManager;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.ArrayDeque;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Path tests for the Felis inbox surfaces that broke on
 * device in 2026-12-25 reports: notification generation
 * (group/summary/reply action), notification reply,
 * read-aloud interrupt + media-volume stream, audio
 * attachments, and the notification-tap trampoline.
 * R8 renaming and other device-only failures are gated
 * statically (check-consistency.sh / publish dex guard /
 * check-api-level.py), not here.
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class FelisPathsTest {

    private static Context context() {
        return RuntimeEnvironment.getApplication();
    }

    private static ShadowNotificationManager notifications() {
        NotificationManager manager = context()
                .getSystemService(NotificationManager.class);
        return shadowOf(manager);
    }

    private static Object callPrivate(String name,
            Class<?>[] types, Object... args) throws Exception {
        Method m = FelisInbox.class
                .getDeclaredMethod(name, types);
        m.setAccessible(true);
        return m.invoke(null, args);
    }

    private static Object getPrivate(String name)
            throws Exception {
        Field f = FelisInbox.class.getDeclaredField(name);
        f.setAccessible(true);
        return f.get(null);
    }

    private static void setPrivate(String name, Object value)
            throws Exception {
        Field f = FelisInbox.class.getDeclaredField(name);
        f.setAccessible(true);
        f.set(null, value);
    }

    @Test
    public void notificationCarriesReplyActionAndPrivateBody()
            throws Exception {
        callPrivate("notifyMessage",
                new Class<?>[] {Context.class, String.class},
                context(), "秘密の本文だよ");
        Notification child = notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID);
        assertNotNull(child);
        assertEquals(FelisInbox.GROUP_KEY, child.getGroup());
        assertEquals(Notification.VISIBILITY_PRIVATE,
                child.visibility);
        // Lock screen must not leak the body.
        assertNotNull(child.publicVersion);
        assertEquals("新しいメッセージ",
                child.publicVersion.extras.getCharSequence(
                        Notification.EXTRA_TEXT).toString());
        assertEquals(1, child.actions.length);
        Notification.Action reply = child.actions[0];
        assertEquals(1, reply.getRemoteInputs().length);
        assertEquals(FelisReplyActivity.KEY_REPLY_TEXT,
                reply.getRemoteInputs()[0].getResultKey());
        // Reply PendingIntent: mutable (RemoteInput fill-in)
        // and aimed at the reply activity.
        assertFalse(shadowOf(reply.actionIntent).isImmutable());
        assertEquals(FelisReplyActivity.class.getName(),
                shadowOf(reply.actionIntent).getSavedIntent()
                        .getComponent().getClassName());
        // Tap target: trampoline, not MainActivity directly.
        Intent tap = shadowOf(child.contentIntent)
                .getSavedIntent();
        assertEquals(FelisNotificationActivity.class.getName(),
                tap.getComponent().getClassName());
        assertTrue((tap.getFlags()
                & Intent.FLAG_ACTIVITY_NEW_TASK) != 0);
        // Summary exists with its own reply action so the
        // collapsed shade can reply too.
        Notification summary = notifications()
                .getNotification(FelisInbox.SUMMARY_ID);
        assertNotNull(summary);
        assertTrue((summary.flags
                & Notification.FLAG_GROUP_SUMMARY) != 0);
        assertEquals(1, summary.actions.length);
        assertEquals(1,
                summary.actions[0].getRemoteInputs().length);
    }

    @Test
    public void audioOnlyMessagePostsNoNotification()
            throws Exception {
        // 2026-12-26 user request: delete the
        // 「音声が届いたよ」 notification. Audio-only
        // messages post nothing; text+audio still does.
        FelisInbox.setVoiceEnabled(context(), false);
        callPrivate("deliver",
                new Class<?>[] {Context.class, String.class,
                        String.class, long.class, int.class,
                        boolean.class},
                context(), "m1",
                "![1](sandbox://workspace/a.mp3)", 0L, 0,
                false);
        assertNull(notifications().getNotification(
                FelisInbox.NOTIFICATION_ID));
        callPrivate("deliver",
                new Class<?>[] {Context.class, String.class,
                        String.class, long.class, int.class,
                        boolean.class},
                context(), "m2",
                "聞いてね\n![1](sandbox://workspace/a.mp3)",
                0L, 0, false);
        // Sakura removed (2026-12-28): her line posts
        // no notification; the Felis one stays.
        callPrivate("deliver",
                new Class<?>[] {Context.class, String.class,
                        String.class, long.class, int.class,
                        boolean.class},
                context(), "sakura-1",
                "……また甘えてる。", 0L, 0, true);
        assertEquals("フェリス", notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID)
                .extras.getString(
                        Notification.EXTRA_TITLE));
        assertNotNull(notifications().getNotification(
                FelisInbox.NOTIFICATION_ID));
    }

    @Test
    public void replyActionsAreDistinctPerSurface()
            throws Exception {
        // PendingIntent equality ignores extras; child /
        // summary / failed must differ by data URI and
        // request code or the typed reply lands on a
        // consumed intent (2026-12-25 report).
        java.util.Set<String> uris = new java.util.HashSet<>();
        java.util.Set<Integer> codes = new java.util.HashSet<>();
        for (String surface
                : new String[] {"child", "summary", "failed"}) {
            Notification.Action action = (Notification.Action)
                    callPrivate("replyAction",
                            new Class<?>[] {Context.class,
                                    String.class},
                            context(), surface);
            PendingIntent pending = action.actionIntent;
            uris.add(shadowOf(pending).getSavedIntent()
                    .getDataString());
            codes.add(shadowOf(pending).getRequestCode());
            assertFalse(shadowOf(pending).isImmutable());
        }
        assertEquals(3, uris.size());
        assertEquals(3, codes.size());
    }

    @Test
    public void sendFailedNotificationKeepsReplyAction() {
        FelisInbox.notifySendFailed(context(), "やっほー",
                "HTTP 500");
        Notification failed = notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID);
        assertNotNull(failed);
        String text = failed.extras.getCharSequence(
                Notification.EXTRA_TEXT).toString();
        assertTrue(text.contains("送信できなかった"));
        assertTrue(text.contains("HTTP 500"));
        assertEquals(1, failed.actions.length);
        assertEquals(1,
                failed.actions[0].getRemoteInputs().length);
    }

    @Test
    public void emptyNotificationReplyQueuesNothing() {
        context().getSharedPreferences("felis-inbox",
                Context.MODE_PRIVATE).edit().clear().commit();
        Intent intent = new Intent(context(),
                FelisReplyActivity.class);
        intent.setAction(FelisReplyActivity.ACTION_REPLY);
        org.robolectric.android.controller
                .ActivityController<FelisReplyActivity>
                controller = Robolectric.buildActivity(
                        FelisReplyActivity.class, intent);
        controller.create();
        assertTrue(controller.get().isFinishing());
        assertTrue(FelisInbox.pendingOutboxTexts(context())
                .isEmpty());
        assertTrue(FelisInbox.lastReplyStatus(context())
                .contains("本文が空"));
    }

    @Test
    public void interruptVoiceAbandonsQueueAndCurrent()
            throws Exception {
        // Latest wins (2026-12-25): a new message abandons
        // the playing clip and drops queued ones.
        @SuppressWarnings("unchecked")
        ArrayDeque<Runnable> queue = (ArrayDeque<Runnable>)
                getPrivate("voiceQueue");
        AtomicBoolean staleRan = new AtomicBoolean();
        AtomicBoolean doneRan = new AtomicBoolean();
        AtomicBoolean overlapRan = new AtomicBoolean();
        synchronized (queue) {
            queue.clear();
            queue.add(() -> staleRan.set(true));
        }
        // Two clips can be active at once (Sakura over
        // Felis's tail, 2026-12-26): an interrupt stops
        // every cleanup in activeDone, not just latest.
        @SuppressWarnings("unchecked")
        java.util.Set<Runnable> active =
                (java.util.Set<Runnable>)
                        getPrivate("activeDone");
        Runnable done = () -> doneRan.set(true);
        active.add(done);
        active.add(() -> overlapRan.set(true));
        setPrivate("currentDone", done);
        int before = (Integer) getPrivate("voiceGeneration");
        int gen = (Integer) callPrivate("interruptVoice",
                new Class<?>[0]);
        assertEquals(before + 1, gen);
        ShadowLooper.idleMainLooper();
        synchronized (queue) {
            assertTrue(queue.isEmpty());
        }
        assertTrue("current clip cleanup must run",
                doneRan.get());
        assertTrue("overlapping clip cleanup must run",
                overlapRan.get());
        assertFalse("queued stale clip must not run",
                staleRan.get());
        assertNull(getPrivate("currentDone"));
    }

    @Test
    public void staleVoiceGenerationDoesNotEnqueue()
            throws Exception {
        // A download that finishes after a newer message
        // arrived must not play over it.
        int gen = (Integer) callPrivate("interruptVoice",
                new Class<?>[0]);
        ShadowLooper.idleMainLooper();
        setPrivate("currentPlayer", null);
        callPrivate("enqueueVoice",
                new Class<?>[] {Context.class, long.class,
                        byte[].class, int.class,
                        boolean.class},
                context(), 1L, new byte[64], gen - 1, false);
        assertNull("stale clip must not start a player",
                getPrivate("currentPlayer"));
    }

    @Test
    public void streamChunksDrainInIdxOrderOnly()
            throws Exception {
        // Streaming voice (2026-12-25): chunks arriving
        // out of order wait; only the contiguous run from
        // the next expected idx may play, so no sentence
        // is skipped or doubled when the final merges.
        java.util.Set<Integer> pending =
                new java.util.TreeSet<>(
                        java.util.Arrays.asList(2, 0, 3));
        assertEquals(java.util.Arrays.asList(0),
                FelisInbox.streamDrainOrder(0, pending));
        pending.remove(0);
        assertEquals(java.util.Collections.emptyList(),
                FelisInbox.streamDrainOrder(1, pending));
        pending.add(1);
        assertEquals(java.util.Arrays.asList(1, 2, 3),
                FelisInbox.streamDrainOrder(1, pending));
    }

    @Test
    public void sakuraWaitsForFelisStreamToFinish() {
        // Sakura voice in kurashi (2026-12-26): her clip
        // must not land between Felis sentences whose
        // chunks have not arrived yet, but her start
        // overlaps Felis's final tail by ~0.4s (same day
        // user request). remainingMs = Felis clip left.
        // Felis playing, tail not reached: wait.
        assertFalse(FelisInbox.sakuraMayPlay(
                true, true, 0, -1, 0, 2_000));
        assertFalse(FelisInbox.sakuraMayPlay(
                true, true, 4, 4, 0,
                FelisInbox.SAKURA_OVERLAP_MS + 1));
        // Queued Felis sentences: never overlap mid-stream.
        assertFalse(FelisInbox.sakuraMayPlay(
                true, false, 4, 4, 0, 100));
        assertFalse(FelisInbox.sakuraMayPlay(
                false, false, 0, -1, 0, -1));
        // Final clip in its last 0.4s: start over her tail.
        assertTrue(FelisInbox.sakuraMayPlay(
                true, true, 4, 4, 0,
                FelisInbox.SAKURA_OVERLAP_MS));
        assertTrue(FelisInbox.sakuraMayPlay(
                true, true, 0, -1, 0, 0));
        // Chunks still outstanding: no overlap either.
        assertFalse(FelisInbox.sakuraMayPlay(
                true, true, 2, 4, 0, 100));
        // No Felis stream: play at once (direct reply).
        assertTrue(FelisInbox.sakuraMayPlay(
                false, true, 0, -1, 0, -1));
        // Stream complete and idle: play.
        assertTrue(FelisInbox.sakuraMayPlay(
                false, true, 4, 4, 0, -1));
        // Chunks still outstanding: wait.
        assertFalse(FelisInbox.sakuraMayPlay(
                false, true, 2, 4, 0, -1));
        // Final never landed: 20s idle unblocks her.
        assertFalse(FelisInbox.sakuraMayPlay(
                false, true, 2, -1, 19_999, -1));
        assertTrue(FelisInbox.sakuraMayPlay(
                false, true, 2, -1, 20_000, -1));
    }

    @Test
    public void finalMergesIntoStreamedVoice()
            throws Exception {
        // The final text merges when its chunks are the
        // stream already playing; a different id (chunks
        // missed) uses the whole-clip path instead.
        setPrivate("streamId", "m-stream");
        setPrivate("streamNextIdx", 2);
        Boolean merged = (Boolean) callPrivate(
                "mergeStreamedVoice",
                new Class<?>[] {String.class, int.class},
                "m-stream", 3);
        assertTrue(merged);
        assertEquals(3, getPrivate("streamTotal"));
        Boolean missed = (Boolean) callPrivate(
                "mergeStreamedVoice",
                new Class<?>[] {String.class, int.class},
                "m-other", 3);
        assertFalse(missed);
        setPrivate("streamId", "");
        setPrivate("streamNextIdx", 0);
        setPrivate("streamTotal", -1);
    }

    @Test
    public void audioAttachmentsKeepAppearanceOrder() {
        // Mixed shapes in one message stay in order; a
        // tag-shaped wav must not jump ahead of an earlier
        // markdown mp3 (2026-12-25 audio report).
        ChatAttachments.Parsed parsed = ChatAttachments.parse(
                "聞いてね\n"
                        + "![1](sandbox://workspace/your_files/"
                        + "voice/1.mp3)\n"
                        + "[audio:audio/wav workspace/your_files/"
                        + "voice/2.wav]\n"
                        + "sandbox://workspace/your_files/"
                        + "voice/3.ogg");
        assertEquals(3, parsed.attachments.size());
        assertEquals("your_files/voice/1.mp3",
                parsed.attachments.get(0).ref);
        assertEquals("your_files/voice/2.wav",
                parsed.attachments.get(1).ref);
        assertEquals("your_files/voice/3.ogg",
                parsed.attachments.get(2).ref);
        for (ChatAttachments.Attachment a
                : parsed.attachments) {
            assertEquals("audio", a.kind);
        }
        assertEquals("聞いてね", parsed.text);
        // Extension/mime classification incl. query strings.
        assertEquals("audio", ChatAttachments.kindOf(
                "", "", "https://example.com/a.m4a?x=1"));
        assertEquals("audio", ChatAttachments.kindOf(
                "", "audio/flac", "workspace/noext"));
        assertEquals("audio", ChatAttachments.kindOf(
                "audio", "", "workspace/noext"));
        // Audio-only: no notification/TTS placeholder
        // (2026-12-26 user request).
        assertEquals("",
                ChatAttachments.displayText(
                        "[audio:audio/mpeg workspace/a.mp3]"));
        assertTrue(ChatAttachments.isAudioOnly(
                "[audio:audio/mpeg workspace/a.mp3]"));
        assertTrue(ChatAttachments.isAudioOnly(
                "![1](sandbox://workspace/a.mp3)\n"
                        + "![2](sandbox://workspace/b.wav)"));
        assertFalse(ChatAttachments.isAudioOnly(
                "聞いてね\n![1](sandbox://workspace/a.mp3)"));
        assertFalse(ChatAttachments.isAudioOnly(
                "[image:image/png workspace/a.png]"));
        assertEquals("画像が届いたよ",
                ChatAttachments.displayText(
                        "![1](sandbox://workspace/a.mp3)\n"
                                + "[image:image/png workspace/a.png]"));
    }

    @Test
    public void notificationTapTrampolineRecordsAndForwards() {
        context().getSharedPreferences(
                FelisNotificationActivity.PREFS,
                Context.MODE_PRIVATE).edit().clear().commit();
        org.robolectric.android.controller
                .ActivityController<FelisNotificationActivity>
                controller = Robolectric.buildActivity(
                        FelisNotificationActivity.class);
        controller.create();
        assertTrue(controller.get().isFinishing());
        Intent forwarded = shadowOf(controller.get())
                .getNextStartedActivity();
        assertNotNull(forwarded);
        assertEquals(MainActivity.class.getName(),
                forwarded.getComponent().getClassName());
        assertTrue((forwarded.getFlags()
                & Intent.FLAG_ACTIVITY_NEW_TASK) != 0);
        assertTrue((forwarded.getFlags()
                & Intent.FLAG_ACTIVITY_CLEAR_TOP) != 0);
        // No steering extras cross into exported Main.
        assertNull(forwarded.getExtras());
        // Fresh record consumed exactly once.
        long now = System.currentTimeMillis();
        assertTrue(FelisNotificationActivity
                .consumePending(context(), now));
        assertFalse(FelisNotificationActivity
                .consumePending(context(), now));
    }

    @Test
    public void staleOrFutureTapRecordIsIgnored() {
        long at = 1_000_000L;
        context().getSharedPreferences(
                FelisNotificationActivity.PREFS,
                Context.MODE_PRIVATE).edit()
                .putLong(FelisNotificationActivity.KEY_AT, at)
                .commit();
        assertFalse(FelisNotificationActivity.consumePending(
                context(),
                at + FelisNotificationActivity.MAX_AGE_MS + 1));
        context().getSharedPreferences(
                FelisNotificationActivity.PREFS,
                Context.MODE_PRIVATE).edit()
                .putLong(FelisNotificationActivity.KEY_AT, at)
                .commit();
        assertFalse(FelisNotificationActivity
                .consumePending(context(), at - 1));
    }

    @Test
    public void trampolinesAreNotExported() throws Exception {
        android.content.pm.PackageManager pm =
                context().getPackageManager();
        for (Class<?> cls : new Class<?>[] {
                FelisNotificationActivity.class,
                FelisReplyActivity.class}) {
            assertFalse(cls.getSimpleName(),
                    pm.getActivityInfo(
                            new android.content.ComponentName(
                                    context(), cls), 0)
                            .exported);
        }
    }

    @Test
    public void voiceStreamIsMediaForClipAndTts() {
        // Volume link (2026-12-25): both paths share
        // USAGE_MEDIA attributes; no reroute, no override.
        assertEquals(android.media.AudioAttributes.USAGE_MEDIA,
                FelisInbox.voiceAttributes().getUsage());
        assertEquals(
                android.media.AudioAttributes
                        .CONTENT_TYPE_SPEECH,
                FelisInbox.voiceAttributes().getContentType());
        // Looper reference keeps the import honest if the
        // shadow API changes.
        assertNotNull(Looper.getMainLooper());
    }

    @Test
    public void markdownBoldItalicCodeLinkListRender() {
        // 2026-12-25 report: **bold** showed literally.
        android.text.SpannableStringBuilder out =
                ChatMarkdown.render(
                        "**太字**と*斜体*と`code`と"
                                + "[リンク](https://example.com)"
                                + "\n- 箇条書き\n1. 番号"
                                + "\n## 見出し");
        String text = out.toString();
        assertFalse(text, text.contains("**"));
        assertFalse(text, text.contains("`"));
        assertTrue(text, text.contains("太字と斜体とcodeとリンク"));
        assertTrue(text, text.contains("• 箇条書き"));
        assertTrue(text, text.contains("1. 番号"));
        assertTrue(text, text.contains("見出し"));
        android.text.style.StyleSpan[] styles = out.getSpans(
                0, text.length(),
                android.text.style.StyleSpan.class);
        boolean bold = false;
        boolean italic = false;
        for (android.text.style.StyleSpan span : styles) {
            if (span.getStyle()
                    == android.graphics.Typeface.BOLD
                    && "太字".equals(text.substring(
                            out.getSpanStart(span),
                            out.getSpanEnd(span)))) {
                bold = true;
            }
            if (span.getStyle()
                    == android.graphics.Typeface.ITALIC) {
                italic = true;
            }
        }
        assertTrue(bold);
        assertTrue(italic);
        android.text.style.URLSpan[] urls = out.getSpans(
                0, text.length(),
                android.text.style.URLSpan.class);
        assertEquals(1, urls.length);
        assertEquals("https://example.com", urls[0].getURL());
        assertEquals("リンク", text.substring(
                out.getSpanStart(urls[0]),
                out.getSpanEnd(urls[0])));
    }

    @Test
    public void optionsMarkerParsesAndTokenStrips() {
        ChatAttachments.Parsed parsed = ChatAttachments.parse(
                "どっちがいい？\n\n[[felis-options:"
                        + "[\"Aする\",\"Bする\"]]]");
        assertEquals("どっちがいい？", parsed.text);
        assertEquals(2, parsed.options.size());
        assertEquals("Aする", parsed.options.get(0));
        assertEquals("Bする", parsed.options.get(1));
        // Raw widget token (old history) never shows.
        ChatAttachments.Parsed raw = ChatAttachments.parse(
                "どっち？ **[[hatch_widget:widget-abc]]**");
        assertFalse(raw.text, raw.text.contains("hatch_widget"));
        assertTrue(raw.options.isEmpty());
        // Notification/TTS text carries neither.
        assertEquals("どっちがいい？",
                ChatAttachments.displayText(
                        "どっちがいい？[[felis-options:"
                                + "[\"Aする\"]]]"));
    }

    @Test
    public void usedChoiceGroupIsChosenOnce() {
        // 2026-12-26 request: used choices unpressable.
        java.util.List<String> options =
                java.util.Arrays.asList("Aする", "Bする");
        assertNull(MuseChatViewer.chosenOption(
                "m1", options, null, null));
        // Tapped here (persisted key) picks that label.
        assertEquals("Bする", MuseChatViewer.chosenOption(
                "m1", options,
                new java.util.HashSet<>(
                        java.util.Collections.singleton(
                                "m1\nBする")),
                null));
        // Answered in the main chat: later user text
        // carrying a label counts as used too.
        assertEquals("Aする", MuseChatViewer.chosenOption(
                "m1", options, null,
                new java.util.HashSet<>(
                        java.util.Collections.singleton(
                                "Aする"))));
        // Another message's tap does not use this group.
        assertNull(MuseChatViewer.chosenOption(
                "m1", options,
                new java.util.HashSet<>(
                        java.util.Collections.singleton(
                                "m2\nAする")),
                null));
    }

    @Test
    public void bubbleFaceEmotion() {
        // 2026-12-27: no hybrid stage; the 72dp face
        // beside each bubble follows its content.
        assertTrue(MuseChatViewer.faceBesideBubble(false));
        assertFalse(MuseChatViewer.faceBesideBubble(true));
        assertEquals(72, MuseChatViewer.FACE_BESIDE_DP);
        // Bubble flush against the face, centered
        // vertically on it (2026-12-27).
        assertEquals(0,
                MuseChatViewer.FACE_BUBBLE_GAP_DP);
        assertEquals(android.view.Gravity.CENTER_VERTICAL
                        | android.view.Gravity.START,
                MuseChatViewer.faceBubbleGravity());
        assertEquals(MuseChatViewer.expressionRes(
                        false, "love"),
                MuseChatViewer.faceResForMessage(
                        false, "", "ゆうき、大好きだよ"));
        assertEquals(MuseChatViewer.expressionRes(
                        true, "shy"),
                MuseChatViewer.faceResForMessage(
                        true, "shy", "了解したよ"));
        assertEquals("love", MuseChatViewer
                .normalizeEmotion(" Love "));
        assertEquals("neutral", MuseChatViewer
                .normalizeEmotion("bogus"));
        assertEquals("neutral", MuseChatViewer
                .normalizeEmotion(null));
        assertEquals("love", MuseChatViewer
                .emotionForText("ゆうき、大好きだよ"));
        assertEquals("shy", MuseChatViewer
                .emotionForText("照れちゃうな"));
        assertEquals("neutral", MuseChatViewer
                .emotionForText("了解したよ"));
        assertTrue(MuseChatViewer.expressionRes(true,
                "shy") != MuseChatViewer.expressionRes(
                        true, "neutral"));
        assertTrue(MuseChatViewer.expressionRes(false,
                "love") != MuseChatViewer.expressionRes(
                        false, "neutral"));
    }

    @Test
    public void deferRenderWhileTyping() {
        // 2026-12-27 crash while typing: full rebuild
        // defers only while actually typing.
        assertTrue(MuseChatViewer.shouldDeferRender(
                true, true, false, true));
        assertTrue(MuseChatViewer.shouldDeferRender(
                true, false, false, true));
        assertFalse(MuseChatViewer.shouldDeferRender(
                true, false, true, true));
        assertFalse(MuseChatViewer.shouldDeferRender(
                false, true, false, true));
        assertFalse(MuseChatViewer.shouldDeferRender(
                true, true, false, false));
        assertEquals(24, MuseChatViewer.RENDER_WINDOW);
        // 360dp screen: bubble keeps a usable width
        // beside the 72dp face.
        assertTrue(MuseChatViewer.bubbleMaxWidthDp(
                360, false) >= 220);
    }

    @Test
    public void needsMuseAppCues() {
        // 2026-12-26 request: secure-card / browser
        // scenes get a Muse app handoff button.
        assertTrue(MuseChatViewer.needsMuseApp(
                "セキュアカードで入力してね"));
        assertTrue(MuseChatViewer.needsMuseApp(
                "ブラウザでログインして確認するね"));
        assertTrue(MuseChatViewer.needsMuseApp(
                "承認カードが出たら許可してね"));
        assertTrue(MuseChatViewer.needsMuseApp(
                "それはMuseアプリでできるよ"));
        assertFalse(MuseChatViewer.needsMuseApp(
                "おはよう、ゆうき。大好きだよ"));
        assertFalse(MuseChatViewer.needsMuseApp(""));
        assertFalse(MuseChatViewer.needsMuseApp(null));
        assertEquals("com.facebook.aura",
                MuseChatViewer.MUSE_APP_PACKAGE);
    }

    @Test
    public void notificationTextStripsBracketsAndEmphasis() {
        // 2026-12-26 request: notifications drop bracketed
        // instruction segments and emphasis symbols; the
        // tab body keeps the original text.
        assertEquals("おはよう、ゆうき。今日も大好きだよ",
                ChatMarkdown.notificationText(
                        "［指示: 愛を囁く］**おはよう**、"
                                + "ゆうき。[メモ]今日も"
                                + "*大好き*だよ"));
        assertEquals("リンクを見てね",
                ChatMarkdown.notificationText(
                        "【内部】[リンク]"
                                + "(https://example.com)を見てね"));
        assertEquals("見出し\n箇条書き",
                ChatMarkdown.notificationText(
                        "## 見出し\n- __箇条書き__"));
        assertEquals("",
                ChatMarkdown.notificationText(
                        "［指示だけ］** **"));
        assertEquals("そのままの文",
                ChatMarkdown.notificationText("そのままの文"));
    }

    @Test
    public void longPressCopyYieldsRawMarkdown() {
        android.widget.TextView body =
                new android.widget.TextView(context());
        String raw = "**太字**だよ";
        body.setText(ChatMarkdown.render(raw),
                android.widget.TextView.BufferType.SPANNABLE);
        MuseChatViewer.makeSelectable(body, raw);
        android.text.Selection.setSelection(
                (android.text.Spannable) body.getText(),
                0, body.getText().length());
        assertNotNull(
                body.getCustomSelectionActionModeCallback());
        assertEquals(raw,
                MuseChatViewer.copySelection(body, raw));
        android.content.ClipboardManager clipboard =
                (android.content.ClipboardManager) context()
                        .getSystemService(
                                Context.CLIPBOARD_SERVICE);
        assertEquals(raw, clipboard.getPrimaryClip()
                .getItemAt(0).getText().toString());
    }
}
