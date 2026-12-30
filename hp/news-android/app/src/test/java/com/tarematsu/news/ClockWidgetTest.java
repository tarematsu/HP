package com.tarematsu.news;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.Intent;
import android.provider.AlarmClock;
import android.view.View;
import android.widget.ImageView;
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
        ImageView avatar = root.findViewById(
                R.id.widget_clock_avatar);
        assertNotNull(avatar);
        assertNotNull(avatar.getDrawable());
        assertEquals(ImageView.ScaleType.FIT_CENTER,
                avatar.getScaleType());
        assertNotNull(root.findViewById(
                R.id.widget_clock_side));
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
