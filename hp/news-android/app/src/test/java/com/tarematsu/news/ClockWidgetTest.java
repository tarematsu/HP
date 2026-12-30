package com.tarematsu.news;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.Intent;
import android.provider.AlarmClock;
import android.view.View;
import android.widget.ImageView;
import android.widget.ViewFlipper;
import android.widget.TextClock;

import org.robolectric.RuntimeEnvironment;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

/** 時計・フェリス widget: layout + tap targets. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class ClockWidgetTest {

    @Test
    public void layoutHasClockAndAvatar() {
        Context context =
                RuntimeEnvironment.getApplication();
        View root = View.inflate(
                context, R.layout.widget_clock, null);
        assertTrue(root.findViewById(R.id.widget_clock_date)
                instanceof TextClock);
        assertTrue(root.findViewById(R.id.widget_clock_hour)
                instanceof TextClock);
        assertTrue(root.findViewById(R.id.widget_clock_minute)
                instanceof TextClock);
        ViewFlipper avatar = root.findViewById(
                R.id.widget_clock_avatar);
        assertNotNull(avatar);
        // 24-frame sway/blink flipbook, launcher-run.
        assertEquals(24, avatar.getChildCount());
        assertEquals(100, avatar.getFlipInterval());
        // Flicker regression: no alpha cross-fade.
        assertEquals(null, avatar.getInAnimation());
        assertEquals(null, avatar.getOutAnimation());
        ImageView first = (ImageView) avatar.getChildAt(0);
        assertNotNull(first.getDrawable());
        assertEquals(ImageView.ScaleType.FIT_START,
                first.getScaleType());
        assertNotNull(root.findViewById(
                R.id.widget_clock_side));
    }

    @Test
    public void dateAndTimeAreCenterAligned() {
        // Screenshot regression (2026-12-30): date and
        // HH/mm were right-aligned, so their centers did
        // not line up. All three are center-aligned in
        // the clock side now.
        Context context =
                RuntimeEnvironment.getApplication();
        View root = View.inflate(
                context, R.layout.widget_clock, null);
        int w = View.MeasureSpec.makeMeasureSpec(
                1080, View.MeasureSpec.EXACTLY);
        int h = View.MeasureSpec.makeMeasureSpec(
                570, View.MeasureSpec.EXACTLY);
        root.measure(w, h);
        root.layout(0, 0, 1080, 570);
        View side = root.findViewById(
                R.id.widget_clock_side);
        int sideCenter = side.getLeft() + side.getWidth() / 2;
        for (int id : new int[] {
                R.id.widget_clock_date,
                R.id.widget_clock_hour,
                R.id.widget_clock_minute}) {
            View v = root.findViewById(id);
            int center = side.getLeft() + v.getLeft()
                    + v.getWidth() / 2;
            assertTrue("id=" + id + " center=" + center
                    + " sideCenter=" + sideCenter,
                    Math.abs(center - sideCenter) <= 2);
        }
        // Balance regression (2026-12-30 screenshot):
        // date wrapped weekday to a 2nd line and hour
        // rendered bigger than minute. Equal boxes now.
        View hour = root.findViewById(
                R.id.widget_clock_hour);
        View minute = root.findViewById(
                R.id.widget_clock_minute);
        View date = root.findViewById(
                R.id.widget_clock_date);
        assertTrue(Math.abs(hour.getHeight()
                - minute.getHeight()) <= 1);
        assertEquals(side.getWidth(), hour.getWidth());
        assertEquals(side.getWidth(), minute.getWidth());
        assertEquals(side.getWidth(), date.getWidth());
        assertEquals(1, ((TextClock) date).getMaxLines());
        View avatar = root.findViewById(
                R.id.widget_clock_avatar);
        assertTrue("avatar h=" + avatar.getHeight(),
                avatar.getHeight() >= 500);
    }

    @Test
    public void clockTapOpensStockClock() {
        assertEquals(AlarmClock.ACTION_SHOW_ALARMS,
                ClockWidgetProvider.clockIntent().getAction());
    }

    @Test
    public void avatarTapOpensMuseOrStore() {
        Context context =
                RuntimeEnvironment.getApplication();
        Intent intent =
                ClockWidgetProvider.museIntent(context);
        String target = intent.getComponent() != null
                ? intent.getComponent().getPackageName()
                : String.valueOf(intent.getData());
        assertTrue(target.contains(
                MainActivity.MUSE_APP_PACKAGE));
    }
}
