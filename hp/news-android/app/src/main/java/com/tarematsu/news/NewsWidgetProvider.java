
package com.tarematsu.news;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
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
 * wakeups. Refresh happens only on placement, on
 * resize, and right after a 主要 refresh completes
 * (background job or in-app), through {@link #updateAll},
 * which is a no-op when no widget is placed.
 *
 * Each row is 見出し + 時間 + コメント数; the row count
 * follows the widget height (see {@link #rowsForHeight}).
 * Tapping a row opens that article in the app; tapping
 * the title opens the ニュース tab.
 */
public class NewsWidgetProvider extends AppWidgetProvider {

    static final String EXTRA_OPEN_NEWS = "openNews";
    static final String EXTRA_OPEN_ARTICLE_URL =
            "openArticleUrl";
    static final int MAX_HEADLINES = 12;
    private static final int[] ROW_IDS = {
        R.id.widget_row_1, R.id.widget_row_2,
        R.id.widget_row_3, R.id.widget_row_4,
        R.id.widget_row_5, R.id.widget_row_6,
        R.id.widget_row_7, R.id.widget_row_8,
        R.id.widget_row_9, R.id.widget_row_10,
        R.id.widget_row_11, R.id.widget_row_12,
    };
    private static final int[] HEADLINE_IDS = {
        R.id.widget_headline_1, R.id.widget_headline_2,
        R.id.widget_headline_3, R.id.widget_headline_4,
        R.id.widget_headline_5, R.id.widget_headline_6,
        R.id.widget_headline_7, R.id.widget_headline_8,
        R.id.widget_headline_9, R.id.widget_headline_10,
        R.id.widget_headline_11, R.id.widget_headline_12,
    };
    private static final int[] META_IDS = {
        R.id.widget_meta_1, R.id.widget_meta_2,
        R.id.widget_meta_3, R.id.widget_meta_4,
        R.id.widget_meta_5, R.id.widget_meta_6,
        R.id.widget_meta_7, R.id.widget_meta_8,
        R.id.widget_meta_9, R.id.widget_meta_10,
        R.id.widget_meta_11, R.id.widget_meta_12,
    };

    /** One widget row: headline, meta line, article URL. */
    static final class Item {
        final String title;
        final String meta;
        final String url;

        Item(String title, String meta, String url) {
            this.title = title;
            this.meta = meta;
            this.url = url;
        }
    }

    @Override
    public void onUpdate(Context context,
            AppWidgetManager manager, int[] widgetIds) {
        renderAsync(context, manager, widgetIds);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context,
            AppWidgetManager manager, int widgetId,
            Bundle newOptions) {
        // Resize: re-render so the row count follows the
        // new height. Cache read only, no fetch.
        renderAsync(context, manager, new int[]{widgetId});
    }

    private void renderAsync(Context context,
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
        List<Item> items = items(articles, MAX_HEADLINES,
                System.currentTimeMillis());
        long fetchedAt = category.optLong("fetchedAt", 0);
        for (int id : widgetIds) {
            int rows = rowsForHeight(heightDp(manager, id));
            manager.updateAppWidget(id, buildViews(
                    context, items, rows, fetchedAt));
        }
    }

    private static int heightDp(AppWidgetManager manager,
            int widgetId) {
        try {
            Bundle options =
                    manager.getAppWidgetOptions(widgetId);
            if (options == null) return 0;
            int height = options.getInt(
                    AppWidgetManager
                            .OPTION_APPWIDGET_MIN_HEIGHT, 0);
            if (height <= 0) {
                height = options.getInt(
                        AppWidgetManager
                                .OPTION_APPWIDGET_MAX_HEIGHT,
                        0);
            }
            return height;
        } catch (Throwable ignored) {
            return 0;
        }
    }

    /**
     * Rows that fit a widget of {@code heightDp}: the
     * title row plus padding takes about 44dp and each
     * headline row about 22dp. Unknown height (0) keeps
     * the original 5.
     */
    static int rowsForHeight(int heightDp) {
        if (heightDp <= 0) return 5;
        int rows = (heightDp - 44) / 22;
        if (rows < 1) return 1;
        return Math.min(rows, MAX_HEADLINES);
    }

    /** First {@code max} cached articles as widget rows. */
    static List<Item> items(JSONArray articles, int max,
            long nowMs) {
        List<Item> out = new ArrayList<>();
        if (articles == null) return out;
        for (int i = 0; i < articles.length()
                && out.size() < max; i++) {
            JSONObject article = articles.optJSONObject(i);
            if (article == null) continue;
            String title =
                    article.optString("title").trim();
            if (title.isEmpty()) continue;
            out.add(new Item(title,
                    metaText(article, nowMs),
                    article.optString("url").trim()));
        }
        return out;
    }

    /** 時間 + コメント数, e.g. "19:42 · 💬1,234". */
    static String metaText(JSONObject article, long nowMs) {
        StringBuilder meta = new StringBuilder();
        long pub = article.optLong("pubEpoch", 0);
        if (pub > 0) meta.append(timeText(pub, nowMs));
        int count = article.optInt("commentCount", 0);
        JSONArray comments =
                article.optJSONArray("comments");
        if (comments != null && count < comments.length()) {
            count = comments.length();
        }
        if (meta.length() > 0) meta.append(" · ");
        meta.append("💬").append(NumberFormat
                .getInstance(Locale.JAPAN).format(count));
        return meta.toString();
    }

    private static String timeText(long pubMs, long nowMs) {
        Calendar pub = Calendar.getInstance(Locale.JAPAN);
        pub.setTimeInMillis(pubMs);
        Calendar now = Calendar.getInstance(Locale.JAPAN);
        now.setTimeInMillis(nowMs);
        boolean sameDay = pub.get(Calendar.YEAR)
                        == now.get(Calendar.YEAR)
                && pub.get(Calendar.DAY_OF_YEAR)
                        == now.get(Calendar.DAY_OF_YEAR);
        return new SimpleDateFormat(
                sameDay ? "H:mm" : "M/d H:mm", Locale.JAPAN)
                .format(new Date(pubMs));
    }

    private static RemoteViews buildViews(Context context,
            List<Item> items, int rows, long fetchedAt) {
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
        int shown = Math.min(rows, items.size());
        for (int i = 0; i < ROW_IDS.length; i++) {
            if (i < shown) {
                Item item = items.get(i);
                views.setViewVisibility(
                        ROW_IDS[i], View.VISIBLE);
                views.setTextViewText(
                        HEADLINE_IDS[i], item.title);
                views.setTextViewText(
                        META_IDS[i], item.meta);
                views.setOnClickPendingIntent(ROW_IDS[i],
                        item.url.isEmpty()
                                ? openNewsIntent(context)
                                : openArticleIntent(
                                        context, i,
                                        item.url));
            } else {
                views.setViewVisibility(
                        ROW_IDS[i], View.GONE);
            }
        }
        views.setViewVisibility(R.id.widget_empty,
                items.isEmpty() ? View.VISIBLE : View.GONE);
        PendingIntent open = openNewsIntent(context);
        views.setOnClickPendingIntent(
                R.id.widget_root, open);
        views.setOnClickPendingIntent(
                R.id.widget_title, open);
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

    private static PendingIntent openArticleIntent(
            Context context, int row, String url) {
        // PendingIntent identity ignores extras, so each
        // row gets its own request code and data URI;
        // FLAG_UPDATE_CURRENT then refreshes the URL when
        // the headlines rotate.
        Intent intent = new Intent(context,
                MainActivity.class)
                .setData(Uri.parse(
                        "felis-news://article/" + row))
                .putExtra(EXTRA_OPEN_NEWS, true)
                .putExtra(EXTRA_OPEN_ARTICLE_URL, url)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, row + 1,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
    }
}
