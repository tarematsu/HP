
package com.tarematsu.news;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.view.LayoutInflater;
import android.view.View;
import android.widget.TextView;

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
    public void headlineInflatesWithRealSize() {
        // widget-headline-v2: layout_* in a style are
        // ignored by LayoutParams, so the headline got
        // match_parent height in a wrap_content column
        // and measured 0 high on device (thumb + meta
        // only, twice). Inflate the real layout, set a
        // headline, measure: it must take real space.
        android.content.Context ctx =
                RuntimeEnvironment.getApplication();
        View root = LayoutInflater.from(ctx).inflate(
                R.layout.widget_news, null);
        TextView headline = root.findViewById(
                R.id.widget_headline_1);
        headline.setText("見出しテストです");
        int w = View.MeasureSpec.makeMeasureSpec(
                900, View.MeasureSpec.EXACTLY);
        int h = View.MeasureSpec.makeMeasureSpec(
                1200, View.MeasureSpec.AT_MOST);
        root.measure(w, h);
        assertTrue("headline width "
                + headline.getMeasuredWidth(),
                headline.getMeasuredWidth() > 100);
        assertTrue("headline height "
                + headline.getMeasuredHeight(),
                headline.getMeasuredHeight() > 0);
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
        // widget-rowfit-v1: 44dp chrome + 58dp pitch.
        // A 400dp widget fits 6 rows, not 7 (the 7th
        // was clipped at the bottom on device).
        assertEquals(3, NewsWidgetProvider.rowsForHeight(0));
        assertEquals(1, NewsWidgetProvider.rowsForHeight(80));
        assertEquals(1, NewsWidgetProvider.rowsForHeight(110));
        assertEquals(2, NewsWidgetProvider.rowsForHeight(160));
        assertEquals(3, NewsWidgetProvider.rowsForHeight(250));
        assertEquals(5, NewsWidgetProvider.rowsForHeight(391));
        assertEquals(6, NewsWidgetProvider.rowsForHeight(392));
        assertEquals(6, NewsWidgetProvider.rowsForHeight(400));
        assertEquals(7, NewsWidgetProvider.rowsForHeight(450));
    }

    @Test
    public void rowsFitMeasuredLayout() {
        // widget-rowfit-v1: inflate the real layout with
        // 6 two-line rows visible and measure; the total
        // must fit the 44 + 58*6 = 392dp the row math
        // promises, and each row must be exactly 50dp.
        android.content.Context ctx =
                RuntimeEnvironment.getApplication();
        View root = LayoutInflater.from(ctx).inflate(
                R.layout.widget_news, null);
        float density = ctx.getResources()
                .getDisplayMetrics().density;
        int[] rowIds = {
            R.id.widget_row_1, R.id.widget_row_2,
            R.id.widget_row_3, R.id.widget_row_4,
            R.id.widget_row_5, R.id.widget_row_6,
            R.id.widget_row_7, R.id.widget_row_8,
            R.id.widget_row_9, R.id.widget_row_10,
            R.id.widget_row_11, R.id.widget_row_12,
        };
        int[] headlineIds = {
            R.id.widget_headline_1, R.id.widget_headline_2,
            R.id.widget_headline_3, R.id.widget_headline_4,
            R.id.widget_headline_5, R.id.widget_headline_6,
        };
        for (int i = 0; i < rowIds.length; i++) {
            root.findViewById(rowIds[i]).setVisibility(
                    i < 6 ? View.VISIBLE : View.GONE);
        }
        for (int id : headlineIds) {
            ((TextView) root.findViewById(id)).setText(
                    "二行に折り返す長い見出しのテストです。"
                    + "二行に折り返す長い見出しのテストです。");
        }
        int w = View.MeasureSpec.makeMeasureSpec(
                (int) (360 * density),
                View.MeasureSpec.EXACTLY);
        int h = View.MeasureSpec.makeMeasureSpec(
                (int) (800 * density),
                View.MeasureSpec.AT_MOST);
        root.measure(w, h);
        assertTrue("measured height dp "
                + root.getMeasuredHeight() / density,
                root.getMeasuredHeight()
                        <= Math.ceil(392 * density));
        assertEquals(Math.round(50 * density),
                root.findViewById(R.id.widget_row_1)
                        .getMeasuredHeight());
    }

    @Test
    public void transparentRootReadableText() {
        // widget-transparent-v1: no card background, but
        // text keeps a shadow so it reads over wallpaper.
        android.content.Context ctx =
                RuntimeEnvironment.getApplication();
        View root = LayoutInflater.from(ctx).inflate(
                R.layout.widget_news, null);
        assertEquals(null, root.getBackground());
        TextView headline = (TextView) root.findViewById(
                R.id.widget_headline_1);
        assertTrue(headline.getShadowRadius() > 0);
        TextView meta = (TextView) root.findViewById(
                R.id.widget_meta_1);
        assertTrue(meta.getShadowRadius() > 0);
    }
}
