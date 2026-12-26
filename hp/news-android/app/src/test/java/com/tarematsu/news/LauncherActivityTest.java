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

    @Test public void dockValueDefaults5() {
        org.junit.Assert.assertEquals(5,
                LauncherActivity.DOCK_SLOTS);
        org.junit.Assert.assertEquals("action:mail",
                LauncherActivity.dockValue("", 4));
    }

    @Test public void dockValueDefaults() {
        assertEquals("action:dial",
                LauncherActivity.dockValue("", 0));
        assertEquals("action:felis",
                LauncherActivity.dockValue(null, 3));
        assertEquals("com.example.app",
                LauncherActivity.dockValue(
                        "com.example.app", 1));
        assertTrue(LauncherActivity
                .isDockAction("action:camera"));
        assertFalse(LauncherActivity
                .isDockAction("com.example.app"));
    }

    @Test public void meshHomeSakuraHidden() {
        assertFalse(LauncherActivity.SAKURA_ON_HOME);
        assertTrue(LauncherActivity.MESH_HOME_URL
                .startsWith("https://iki-home.local/"));
        // Rig assets are served over the fake https
        // origin only; file:// blocked modules/fetch.
        org.junit.Assert.assertEquals(
                "iki-home/model.iki",
                LauncherActivity.ikiAssetPath(
                        "iki-home.local",
                        "/iki-home/model.iki"));
        org.junit.Assert.assertNull(
                LauncherActivity.ikiAssetPath(
                        "example.com", "/iki-home/model.iki"));
        org.junit.Assert.assertNull(
                LauncherActivity.ikiAssetPath(
                        "iki-home.local",
                        "/iki-home/../secret"));
        org.junit.Assert.assertEquals("text/javascript",
                LauncherActivity.ikiMimeType(
                        "iki-home/iki-engine.mjs"));
        assertTrue(LauncherActivity.MESH_HOME_URL
                .endsWith("iki-home/index.html"));
    }

    @Test public void bgSampleSizeCapsPixels() {
        assertEquals(1,
                LauncherActivity.bgSampleSize(1080, 1080));
        assertEquals(2,
                LauncherActivity.bgSampleSize(1920, 1080));
        // Tall image: width alone would keep sample=1.
        assertTrue(LauncherActivity
                .bgSampleSize(1080, 20000) >= 4);
        assertEquals(1,
                LauncherActivity.bgSampleSize(0, 0));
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
