package com.tarematsu.news;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.AlarmClock;
import android.widget.RemoteViews;

/**
 * 時計・フェリス home-screen widget (2026-12-30 user
 * request, image: date + big HH/mm on the left, tall
 * Felis avatar on the right).
 *
 * Load-conscious: the clock is a TextClock, which the
 * launcher updates itself, so updatePeriodMillis is 0
 * and this provider does no periodic work at all. It
 * only (re)binds the two tap targets on placement /
 * resize: clock side opens the stock clock app
 * (ACTION_SHOW_ALARMS), avatar side opens Muse
 * (same package as MainActivity.openMuseApp, store
 * fallback when Muse is absent).
 */
public class ClockWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context,
            AppWidgetManager manager, int[] widgetIds) {
        for (int id : widgetIds) {
            manager.updateAppWidget(id, buildViews(context));
        }
    }

    static RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(
                context.getPackageName(),
                R.layout.widget_clock);
        views.setOnClickPendingIntent(
                R.id.widget_clock_side,
                PendingIntent.getActivity(context, 0,
                        clockIntent(),
                        PendingIntent.FLAG_UPDATE_CURRENT
                                | PendingIntent.FLAG_IMMUTABLE));
        views.setOnClickPendingIntent(
                R.id.widget_clock_avatar,
                PendingIntent.getActivity(context, 1,
                        museIntent(context),
                        PendingIntent.FLAG_UPDATE_CURRENT
                                | PendingIntent.FLAG_IMMUTABLE));
        return views;
    }

    /** Stock clock app (alarms screen). */
    static Intent clockIntent() {
        Intent intent = new Intent(
                AlarmClock.ACTION_SHOW_ALARMS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return intent;
    }

    /** Muse app, or its store page when absent. */
    static Intent museIntent(Context context) {
        Intent intent = context.getPackageManager()
                .getLaunchIntentForPackage(
                        MainActivity.MUSE_APP_PACKAGE);
        if (intent == null) {
            intent = new Intent(Intent.ACTION_VIEW,
                    Uri.parse("market://details?id="
                            + MainActivity.MUSE_APP_PACKAGE));
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return intent;
    }
}
