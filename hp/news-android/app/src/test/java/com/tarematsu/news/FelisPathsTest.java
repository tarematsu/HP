package com.tarematsu.news;

import static org.robolectric.Shadows.shadowOf;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.NotificationManager;
import android.content.Context;
import android.os.Looper;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowNotificationManager;
import org.robolectric.shadows.ShadowLooper;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.ArrayDeque;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Path tests for the Felis inbox surfaces that broke on
 * device in 2026-12-25 reports: notification removal,
 * read-aloud interrupt + media-volume stream, audio
 * attachments, and voice freshness gates.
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
    public void chatNotificationEntrypointsAreInertAndRepliesStayQueued()
            throws Exception {
        callPrivate("notifyMessage",
                new Class<?>[] {Context.class, String.class},
                context(), "秘密の本文だよ");
        callPrivate("notifyMessage",
                new Class<?>[] {Context.class, String.class,
                        String.class, boolean.class, String.class},
                context(), "返信本文", "main", false, "m1");
        FelisInbox.notifySending(context());
        FelisInbox.notifySendFailed(context(), "返信", "offline");
        assertNull(notifications().getNotification(
                FelisInbox.NOTIFICATION_ID));
        assertNull(notifications().getNotification(
                FelisInbox.SUMMARY_ID));

        FelisInbox.enqueueReply(context(), "アプリ内の返信");
        assertTrue(FelisInbox.pendingOutboxTexts(context())
                .contains("アプリ内の返信"));
        assertEquals("workers",
                FelisInbox.routeForSpeaker("workers"));
        assertEquals("main", FelisInbox.routeForSpeaker(""));
    }

    @Test
    public void pollingCleanupCancelsOldChatNoticesAndChannel()
            throws Exception {
        android.app.NotificationChannel channel =
                new android.app.NotificationChannel(
                        FelisInbox.CHANNEL_ID, "旧フェリス",
                        NotificationManager.IMPORTANCE_DEFAULT);
        NotificationManager manager = context()
                .getSystemService(NotificationManager.class);
        manager.createNotificationChannel(channel);
        android.app.Notification oldNotice =
                new android.app.Notification.Builder(
                        context(), FelisInbox.CHANNEL_ID)
                        .setSmallIcon(
                                android.R.drawable.ic_dialog_info)
                        .setContentTitle("旧チャット通知")
                        .build();
        manager.notify(FelisInbox.NOTIFICATION_ID, oldNotice);
        manager.notify(FelisInbox.SUMMARY_ID, oldNotice);
        callPrivate("clearLegacyChatNotifications",
                new Class<?>[] {Context.class}, context());
        assertNull(notifications().getNotification(
                FelisInbox.NOTIFICATION_ID));
        assertNull(notifications().getNotification(
                FelisInbox.SUMMARY_ID));
        assertNull(manager.getNotificationChannel(
                FelisInbox.CHANNEL_ID));
    }

    @Test
    public void deliveryKeepsVoicePathAndPostsNoChatNotice()
            throws Exception {
        FelisInbox.setVoiceEnabled(context(), false);
        callPrivate("deliver",
                new Class<?>[] {Context.class, String.class,
                        String.class, int.class},
                context(), "m1", "聞いてね", 0);
        assertNull(notifications().getNotification(
                FelisInbox.NOTIFICATION_ID));
        assertNull(notifications().getNotification(
                FelisInbox.SUMMARY_ID));
        assertTrue(FelisInbox.voiceFresh(
                System.currentTimeMillis(),
                System.currentTimeMillis()));
        assertEquals(2, FelisInbox.splitSpoken(
                "こんにちは。元気？").size());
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



    }
