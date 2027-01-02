package com.tarematsu.news;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.Notification;
import android.content.Context;
import android.os.Bundle;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

/** muse-notif-local-v1: body extraction + cross-route
 *  hash dedupe (consume-once). */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class MuseNotificationListenerTest {

    private static Context context() {
        return RuntimeEnvironment.getApplication();
    }

    private static Notification withExtras(Bundle extras) {
        Notification n = new Notification();
        n.extras = extras;
        return n;
    }

    @Test
    public void bigTextWinsOverText() {
        Bundle e = new Bundle();
        e.putCharSequence(Notification.EXTRA_TEXT, "short");
        e.putCharSequence(Notification.EXTRA_BIG_TEXT,
                "full body here");
        MuseNotificationListener.Extracted ex =
                MuseNotificationListener.extract(withExtras(e));
        assertEquals("full body here", ex.text);
        assertEquals("bigText", ex.source);
        assertFalse(ex.truncated);
    }

    @Test
    public void truncatedTextDetected() {
        Bundle e = new Bundle();
        e.putCharSequence(Notification.EXTRA_TEXT,
                "cut off\u2026");
        MuseNotificationListener.Extracted ex =
                MuseNotificationListener.extract(withExtras(e));
        assertTrue(ex.truncated);
    }

    @Test
    public void noBodyReturnsNull() {
        assertNull(MuseNotificationListener.extract(
                withExtras(new Bundle())));
        assertNull(MuseNotificationListener.extract(null));
    }

    @Test
    public void hashDedupeConsumeOnceAcrossRoutes() {
        Context c = context();
        String hash = FelisInbox.textHash("hello felis");
        assertFalse(FelisInbox.consumeSpokenHash(
                c, hash, "local"));
        // Same route again: legit repeat still speaks.
        assertFalse(FelisInbox.consumeSpokenHash(
                c, hash, "local"));
        // Other route: consumed once.
        assertTrue(FelisInbox.consumeSpokenHash(
                c, hash, "cloud"));
        // After consumption the next repeat speaks again.
        assertFalse(FelisInbox.consumeSpokenHash(
                c, hash, "cloud"));
    }

    @Test
    public void localEntryGates() {
        Context c = context();
        long now = System.currentTimeMillis();
        // Stale post time is abandoned (90s freshness).
        assertEquals("skip-stale",
                FelisInbox.deliverLocalNotification(
                        c, "old message", now - 120_000L));
        assertEquals("skip-empty",
                FelisInbox.deliverLocalNotification(
                        c, "  ", now));
    }
}
