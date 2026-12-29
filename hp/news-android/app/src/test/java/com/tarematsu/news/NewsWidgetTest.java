
package com.tarematsu.news;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.res.TypedArray;
import android.view.ViewGroup;

import org.robolectric.RuntimeEnvironment;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.util.Calendar;
import java.util.List;
import java.util.Locale;

/**
 * ニュース widget: row extraction (見出し + 時間 +
 * コメント数 + URL) and height-based row count from the
 * cached 主要 articles. The widget itself never fetches
 * and has no periodic update (updatePeriodMillis=0);
 * those load rules are gated in check-consistency.sh.
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class NewsWidgetTest {

    private static long at(int dayOffset, int hour,
            int minute) {
        Calendar cal = Calendar.getInstance(Locale.JAPAN);
        cal.add(Calendar.DAY_OF_YEAR, dayOffset);
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    @Test
    public void itemsTakeFirstTitlesUpToMax()
            throws Exception {
        JSONArray articles = new JSONArray();
        for (int i = 0; i < 15; i++) {
            articles.put(new JSONObject()
                    .put("title", "見出し" + i)
                    .put("url", "https://example.jp/" + i));
        }
        List<NewsWidgetProvider.Item> out =
                NewsWidgetProvider.items(articles, 12, at(0, 20, 0));
        assertEquals(12, out.size());
        assertEquals("見出し0", out.get(0).title);
        assertEquals("https://example.jp/0", out.get(0).url);
        assertEquals("見出し11", out.get(11).title);
        assertEquals("", out.get(0).image);
    }

    @Test
    public void itemsSkipBlankAndMissingTitles()
            throws Exception {
        JSONArray articles = new JSONArray()
                .put(new JSONObject().put("title", "  "))
                .put(new JSONObject())
                .put(new JSONObject().put("title", " 本命 "));
        List<NewsWidgetProvider.Item> out =
                NewsWidgetProvider.items(articles, 5, at(0, 20, 0));
        assertEquals(1, out.size());
        assertEquals("本命", out.get(0).title);
    }

    @Test
    public void itemsEmptyCacheIsEmpty() {
        assertTrue(NewsWidgetProvider
                .items(null, 5, at(0, 20, 0)).isEmpty());
        assertTrue(NewsWidgetProvider
                .items(new JSONArray(), 5, at(0, 20, 0))
                .isEmpty());
    }

    @Test
    public void metaShowsTimeAndCommentCount()
            throws Exception {
        JSONObject article = new JSONObject()
                .put("title", "見出し")
                .put("pubEpoch", at(0, 19, 42))
                .put("commentCount", 1234);
        assertEquals("19:42 · 💬1,234",
                NewsWidgetProvider.metaText(
                        article, at(0, 20, 0)));
    }

    @Test
    public void metaShowsDateForOlderArticles()
            throws Exception {
        JSONObject article = new JSONObject()
                .put("title", "見出し")
                .put("pubEpoch", at(-1, 9, 5))
                .put("commentCount", 0);
        String meta = NewsWidgetProvider.metaText(
                article, at(0, 20, 0));
        assertTrue(meta, meta.endsWith("9:05 · 💬0"));
        assertTrue(meta, meta.contains("/"));
    }

    @Test
    public void metaFallsBackToCachedComments()
            throws Exception {
        JSONObject article = new JSONObject()
                .put("title", "見出し")
                .put("comments", new JSONArray()
                        .put(new JSONObject())
                        .put(new JSONObject()));
        assertEquals("💬2", NewsWidgetProvider.metaText(
                article, at(0, 20, 0)));
    }

    @Test
    public void headlineStyleWidthIsNotZero() {
        // widget-headline-v1: 0dp here made every
        // headline invisible (thumbnail + meta only).
        TypedArray a = RuntimeEnvironment.getApplication()
                .obtainStyledAttributes(
                        R.style.WidgetHeadline,
                        new int[]{android.R.attr.layout_width});
        try {
            assertEquals(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    a.getLayoutDimension(0, -99));
        } finally {
            a.recycle();
        }
    }

    @Test
    public void heightPicksPortraitMaxHeight() {
        // widget-headline-v1: MIN_HEIGHT is landscape.
        assertEquals(400, NewsWidgetProvider
                .heightFromOptions(160, 400, false));
        assertEquals(160, NewsWidgetProvider
                .heightFromOptions(160, 400, true));
        assertEquals(160, NewsWidgetProvider
                .heightFromOptions(160, 0, false));
        assertEquals(0, NewsWidgetProvider
                .heightFromOptions(0, 0, false));
    }

    @Test
    public void rowsFollowWidgetHeight() {
        // widget-thumb-v1: 48dp row pitch.
        assertEquals(3, NewsWidgetProvider.rowsForHeight(0));
        assertEquals(1, NewsWidgetProvider.rowsForHeight(80));
        assertEquals(1, NewsWidgetProvider.rowsForHeight(110));
        assertEquals(2, NewsWidgetProvider.rowsForHeight(160));
        assertEquals(4, NewsWidgetProvider.rowsForHeight(250));
        assertEquals(7,
                NewsWidgetProvider.rowsForHeight(400));
    }
}
