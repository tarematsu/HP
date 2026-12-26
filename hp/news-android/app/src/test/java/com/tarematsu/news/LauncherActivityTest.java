package com.tarematsu.news;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

/** Home launcher pure-logic tests (2026-12-26). */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class LauncherActivityTest {

    @Test public void greetingsCoverDay() {
        assertTrue(LauncherActivity.felisGreeting(7)
                .contains("おはよう"));
        assertTrue(LauncherActivity.felisGreeting(14)
                .contains("休んで"));
        assertTrue(LauncherActivity.felisGreeting(19)
                .contains("起きる"));
        assertTrue(LauncherActivity.felisGreeting(2)
                .contains("おつかれさま"));
        for (int h = 0; h < 24; h++) {
            assertFalse(LauncherActivity
                    .sakuraGreeting(h).isEmpty());
        }
    }

    @Test public void swipeUpDetection() {
        assertTrue(LauncherActivity.isSwipeUp(0, 200, 150));
        assertTrue(LauncherActivity.isSwipeUp(40, 200, 150));
        assertFalse(LauncherActivity.isSwipeUp(0, 100, 150));
        assertFalse(LauncherActivity.isSwipeUp(0, -200, 150));
        assertFalse(LauncherActivity.isSwipeUp(200, 200, 150));
    }

    @Test public void swipeDownDetection() {
        assertTrue(LauncherActivity.isSwipeDown(0, 200, 150));
        assertFalse(LauncherActivity.isSwipeDown(0, -200, 150));
        assertFalse(LauncherActivity.isSwipeDown(200, 200, 150));
    }

    @Test public void cellStaggerCaps() {
        assertEquals(0, LauncherActivity.cellStaggerMs(0));
        assertEquals(140,
                LauncherActivity.cellStaggerMs(10));
        assertEquals(280,
                LauncherActivity.cellStaggerMs(99));
    }

    @Test public void queryMatching() {
        assertTrue(LauncherActivity
                .matchesQuery("カメラ", ""));
        assertTrue(LauncherActivity
                .matchesQuery("カメラ", "カメ"));
        assertTrue(LauncherActivity
                .matchesQuery("Chrome", "chr"));
        assertFalse(LauncherActivity
                .matchesQuery("カメラ", "電話"));
    }
}
