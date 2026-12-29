package com.tarematsu.news;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * ニュース home-screen widget (2026-12-29 user request).
 *
 * Load-conscious by design: the widget never fetches.
 * It renders the cached Yahoo! 主要 headlines the
 * ニュース tab already keeps (NewsStore cache), and
 * updatePeriodMillis is 0, so there are no periodic
 * wakeups. Refresh happens only on placement and right
 * after a 主要 refresh completes (background job or
 * in-app), through {@link #updateAll}, which is a no-op
 * when no widget is placed. Tapping opens the app on
 * the ニュース tab.
 */
public class NewsWidgetProvider extends AppWidgetProvider {

    static final String EXTRA_OPEN_NEWS = "openNews";
    private static final int MAX_HEADLINES = 5;
    private static final int[] HEADLINE_IDS = {
        R.id.widget_headline_1,
        R.id.widget_headline_2,
        R.id.widget_headline_3,
        R.id.widget_headline_4,
        R.id.widget_headline_5,
    };

    @Override
    public void onUpdate(Context context,
            AppWidgetManager manager, int[] widgetIds) {
        // Reading the category cache parses a file; keep
        // it off the broadcast thread.
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                updateWidgets(context, manager, widgetIds);
            } catch (Throwable ignored) {
                // A widget must never crash the host; the
                // previous RemoteViews stay up.
            } finally {
                pending.finish();
            }
        }).start();
    }

    /**
     * Re-render every placed widget from cache. Called
     * after a 主要 refresh completes; returns at once
     * when no widget exists, so the refresh path pays
     * nothing for users without the widget. Callers are
     * background threads (refresh / job).
     */
    static void updateAll(Context context) {
        try {
            AppWidgetManager manager =
                    AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(
                    new ComponentName(context,
                            NewsWidgetProvider.class));
            if (ids == null || ids.length == 0) return;
            updateWidgets(context, manager, ids);
        } catch (Throwable ignored) {
            // Widget rendering must not fail a refresh.
        }
    }

    private static void updateWidgets(Context context,
            AppWidgetManager manager, int[] widgetIds) {
        JSONObject category = NewsStore.loadCategory(
                context, NewsStore.DEFAULT_CATEGORY);
        JSONArray articles =
                category.optJSONArray("articles");
        List<String> titles =
                headlines(articles, MAX_HEADLINES);
        long fetchedAt = category.optLong("fetchedAt", 0);
        for (int id : widgetIds) {
            manager.updateAppWidget(id, buildViews(
                    context, titles, fetchedAt));
        }
    }

    /** First {@code max} non-empty cached titles. */
    static List<String> headlines(JSONArray articles,
            int max) {
        List<String> out = new ArrayList<>();
        if (articles == null) return out;
        for (int i = 0; i < articles.length()
                && out.size() < max; i++) {
            JSONObject article = articles.optJSONObject(i);
            if (article == null) continue;
            String title =
                    article.optString("title").trim();
            if (!title.isEmpty()) out.add(title);
        }
        return out;
    }

    private static RemoteViews buildViews(Context context,
            List<String> titles, long fetchedAt) {
        RemoteViews views = new RemoteViews(
                context.getPackageName(),
                R.layout.widget_news);
        views.setTextViewText(R.id.widget_updated,
                fetchedAt > 0
                        ? new SimpleDateFormat("HH:mm",
                                Locale.JAPAN)
                                .format(new Date(fetchedAt))
                                + "更新"
                        : "");
        for (int i = 0; i < HEADLINE_IDS.length; i++) {
            if (i < titles.size()) {
                views.setViewVisibility(
                        HEADLINE_IDS[i], View.VISIBLE);
                views.setTextViewText(
                        HEADLINE_IDS[i], titles.get(i));
            } else {
                views.setViewVisibility(
                        HEADLINE_IDS[i], View.GONE);
            }
        }
        views.setViewVisibility(R.id.widget_empty,
                titles.isEmpty() ? View.VISIBLE : View.GONE);
        PendingIntent open = openNewsIntent(context);
        views.setOnClickPendingIntent(
                R.id.widget_root, open);
        views.setOnClickPendingIntent(
                R.id.widget_title, open);
        for (int id : HEADLINE_IDS) {
            views.setOnClickPendingIntent(id, open);
        }
        return views;
    }

    private static PendingIntent openNewsIntent(
            Context context) {
        Intent intent = new Intent(context,
                MainActivity.class)
                .putExtra(EXTRA_OPEN_NEWS, true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
    }
}
