package com.tarematsu.news;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.util.List;

/**
 * ニュース widget: headline extraction from the cached
 * 主要 articles. The widget itself never fetches and
 * has no periodic update (updatePeriodMillis=0); those
 * load rules are gated in check-consistency.sh.
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class NewsWidgetTest {

    @Test
    public void headlinesTakeFirstTitlesUpToMax()
            throws Exception {
        JSONArray articles = new JSONArray();
        for (int i = 0; i < 8; i++) {
            articles.put(new JSONObject()
                    .put("title", "見出し" + i));
        }
        List<String> out =
                NewsWidgetProvider.headlines(articles, 5);
        assertEquals(5, out.size());
        assertEquals("見出し0", out.get(0));
        assertEquals("見出し4", out.get(4));
    }

    @Test
    public void headlinesSkipBlankAndMissingTitles()
            throws Exception {
        JSONArray articles = new JSONArray()
                .put(new JSONObject().put("title", "  "))
                .put(new JSONObject())
                .put(new JSONObject().put("title", " 本命 "));
        List<String> out =
                NewsWidgetProvider.headlines(articles, 5);
        assertEquals(1, out.size());
        assertEquals("本命", out.get(0));
    }

    @Test
    public void headlinesEmptyCacheIsEmpty() {
        assertTrue(NewsWidgetProvider
                .headlines(null, 5).isEmpty());
        assertTrue(NewsWidgetProvider
                .headlines(new JSONArray(), 5).isEmpty());
    }
}
