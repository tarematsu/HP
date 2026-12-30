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
    public void localLlmVoiceGateRequiresRecentLocalHomeChat() {
        long now = 1_000_000;
        long sent = now - 30_000;
        assertTrue(FelisInbox.llmVoiceAllowed(
                sent, sent - 5_000, now, true, true, true));
        assertFalse(FelisInbox.llmVoiceAllowed(
                sent, sent - 5_001, now, true, true, true));
        assertFalse(FelisInbox.llmVoiceAllowed(
                sent, sent, now, false, true, true));
        assertFalse(FelisInbox.llmVoiceAllowed(
                sent, sent, now, true, false, true));
        assertFalse(FelisInbox.llmVoiceAllowed(
                sent, sent, now, true, true, false));
        assertFalse(FelisInbox.llmVoiceAllowed(
                now - 600_001, now - 600_001, now,
                true, true, true));
    }

    @Test
    public void notificationReplyActionAndPrivateBody()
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
        // Reply action restored 2026-12-28: one action
        // carrying a RemoteInput for the main chat.
        assertNotNull(child.actions);
        assertEquals(1, child.actions.length);
        assertEquals("返信",
                child.actions[0].title.toString());
        assertNotNull(child.actions[0].getRemoteInputs());
        assertEquals(FelisReplyActivity.KEY_REPLY_TEXT,
                child.actions[0].getRemoteInputs()[0]
                        .getResultKey());
        // Tap target: trampoline, not MainActivity directly.
        Intent tap = shadowOf(child.contentIntent)
                .getSavedIntent();
        assertEquals(FelisNotificationActivity.class.getName(),
                tap.getComponent().getClassName());
        assertTrue((tap.getFlags()
                & Intent.FLAG_ACTIVITY_NEW_TASK) != 0);
        // Summary exists for the collapsed shade.
        Notification summary = notifications()
                .getNotification(FelisInbox.SUMMARY_ID);
        assertNotNull(summary);
        assertTrue((summary.flags
                & Notification.FLAG_GROUP_SUMMARY) != 0);
        assertNotNull(summary.actions);
        assertEquals(1, summary.actions.length);
        // Outbox persists before posting.
        FelisInbox.enqueueReply(context(), "通知から返信");
        assertTrue(FelisInbox.pendingOutboxTexts(context())
                .contains("通知から返信"));
        // Reply routing (2026-12-29): Workers AI
        // notifications reply to Workers AI, main-chat
        // notifications to the main chat.
        assertEquals("workers",
                FelisInbox.routeForSpeaker("workers"));
        assertEquals("workers",
                FelisInbox.routeForSpeaker("alt-workers"));
        assertEquals("main",
                FelisInbox.routeForSpeaker(""));
        assertEquals("main",
                FelisInbox.routeForSpeaker(null));
        FelisInbox.enqueueReply(context(), "不定期への返信",
                "workers");
        assertTrue(FelisInbox.pendingOutboxRoutes(context())
                .contains("workers"));
    }

    @Test
    public void stampNotificationShowsStampAndPrecedingText()
            throws Exception {
        // 2026-12-28 request: the stamp shows in the
        // notification together with the chat text right
        // before it; lock screen stays generic.
        assertEquals("ok", FelisInbox.stampName(
                "届いてるよ\n![OK](sandbox://workspace/"
                        + "felis-stamps/ok.webp)"));
        assertNull(FelisInbox.stampName("スタンプなし"));
        assertNull(FelisInbox.stampName(
                "![x](sandbox://workspace/felis-stamps/"
                        + "unknown.webp)"));
        callPrivate("notifyMessage",
                new Class<?>[] {Context.class, String.class},
                context(),
                "届いてるよ、ゆうき。\n![OK](sandbox://"
                        + "workspace/felis-stamps/ok.webp)");
        Notification child = notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID);
        assertNotNull(child);
        assertEquals("届いてるよ、ゆうき。",
                child.extras.getCharSequence(
                        Notification.EXTRA_TEXT).toString());
        assertNotNull(child.extras.get(
                Notification.EXTRA_LARGE_ICON));
        assertNotNull(child.extras.get(
                Notification.EXTRA_PICTURE_ICON));
        assertEquals("新しいメッセージ",
                child.publicVersion.extras.getCharSequence(
                        Notification.EXTRA_TEXT).toString());
        Notification summary = notifications()
                .getNotification(FelisInbox.SUMMARY_ID);
        assertEquals("届いてるよ、ゆうき。",
                summary.extras.getCharSequence(
                        Notification.EXTRA_TEXT).toString());
        assertNotNull(summary.extras.get(
                Notification.EXTRA_LARGE_ICON));
    }

    @Test
    public void imageAfterTextPairsPrecedingChatText()
            throws Exception {
        // 2026-12-29 request: chat text then an image
        // (separate messages) shows image + the preceding
        // chat text together, no generic image wording.
        callPrivate("notifyMessage",
                new Class<?>[] {Context.class, String.class},
                context(), "直前のチャット文だよ、ゆうき。");
        callPrivate("notifyMessage",
                new Class<?>[] {Context.class, String.class},
                context(),
                "![OK](sandbox://workspace/"
                        + "felis-stamps/ok.webp)");
        Notification child = notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID);
        assertEquals("直前のチャット文だよ、ゆうき。",
                child.extras.getCharSequence(
                        Notification.EXTRA_TEXT).toString());
        // Expanded: title is フェリス, body text once
        // as summary -- never the same sentence twice.
        assertEquals("フェリス",
                child.extras.getCharSequence(
                        Notification.EXTRA_TITLE_BIG)
                        .toString());
        assertEquals("直前のチャット文だよ、ゆうき。",
                child.extras.getCharSequence(
                        Notification.EXTRA_SUMMARY_TEXT)
                        .toString());
        assertNotNull(child.extras.get(
                Notification.EXTRA_PICTURE_ICON));
        Notification summary = notifications()
                .getNotification(FelisInbox.SUMMARY_ID);
        assertEquals("直前のチャット文だよ、ゆうき。",
                summary.extras.getCharSequence(
                        Notification.EXTRA_TEXT).toString());
        assertNotNull(summary.extras.get(
                Notification.EXTRA_PICTURE_ICON));
        // General image refs are extracted for fetching;
        // stamps stay bundled and are not fetched.
        assertEquals("your_files/pic.png",
                FelisInbox.imageRef("見て\n![x](sandbox://"
                        + "workspace/your_files/pic.png)"));
        assertNull(FelisInbox.imageRef(
                "![OK](sandbox://workspace/"
                        + "felis-stamps/ok.webp)"));
        assertTrue(FelisInbox.isImageOnlyText(
                "画像が届いたよ"));
    }

    @Test
    public void notifPairingStateMachineAudit()
            throws Exception {
        // 2026-12-29 audit: all orderings end as latest
        // text + latest stamp, pending consumed once.
        Class<?>[] sig = {Context.class, String.class};
        // Stamp first, text after: pending attaches.
        callPrivate("notifyMessage", sig, context(),
                "![OK](sandbox://workspace/"
                        + "felis-stamps/ok.webp)");
        callPrivate("notifyMessage", sig, context(),
                "スタンプの本文だよ、ゆうき。");
        Notification child = notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID);
        assertEquals("スタンプの本文だよ、ゆうき。",
                child.extras.getCharSequence(
                        Notification.EXTRA_TEXT).toString());
        assertNotNull(child.extras.get(
                Notification.EXTRA_LARGE_ICON));
        // Update posts do not re-alert.
        assertTrue((child.flags
                & Notification.FLAG_ONLY_ALERT_ONCE) != 0);
        // Short new reply must not inherit the stamp via
        // a bare contains match.
        callPrivate("notifyMessage", sig, context(),
                "大好きだよ、ゆうき。いつもありがとう。\n"
                        + "![love](sandbox://workspace/"
                        + "felis-stamps/love.webp)");
        callPrivate("notifyMessage", sig, context(), "うん");
        child = notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID);
        assertNull(child.extras.get(
                Notification.EXTRA_LARGE_ICON));
        // Pending stamp is consumed by the next message
        // even when that message carries its own stamp;
        // it must not leak to the reply after.
        callPrivate("notifyMessage", sig, context(),
                "![shy](sandbox://workspace/"
                        + "felis-stamps/shy.webp)");
        callPrivate("notifyMessage", sig, context(),
                "応援してるよ、がんばってね。\n"
                        + "![cheer](sandbox://workspace/"
                        + "felis-stamps/cheer.webp)");
        callPrivate("notifyMessage", sig, context(),
                "まったく別の話題の返信だよ。");
        child = notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID);
        assertNull(child.extras.get(
                Notification.EXTRA_LARGE_ICON));
        // Summary lock screen stays generic too.
        Notification summary = notifications()
                .getNotification(FelisInbox.SUMMARY_ID);
        assertNotNull(summary.publicVersion);
        assertEquals("新しいメッセージ",
                summary.publicVersion.extras.getCharSequence(
                        Notification.EXTRA_TEXT).toString());
        // Freshness rejects unset/future timestamps;
        // sticky match needs a real overlap.
        assertFalse(FelisInbox.freshWithin(0, 1000, 60000));
        assertFalse(FelisInbox.freshWithin(2000, 1000,
                60000));
        assertTrue(FelisInbox.freshWithin(1000, 2000,
                60000));
        assertFalse(FelisInbox.stickyMatch("うん",
                "うんうんうんうんうんうん"));
        assertTrue(FelisInbox.stickyMatch(
                "生成途中の区切り文だよ",
                "生成途中の区切り文だよ、続きもあるよ"));
        // Delivered ids gate renotify voice skipping.
        assertFalse(FelisInbox.seenDelivered(
                context(), "audit-m1"));
        callPrivate("markDelivered", sig, context(),
                "audit-m1");
        assertTrue(FelisInbox.seenDelivered(
                context(), "audit-m1"));
        assertFalse(FelisInbox.seenDelivered(
                context(), "audit-m2"));
    }

    @Test
    public void stampSurvivesFinalTextSegment()
            throws Exception {
        // 2026-12-29 regression: text -> stamp-only ->
        // final text renotify erased the stamp because
        // the image segment never recorded sticky state
        // and the pending window had expired.
        Class<?>[] sig = {Context.class, String.class};
        callPrivate("notifyMessage", sig, context(),
                "本文が先に届いた返信だよ、ゆうき。");
        callPrivate("notifyMessage", sig, context(),
                "![ok](sandbox://workspace/"
                        + "felis-stamps/ok.webp)");
        Notification child = notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID);
        assertNotNull(child.extras.get(
                Notification.EXTRA_LARGE_ICON));
        // Expire/consume pending, then final text lands.
        context().getSharedPreferences("felis-inbox",
                Context.MODE_PRIVATE).edit()
                .remove("pending_notif_stamp")
                .remove("pending_notif_image").commit();
        callPrivate("notifyMessage", sig, context(),
                "本文が先に届いた返信だよ、ゆうき。");
        child = notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID);
        assertNotNull(child.extras.get(
                Notification.EXTRA_LARGE_ICON));
        Notification summary = notifications()
                .getNotification(FelisInbox.SUMMARY_ID);
        assertNotNull(summary.extras.get(
                Notification.EXTRA_LARGE_ICON));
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
                        String.class, int.class},
                context(), "m1",
                "![1](sandbox://workspace/a.mp3)", 0);
        assertNull(notifications().getNotification(
                FelisInbox.NOTIFICATION_ID));
        callPrivate("deliver",
                new Class<?>[] {Context.class, String.class,
                        String.class, int.class},
                context(), "m2",
                "聞いてね\n![1](sandbox://workspace/a.mp3)",
                0);
        assertEquals("フェリス", notifications()
                .getNotification(FelisInbox.NOTIFICATION_ID)
                .extras.getString(
                        Notification.EXTRA_TITLE));
        assertNotNull(notifications().getNotification(
                FelisInbox.NOTIFICATION_ID));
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
                        java.io.File.class, int.class,
                        boolean.class},
                context(), 1L, new java.io.File(
                        context().getCacheDir(), "stale.wav"),
                gen - 1, false);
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
                FelisNotificationActivity.class,}) {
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
    public void voiceVolumeOffsetMathAndPersistence() {
        assertEquals(-10, FelisInbox.clampVoiceVolumeOffset(-99));
        assertEquals(10, FelisInbox.clampVoiceVolumeOffset(99));
        assertEquals(0.0, FelisInbox.voiceOffsetDb(0), 0.0001);
        assertEquals(2.0, FelisInbox.voiceOffsetDb(1), 0.0001);
        assertEquals(-2.0, FelisInbox.voiceOffsetDb(-1), 0.0001);
        assertEquals(1f, FelisInbox.voiceOffsetGain(0), 0.0001f);
        assertTrue(FelisInbox.voiceOffsetGain(-1) < 1f);
        assertTrue(FelisInbox.voiceOffsetGain(-2)
                < FelisInbox.voiceOffsetGain(-1));
        FelisInbox.setVoiceVolumeOffset(context(), 50);
        assertEquals(10, FelisInbox.voiceVolumeOffset(context()));
        FelisInbox.setVoiceVolumeOffset(context(), -50);
        assertEquals(-10, FelisInbox.voiceVolumeOffset(context()));
        FelisInbox.setVoiceVolumeOffset(context(), 0);
    }

    @Test
    public void pollWaitSecondsHalvesWifiWakeups() {
        // load-reduction-v1: Wi-Fi 50s hold, cellular 25s.
        assertEquals(50, FelisInbox.pollWaitSeconds(false));
        assertEquals(25, FelisInbox.pollWaitSeconds(true));
    }

    @Test
    public void voiceFreshDiscardsLateArrivals() {
        // tts-stale-drop-v1: realtime only; a message
        // landing after a reception failure is discarded
        // for voice. Legacy missing ts and small clock
        // skew still play.
        long now = 1_000_000L;
        assertTrue(FelisInbox.voiceFresh(now - 5_000, now));
        assertTrue(FelisInbox.voiceFresh(
                now - FelisInbox.VOICE_FRESH_MS, now));
        assertFalse(FelisInbox.voiceFresh(
                now - FelisInbox.VOICE_FRESH_MS - 1, now));
        assertFalse(FelisInbox.voiceFresh(
                now - 15 * 60_000L, now));
        // notif-fresh-drop-v1: missing ts cannot
        // prove freshness and is abandoned.
        assertFalse(FelisInbox.voiceFresh(0, now));
        assertTrue(FelisInbox.voiceFresh(now + 10_000, now));
        assertFalse(FelisInbox.voiceFresh(
                now + 60_000, now));
    }

    @Test
    public void notificationFreshDiscardsLateArrivals() {
        // notif-fresh-drop-v1: realtime only; a clogged
        // batch landing minutes late is abandoned, not
        // notified. Missing ts is abandoned too.
        long now = 10_000_000L;
        assertTrue(FelisInbox.notificationFresh(
                now - 5_000, now));
        assertTrue(FelisInbox.notificationFresh(
                now - FelisInbox.NOTIF_FRESH_MS, now));
        assertFalse(FelisInbox.notificationFresh(
                now - FelisInbox.NOTIF_FRESH_MS - 1, now));
        assertFalse(FelisInbox.notificationFresh(
                now - 15 * 60_000L, now));
        assertFalse(FelisInbox.notificationFresh(0, now));
        assertTrue(FelisInbox.notificationFresh(
                now + 10_000, now));
    }

    @Test
    public void staleChunkSkipUnwedgesStream()
            throws Exception {
        // A discarded chunk idx must not wedge later
        // chunks of the same stream behind the gap.
        setPrivate("streamId", "m-stale");
        setPrivate("streamNextIdx", 1);
        @SuppressWarnings("unchecked")
        java.util.TreeMap<Integer, Runnable> pending =
                (java.util.TreeMap<Integer, Runnable>)
                        getPrivate("streamPending");
        pending.put(2, () -> {});
        callPrivate("skipStreamChunk",
                new Class<?>[] {String.class, int.class},
                "m-stale", 1);
        assertEquals(3, getPrivate("streamNextIdx"));
        assertTrue(pending.isEmpty());
        // Another stream's stale chunk changes nothing.
        callPrivate("skipStreamChunk",
                new Class<?>[] {String.class, int.class},
                "m-other", 3);
        assertEquals(3, getPrivate("streamNextIdx"));
    }

    @Test
    public void notificationTextStripsBracketsAndEmphasis() {
        // 2026-12-26 request: notifications drop bracketed
        // instruction segments and emphasis symbols; the
        // tab body keeps the original text.
        assertEquals("おはよう、ゆうき。今日も大好きだよ",
                FelisInbox.notificationText(
                        "［指示: 愛を囁く］**おはよう**、"
                                + "ゆうき。[メモ]今日も"
                                + "*大好き*だよ"));
        assertEquals("リンクを見てね",
                FelisInbox.notificationText(
                        "【内部】[リンク]"
                                + "(https://example.com)を見てね"));
        assertEquals("見出し\n箇条書き",
                FelisInbox.notificationText(
                        "## 見出し\n- __箇条書き__"));
        assertEquals("",
                FelisInbox.notificationText(
                        "［指示だけ］** **"));
        assertEquals("そのままの文",
                FelisInbox.notificationText("そのままの文"));
    }

    }
