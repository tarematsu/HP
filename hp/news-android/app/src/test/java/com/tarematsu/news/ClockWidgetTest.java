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
        assertEquals(160, avatar.getFlipInterval());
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
    public void clockAndAvatarSitCloseTogether() {
        // Screenshot regression (2026-12-30): weighted
        // halves with left-aligned digits and a centered
        // avatar left a wide empty band between them.
        // Digits now hug the right edge of the clock
        // side and the avatar hugs its left edge, so
        // the gap is a modest 16dp margin (6dp was too tight).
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
        View minute = root.findViewById(
                R.id.widget_clock_minute);
        View avatar = root.findViewById(
                R.id.widget_clock_avatar);
        assertEquals(side.getRight(),
                side.getLeft() + minute.getRight());
        int gap = avatar.getLeft() - side.getRight();
        assertTrue("gap=" + gap, gap >= 8 && gap <= 48);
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
