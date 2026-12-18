package com.tarematsu.news;

import android.app.Activity;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AbsListView;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Offline Yahoo!ニュース viewer matching the original app's dark layout:
 * dark list with boxed category tabs and weather row, dark article page
 * with a bottom comment preview bar, and a dedicated comments page.
 * Articles/comments are prefetched and cached for offline reading.
 */
public class MainActivity extends Activity {
    private static final int JOB_ID = 4201;
    private static final long AUTO_REFRESH_AGE_MS = 3L * 60 * 60 * 1000;

    // Original dark-theme palette.
    private static final int BG = Color.rgb(17, 20, 24);
    private static final int BG2 = Color.rgb(27, 31, 38);
    private static final int INK = Color.rgb(242, 244, 247);
    private static final int GRAY = Color.rgb(154, 163, 175);
    private static final int FAINT = Color.rgb(110, 119, 130);
    private static final int BORDER = Color.rgb(44, 50, 59);
    private static final int BLUE = Color.rgb(84, 150, 235);
    private static final int ORANGE = Color.rgb(245, 146, 0);
    private static final int GREEN = Color.rgb(168, 230, 170);
    // Original tab order.
    private static final String[] CATEGORIES = {
        "主要", "エンタメ", "スポーツ", "国内", "経済", "国際",
        "IT", "科学", "ライフ", "地域",
    };

    private enum Screen { LIST, DETAIL, COMMENTS }

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private JSONArray articles = new JSONArray();
    private ListView listView;
    private TextView statusView;
    private boolean refreshing;
    private boolean fetchingComments;
    private Screen screen = Screen.LIST;
    private JSONObject currentArticle;
    private String selectedCategory = NewsStore.DEFAULT_CATEGORY;
    private boolean commentsNewest;
    private float fontScale = 1f;
    // Infinite scroll: render the merged latest+cached list in chunks.
    private static final int CHUNK = 30;
    private int visibleCount = CHUNK;
    private BaseAdapter listAdapter;
    private int listPosition;
    private final java.util.Map<String, Bitmap> thumbCache =
            new java.util.LinkedHashMap<String, Bitmap>(64, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(
                        java.util.Map.Entry<String, Bitmap> eldest) {
                    return size() > 60;
                }
            };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(BG);
        fontScale = prefs().getFloat("fontScale", 1f);
        schedulePeriodicRefresh();
        AppUpdater.checkOnLaunch(this);
        showList();
        articles = NewsStore.load(this, selectedCategory);
        refreshList();
        fetchWeatherIfStale();
        if (System.currentTimeMillis()
                - NewsStore.lastFetch(this, selectedCategory)
                > AUTO_REFRESH_AGE_MS) {
            refresh();
        }
    }

    private SharedPreferences prefs() {
        return getSharedPreferences("news-ui", MODE_PRIVATE);
    }

    static void schedulePeriodicRefresh(android.content.Context context) {
        JobScheduler scheduler =
                context.getSystemService(JobScheduler.class);
        if (scheduler == null) return;
        JobInfo job = new JobInfo.Builder(JOB_ID,
                new ComponentName(context, RefreshJobService.class))
                .setPeriodic(6L * 60 * 60 * 1000)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build();
        scheduler.schedule(job);
    }

    private void schedulePeriodicRefresh() {
        schedulePeriodicRefresh(this);
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    // ---------- small view helpers ----------

    private TextView tv(String text, float sizeSp, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private GradientDrawable rounded(int color, int radiusDp) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radiusDp));
        return drawable;
    }

    private GradientDrawable outline(int strokeColor, int radiusDp) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(Color.TRANSPARENT);
        drawable.setStroke(dp(1), strokeColor);
        drawable.setCornerRadius(dp(radiusDp));
        return drawable;
    }

    private View divider() {
        View view = new View(this);
        view.setBackgroundColor(BORDER);
        view.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 1));
        return view;
    }

    private LinearLayout row() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.HORIZONTAL);
        layout.setGravity(Gravity.CENTER_VERTICAL);
        return layout;
    }

    private LinearLayout col() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private LinearLayout.LayoutParams weight(float w) {
        return new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, w);
    }

    private LinearLayout.LayoutParams wrap() {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    // ---------- List ----------

    private void showList() {
        screen = Screen.LIST;
        LinearLayout root = col();
        root.setBackgroundColor(BG);
        root.addView(topBar());
        root.addView(categoryTabs());
        root.addView(weatherRow());

        statusView = tv("", 10, FAINT, false);
        statusView.setPadding(dp(14), dp(3), dp(14), dp(3));
        statusView.setSingleLine(true);
        statusView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        root.addView(statusView);
        root.addView(divider());

        listView = new ListView(this);
        listView.setBackgroundColor(BG);
        listView.setDivider(new android.graphics.drawable.ColorDrawable(BORDER));
        listView.setDividerHeight(1);
        listView.setSelector(android.R.color.transparent);
        listView.setOnItemClickListener((parent, view, position, id) -> {
            listPosition = position;
            JSONObject article = articles.optJSONObject(position);
            if (article != null) showDetail(article, 0);
        });
        listView.setOnScrollListener(new AbsListView.OnScrollListener() {
            @Override
            public void onScrollStateChanged(AbsListView view, int state) {}
            @Override
            public void onScroll(AbsListView view, int firstVisible,
                                 int visible, int total) {
                listPosition = firstVisible;
                if (total > 0 && firstVisible + visible >= total - 5
                        && visibleCount < articles.length()) {
                    visibleCount = Math.min(articles.length(),
                            visibleCount + CHUNK);
                    if (listAdapter != null) {
                        listAdapter.notifyDataSetChanged();
                    }
                    updateStatus();
                }
            }
        });
        root.addView(listView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(bottomNav());
        setContentView(root);
    }

    /** Gear | YAHOO!ニュース JAPAN | search + refresh, as in the original. */
    private LinearLayout topBar() {
        LinearLayout bar = row();
        bar.setPadding(dp(10), dp(8), dp(10), dp(8));

        TextView gear = tv("⚙", 22, INK, false);
        gear.setPadding(dp(6), dp(4), dp(6), dp(4));
        gear.setOnClickListener(v -> Toast.makeText(this,
                "キャッシュ30日・カテゴリごと300件まで保持",
                Toast.LENGTH_SHORT).show());
        bar.addView(gear);

        LinearLayout logo = col();
        logo.setGravity(Gravity.CENTER_HORIZONTAL);
        TextView logoMain = tv("YAHOO!ニュース", 19, INK, true);
        logoMain.setTypeface(Typeface.create(Typeface.SERIF, Typeface.BOLD));
        logoMain.setGravity(Gravity.CENTER);
        logo.addView(logoMain);
        TextView logoSub = tv("J A P A N", 8, INK, false);
        logoSub.setGravity(Gravity.CENTER);
        logo.addView(logoSub);
        bar.addView(logo, weight(1f));

        TextView search = tv("🔍", 19, INK, false);
        search.setPadding(dp(8), dp(4), dp(4), dp(4));
        search.setOnClickListener(v -> Toast.makeText(this,
                "検索は未対応です（オフラインキャッシュ閲覧用）",
                Toast.LENGTH_SHORT).show());
        bar.addView(search);
        TextView refresh = tv("⟳", 24, INK, false);
        refresh.setPadding(dp(6), dp(2), dp(6), dp(2));
        refresh.setOnClickListener(v -> refresh());
        bar.addView(refresh);
        return bar;
    }

    /** Boxed category tabs; selected is blue text, as in the original. */
    private HorizontalScrollView categoryTabs() {
        LinearLayout tabs = row();
        tabs.setPadding(dp(6), dp(4), dp(6), dp(6));
        for (String category : CATEGORIES) {
            boolean selected = category.equals(selectedCategory);
            TextView tab = tv(category, 14, selected ? BLUE : INK, selected);
            tab.setGravity(Gravity.CENTER);
            tab.setSingleLine(true);
            tab.setPadding(dp(14), dp(9), dp(14), dp(9));
            tab.setBackground(selected
                    ? rounded(BG2, 6) : outline(BORDER, 6));
            LinearLayout.LayoutParams params = wrap();
            params.rightMargin = dp(4);
            if (!selected) {
                tab.setOnClickListener(v -> selectCategory(category));
            }
            tabs.addView(tab, params);
        }
        HorizontalScrollView scroll = new HorizontalScrollView(this);
        scroll.setHorizontalScrollBarEnabled(false);
        scroll.addView(tabs);
        return scroll;
    }

    /** Weather row (川越市) + 朝刊, fetched from Open-Meteo and cached. */
    private LinearLayout weatherRow() {
        LinearLayout bar = row();
        bar.setPadding(dp(14), dp(4), dp(14), dp(6));
        SharedPreferences p = prefs();
        String icon = p.getString("weatherIcon", "☀");
        int hi = p.getInt("weatherHi", Integer.MIN_VALUE);
        int lo = p.getInt("weatherLo", Integer.MIN_VALUE);

        bar.addView(tv("川越市", 13, GRAY, false));
        TextView iconView = tv("  " + icon + "  ", 18, ORANGE, false);
        bar.addView(iconView);
        if (hi != Integer.MIN_VALUE) {
            bar.addView(tv(hi + "℃", 17, Color.rgb(240, 110, 110), false));
            bar.addView(tv(" / ", 13, GRAY, false));
            bar.addView(tv(lo + "℃", 17, BLUE, false));
        } else {
            bar.addView(tv("--℃ / --℃", 15, GRAY, false));
        }
        bar.addView(new View(this), weight(1f));
        View sep = new View(this);
        sep.setBackgroundColor(BORDER);
        bar.addView(sep, new LinearLayout.LayoutParams(1, dp(22)));
        TextView morning = tv("  🌅 朝刊  ›", 14, GRAY, false);
        morning.setOnClickListener(v -> selectCategory("主要"));
        bar.addView(morning);
        return bar;
    }

    private void fetchWeatherIfStale() {
        if (System.currentTimeMillis() - prefs().getLong("weatherAt", 0)
                < AUTO_REFRESH_AGE_MS) return;
        executor.execute(() -> {
            try {
                // Kawagoe, Saitama. Open-Meteo needs no API key.
                String url = "https://api.open-meteo.com/v1/forecast"
                        + "?latitude=35.9251&longitude=139.4858"
                        + "&daily=weather_code,temperature_2m_max,"
                        + "temperature_2m_min&timezone=Asia%2FTokyo"
                        + "&forecast_days=1";
                HttpURLConnection conn =
                        (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                StringBuilder sb = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(),
                                StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) sb.append(line);
                }
                JSONObject daily = new JSONObject(sb.toString())
                        .getJSONObject("daily");
                int code = daily.getJSONArray("weather_code").getInt(0);
                int hi = (int) Math.round(daily
                        .getJSONArray("temperature_2m_max").getDouble(0));
                int lo = (int) Math.round(daily
                        .getJSONArray("temperature_2m_min").getDouble(0));
                String icon = code == 0 ? "☀"
                        : code <= 3 ? "⛅"
                        : code >= 71 && code <= 77 ? "❄"
                        : code >= 51 ? "🌧" : "☁";
                prefs().edit()
                        .putString("weatherIcon", icon)
                        .putInt("weatherHi", hi)
                        .putInt("weatherLo", lo)
                        .putLong("weatherAt", System.currentTimeMillis())
                        .apply();
                runOnUiThread(() -> {
                    if (screen == Screen.LIST) {
                        showList();
                        refreshList();
                    }
                });
            } catch (Exception ignored) {
                // Keep the cached weather (or placeholder) offline.
            }
        });
    }

    /** Bottom nav ホーム/スレッド/ライブ/マイページ (non-home placeholder). */
    private LinearLayout bottomNav() {
        LinearLayout nav = row();
        nav.setBackgroundColor(BG2);
        nav.setPadding(0, dp(6), 0, dp(8));
        String[][] items = {
            {"🏠", "ホーム"}, {"💬", "スレッド"},
            {"⚡", "ライブ"}, {"☺", "マイページ"},
        };
        for (int i = 0; i < items.length; i++) {
            boolean home = i == 0;
            LinearLayout item = col();
            item.setGravity(Gravity.CENTER_HORIZONTAL);
            TextView icon = tv(items[i][0], 20, home ? BLUE : GRAY, false);
            icon.setGravity(Gravity.CENTER);
            item.addView(icon);
            TextView label = tv(items[i][1], 11, home ? BLUE : GRAY, home);
            label.setGravity(Gravity.CENTER);
            item.addView(label);
            if (!home) {
                String name = items[i][1];
                item.setOnClickListener(v -> Toast.makeText(this,
                        name + "は未対応です", Toast.LENGTH_SHORT).show());
            }
            nav.addView(item, weight(1f));
        }
        return nav;
    }

    private void selectCategory(String category) {
        selectedCategory = category;
        visibleCount = CHUNK;
        listPosition = 0;
        articles = NewsStore.load(this, category);
        showList();
        refreshList();
        if (articles.length() == 0
                || System.currentTimeMillis()
                        - NewsStore.lastFetch(this, category)
                        > AUTO_REFRESH_AGE_MS) {
            refresh();
        }
    }

    private void updateStatus() {
        if (statusView == null) return;
        long fetched = NewsStore.lastFetch(this, selectedCategory);
        String when = fetched == 0 ? "未取得"
                : new SimpleDateFormat("M/d HH:mm", Locale.JAPAN)
                        .format(new Date(fetched));
        int shown = Math.min(visibleCount, articles.length());
        statusView.setText(selectedCategory + " 最新＋キャッシュ "
                + articles.length() + "件（" + shown + "件表示中）"
                + " ・ 最終更新 " + when
                + (refreshing ? " ・ 更新中…" : " ・ オフライン閲覧可"));
    }

    private void refreshList() {
        updateStatus();
        if (listAdapter == null) {
            listAdapter = new BaseAdapter() {
                @Override public int getCount() {
                    return Math.min(visibleCount, articles.length());
                }
                @Override public Object getItem(int i) {
                    return articles.optJSONObject(i);
                }
                @Override public long getItemId(int i) { return i; }
                @Override public View getView(int i, View convert,
                                              ViewGroup parent) {
                    return articleRow(articles.optJSONObject(i));
                }
            };
        }
        if (listView.getAdapter() != listAdapter) {
            listView.setAdapter(listAdapter);
            if (listPosition > 0) listView.setSelection(listPosition);
        } else {
            listAdapter.notifyDataSetChanged();
        }
    }

    /** Thumbnail LEFT, bold title, 💬count + date + orange NEW below. */
    private View articleRow(JSONObject article) {
        LinearLayout row = row();
        row.setGravity(Gravity.TOP);
        row.setPadding(dp(12), dp(10), dp(14), dp(10));
        row.setBackgroundColor(BG);
        if (article == null) return row;

        Bitmap bitmap = loadImage(article);
        ImageView thumb = new ImageView(this);
        thumb.setScaleType(ImageView.ScaleType.CENTER_CROP);
        thumb.setBackgroundColor(BG2);
        if (bitmap != null) thumb.setImageBitmap(bitmap);
        LinearLayout.LayoutParams thumbParams =
                new LinearLayout.LayoutParams(dp(68), dp(68));
        thumbParams.rightMargin = dp(12);
        row.addView(thumb, thumbParams);

        LinearLayout texts = col();
        TextView title = tv(article.optString("title"), 15, INK, true);
        title.setLineSpacing(0, 1.25f);
        title.setMaxLines(2);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        texts.addView(title);

        LinearLayout meta = row();
        meta.setPadding(0, dp(5), 0, 0);
        int count = commentTotal(article);
        if (count > 0) {
            TextView countView = tv("💬" + NumberFormat
                    .getInstance(Locale.JAPAN).format(count), 12, BLUE, false);
            countView.setSingleLine(true);
            meta.addView(countView);
            meta.addView(tv("   ", 12, GRAY, false));
        }
        TextView date = tv(dateText(article), 12, GRAY, false);
        date.setSingleLine(true);
        meta.addView(date);
        if (isNew(article)) {
            TextView newLabel = tv("NEW", 10, Color.WHITE, true);
            newLabel.setBackground(rounded(ORANGE, 8));
            newLabel.setPadding(dp(6), dp(1), dp(6), dp(1));
            LinearLayout.LayoutParams params = wrap();
            params.leftMargin = dp(8);
            meta.addView(newLabel, params);
        }
        texts.addView(meta);
        row.addView(texts, weight(1f));
        return row;
    }

    private boolean isNew(JSONObject article) {
        long pub = article.optLong("pubEpoch", 0);
        return pub > 0
                && System.currentTimeMillis() - pub < 3L * 60 * 60 * 1000;
    }

    private String dateText(JSONObject article) {
        long pub = article.optLong("pubEpoch", 0);
        if (pub <= 0) return "";
        return new SimpleDateFormat("M/d(E) H:mm", Locale.JAPAN)
                .format(new Date(pub));
    }

    private int commentTotal(JSONObject article) {
        int count = article.optInt("commentCount", 0);
        JSONArray comments = article.optJSONArray("comments");
        if (comments != null && count < comments.length()) {
            count = comments.length();
        }
        return count;
    }

    private Bitmap loadImage(JSONObject article) {
        if (article == null) return null;
        String name = article.optString("image");
        if (name.isEmpty()) return null;
        Bitmap cached = thumbCache.get(name);
        if (cached != null) return cached;
        File file = NewsStore.imageFile(this, name);
        if (!file.exists()) return null;
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = 2;
        Bitmap bitmap = BitmapFactory.decodeFile(
                file.getAbsolutePath(), options);
        if (bitmap != null) thumbCache.put(name, bitmap);
        return bitmap;
    }

    // ---------- Article ----------

    private void showDetail(JSONObject article, int scrollY) {
        screen = Screen.DETAIL;
        currentArticle = article;
        LinearLayout root = col();
        root.setBackgroundColor(BG);

        LinearLayout topBar = row();
        topBar.setPadding(dp(8), dp(6), dp(12), dp(6));
        TextView back = tv("←", 24, INK, false);
        back.setPadding(dp(8), dp(4), dp(12), dp(4));
        back.setOnClickListener(v -> {
            showList();
            refreshList();
        });
        topBar.addView(back);
        topBar.addView(new View(this), weight(1f));
        TextView font = tv("あ↕", 19, INK, true);
        font.setPadding(dp(10), dp(4), dp(10), dp(4));
        font.setOnClickListener(v -> {
            fontScale = fontScale >= 1.3f ? 0.9f : fontScale + 0.2f;
            prefs().edit().putFloat("fontScale", fontScale).apply();
            showDetail(article, scrollY);
        });
        topBar.addView(font);
        TextView share = tv("⤴", 22, INK, false);
        share.setPadding(dp(10), dp(4), dp(6), dp(4));
        share.setOnClickListener(v -> shareArticle(article));
        topBar.addView(share);
        root.addView(topBar);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BG);
        LinearLayout body = col();
        body.setPadding(dp(16), dp(8), dp(16), dp(32));

        TextView title = tv(article.optString("title"), 21, INK, true);
        title.setLineSpacing(0, 1.35f);
        body.addView(title);

        TextView date = tv(dateText(article), 12, GRAY, false);
        date.setPadding(0, dp(8), 0, dp(12));
        body.addView(date);

        // Source logo box + X / f / LINE circles.
        LinearLayout sourceRow = row();
        String source = article.optString("source");
        TextView sourceBox = tv(source.isEmpty() ? "Yahoo!ニュース" : source,
                13, Color.BLACK, true);
        sourceBox.setBackgroundColor(Color.WHITE);
        sourceBox.setPadding(dp(10), dp(7), dp(10), dp(7));
        sourceBox.setSingleLine(true);
        sourceBox.setEllipsize(android.text.TextUtils.TruncateAt.END);
        sourceRow.addView(sourceBox, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        sourceRow.addView(socialCircle("𝕏", Color.BLACK, Color.WHITE));
        sourceRow.addView(socialCircle("f",
                Color.rgb(24, 119, 242), Color.WHITE));
        sourceRow.addView(socialCircle("LINE",
                Color.rgb(6, 199, 85), Color.WHITE));
        body.addView(sourceRow);

        Bitmap bitmap = loadImage(article);
        if (bitmap != null) {
            ImageView image = new ImageView(this);
            image.setImageBitmap(bitmap);
            image.setAdjustViewBounds(true);
            image.setScaleType(ImageView.ScaleType.FIT_CENTER);
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT);
            params.topMargin = dp(14);
            body.addView(image, params);
            if (!source.isEmpty()) {
                TextView caption = tv(source, 12, BLUE, false);
                caption.setPadding(0, dp(6), 0, 0);
                body.addView(caption);
            }
        }

        TextView text = tv(article.optString("body").isEmpty()
                ? "本文を取得できませんでした。更新してみてください。"
                : article.optString("body"),
                16 * fontScale, INK, false);
        text.setLineSpacing(0, 1.65f);
        text.setPadding(0, dp(16), 0, dp(8));
        body.addView(text);

        String videoUrl = article.optString("videoUrl");
        if (!videoUrl.isEmpty()) {
            Button video = new Button(this);
            video.setText("▶ 動画を開く（オンライン）");
            video.setTextColor(INK);
            video.setBackground(outline(BORDER, 8));
            video.setOnClickListener(v -> openUrl(videoUrl));
            body.addView(video);
        }
        scroll.addView(body);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(commentPreviewBar(article));
        setContentView(root);
        if (scrollY > 0) {
            scroll.post(() -> scroll.scrollTo(0, scrollY));
        }
    }

    private TextView socialCircle(String label, int bg, int fg) {
        TextView circle = tv(label, label.length() > 1 ? 8 : 15, fg, true);
        circle.setGravity(Gravity.CENTER);
        GradientDrawable drawable = new GradientDrawable();
        drawable.setShape(GradientDrawable.OVAL);
        drawable.setColor(bg);
        circle.setBackground(drawable);
        LinearLayout.LayoutParams params =
                new LinearLayout.LayoutParams(dp(36), dp(36));
        params.leftMargin = dp(8);
        circle.setLayoutParams(params);
        circle.setOnClickListener(v -> shareArticle(currentArticle));
        return circle;
    }

    private void shareArticle(JSONObject article) {
        if (article == null) return;
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_TEXT, article.optString("title")
                + "\n" + article.optString("url"));
        try {
            startActivity(Intent.createChooser(intent, "共有"));
        } catch (Exception e) {
            Toast.makeText(this, "共有できませんでした",
                    Toast.LENGTH_SHORT).show();
        }
    }

    /** Bottom comment preview bar; tap opens the comments page. */
    private LinearLayout commentPreviewBar(JSONObject article) {
        LinearLayout bar = col();
        bar.setBackgroundColor(BG2);
        bar.setPadding(dp(14), dp(8), dp(14), dp(10));
        int total = commentTotal(article);
        TextView count = tv("💬" + NumberFormat.getInstance(Locale.JAPAN)
                .format(total), 14, BLUE, true);
        bar.addView(count);
        JSONArray comments = article.optJSONArray("comments");
        if (comments != null && comments.length() > 0) {
            JSONObject first = comments.optJSONObject(0);
            if (first != null) {
                LinearLayout preview = row();
                preview.setGravity(Gravity.TOP);
                preview.setPadding(0, dp(6), 0, 0);
                preview.addView(avatar());
                TextView text = tv(first.optString("text"), 13, INK, false);
                text.setMaxLines(3);
                text.setEllipsize(android.text.TextUtils.TruncateAt.END);
                text.setLineSpacing(0, 1.4f);
                LinearLayout.LayoutParams params = weight(1f);
                params.leftMargin = dp(10);
                preview.addView(text, params);
                bar.addView(preview);
            }
        } else {
            TextView none = tv(article.optBoolean("commentsDisabled", false)
                    ? "この記事はコメントを受け付けていません"
                    : "コメントを見る", 13, GRAY, false);
            none.setPadding(0, dp(4), 0, 0);
            bar.addView(none);
        }
        bar.setOnClickListener(v -> showComments(article));
        return bar;
    }

    private TextView avatar() {
        TextView avatar = tv("☺", 20, Color.rgb(46, 125, 50), false);
        avatar.setGravity(Gravity.CENTER);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(GREEN);
        avatar.setBackground(circle);
        avatar.setLayoutParams(new LinearLayout.LayoutParams(dp(36), dp(36)));
        return avatar;
    }

    // ---------- Comments page ----------

    private void showComments(JSONObject article) {
        screen = Screen.COMMENTS;
        currentArticle = article;
        LinearLayout root = col();
        root.setBackgroundColor(BG);

        LinearLayout topBar = row();
        topBar.setPadding(dp(8), dp(8), dp(12), dp(8));
        TextView back = tv("←", 24, INK, false);
        back.setPadding(dp(8), dp(4), dp(12), dp(4));
        back.setOnClickListener(v -> showDetail(article, 0));
        topBar.addView(back);
        TextView heading = tv("コメント一覧", 19, INK, true);
        heading.setGravity(Gravity.CENTER);
        topBar.addView(heading, weight(1f));
        TextView refresh = tv("⟳", 24, INK, false);
        refresh.setPadding(dp(8), dp(2), dp(6), dp(2));
        refresh.setOnClickListener(v -> fetchMore(article));
        topBar.addView(refresh);
        root.addView(topBar);
        root.addView(divider());

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BG);
        LinearLayout body = col();
        body.setPadding(dp(16), dp(14), dp(16), dp(24));

        TextView title = tv(article.optString("title"), 16, INK, true);
        title.setLineSpacing(0, 1.35f);
        body.addView(title);
        String source = article.optString("source");
        TextView meta = tv((source.isEmpty() ? "" : source + "  ")
                + dateText(article) + "配信", 12, GRAY, false);
        meta.setPadding(0, dp(6), 0, dp(12));
        body.addView(meta);

        Button backToArticle = new Button(this);
        backToArticle.setText("記事に戻る");
        backToArticle.setTextColor(BLUE);
        backToArticle.setTextSize(15);
        backToArticle.setBackground(outline(BLUE, 6));
        backToArticle.setOnClickListener(v -> showDetail(article, 0));
        body.addView(backToArticle, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(46)));

        int total = commentTotal(article);
        LinearLayout countRow = row();
        countRow.setPadding(0, dp(14), 0, dp(10));
        countRow.addView(tv("💬" + NumberFormat.getInstance(Locale.JAPAN)
                .format(total), 15, BLUE, true));
        countRow.addView(new View(this), weight(1f));
        TextView order = tv((commentsNewest ? "新着順" : "おすすめ順")
                + "  ▼", 14, INK, false);
        order.setPadding(dp(8), dp(4), dp(4), dp(4));
        order.setOnClickListener(v -> {
            commentsNewest = !commentsNewest;
            showComments(article);
        });
        countRow.addView(order);
        body.addView(countRow);
        body.addView(divider());

        List<JSONObject> comments = sortedComments(article);
        if (comments.isEmpty()) {
            TextView empty = tv("取得済みのコメントはありません。"
                    + "下のボタンで取得できます（オンライン）。",
                    14, GRAY, false);
            empty.setPadding(0, dp(18), 0, dp(18));
            body.addView(empty);
        } else {
            for (JSONObject comment : comments) {
                body.addView(commentRow(comment));
                body.addView(divider());
            }
        }

        int have = comments.size();
        TextView fetched = tv("取得済み " + have + "件"
                + (total > have ? " / 全" + NumberFormat
                        .getInstance(Locale.JAPAN).format(total) + "件" : ""),
                12, FAINT, false);
        fetched.setGravity(Gravity.CENTER);
        fetched.setPadding(0, dp(14), 0, dp(8));
        body.addView(fetched);

        boolean disabled = article.optBoolean("commentsDisabled", false);
        boolean exhausted = disabled || (have > 0
                && (article.optBoolean("commentsExhausted", false)
                    || (total > 0 && have >= total)));
        Button more = new Button(this);
        more.setText(fetchingComments ? "取得中…"
                : disabled ? "この記事はコメントを受け付けていません"
                : exhausted ? "コメントはすべて取得済みです"
                : "コメント追加取得");
        more.setTextColor(exhausted ? FAINT : BLUE);
        more.setTextSize(15);
        more.setBackground(outline(exhausted ? BORDER : BLUE, 24));
        more.setEnabled(!exhausted && !fetchingComments);
        more.setOnClickListener(v -> fetchMore(article));
        body.addView(more, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));

        scroll.addView(body);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(commentInputBar());
        setContentView(root);
    }

    private List<JSONObject> sortedComments(JSONObject article) {
        List<JSONObject> out = new ArrayList<>();
        JSONArray comments = article.optJSONArray("comments");
        if (comments == null) return out;
        for (int i = 0; i < comments.length(); i++) {
            JSONObject c = comments.optJSONObject(i);
            if (c != null) out.add(c);
        }
        if (commentsNewest) {
            // Cached order is おすすめ順; newest approximated by reversing
            // within equal-time groups is overkill — reverse overall.
            java.util.Collections.reverse(out);
        }
        return out;
    }

    private View commentRow(JSONObject comment) {
        LinearLayout row = col();
        row.setPadding(0, dp(14), 0, dp(12));

        LinearLayout head = row();
        head.addView(avatar());
        LinearLayout nameCol = col();
        LinearLayout nameLine = row();
        String name = comment.optString("name");
        TextView nameView = tv(name.isEmpty() ? "ユーザー" : name,
                14, INK, true);
        nameView.setSingleLine(true);
        nameView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        nameLine.addView(nameView, weight(1f));
        String time = comment.optString("time");
        if (!time.isEmpty()) {
            nameLine.addView(tv(time, 11, FAINT, false));
        }
        nameCol.addView(nameLine);
        LinearLayout.LayoutParams nameParams = weight(1f);
        nameParams.leftMargin = dp(10);
        head.addView(nameCol, nameParams);

        TextView follow = tv("👤⁺ フォロー", 12, INK, false);
        follow.setBackground(outline(BORDER, 16));
        follow.setPadding(dp(10), dp(5), dp(10), dp(5));
        follow.setOnClickListener(v -> follow.setText(
                follow.getText().toString().contains("中")
                        ? "👤⁺ フォロー" : "フォロー中"));
        LinearLayout.LayoutParams followParams = wrap();
        followParams.leftMargin = dp(8);
        head.addView(follow, followParams);
        TextView dots = tv("…", 18, GRAY, true);
        dots.setPadding(dp(8), 0, 0, 0);
        head.addView(dots);
        row.addView(head);

        String fullText = comment.optString("text");
        boolean longText = fullText.length() > 180;
        TextView body = tv(longText
                ? fullText.substring(0, 180) + "…" : fullText,
                15, INK, false);
        body.setLineSpacing(0, 1.5f);
        body.setPadding(dp(46), dp(8), 0, 0);
        row.addView(body);
        if (longText) {
            TextView more = tv("▼ もっと見る", 13, GRAY, false);
            more.setGravity(Gravity.CENTER);
            more.setPadding(0, dp(8), 0, 0);
            more.setOnClickListener(v -> {
                body.setText(fullText);
                more.setVisibility(View.GONE);
            });
            row.addView(more);
        }

        LinearLayout reactions = row();
        reactions.setPadding(0, dp(10), 0, 0);
        int reply = comment.optInt("reply", 0);
        TextView faces = tv("☺☺☺", 13, ORANGE, false);
        reactions.addView(faces);
        TextView replyView = tv(" 返信" + reply + "件", 13, BLUE, false);
        reactions.addView(replyView);
        reactions.addView(new View(this), weight(1f));
        reactions.addView(reactionGroup("☺", "共感した",
                comment.optInt("good", 0)));
        reactions.addView(reactionGroup("◎", "なるほど",
                comment.optInt("insight", 0)));
        reactions.addView(reactionGroup("☹", "うーん",
                comment.optInt("bad", 0)));
        row.addView(reactions);
        return row;
    }

    private LinearLayout reactionGroup(String icon, String label, int count) {
        LinearLayout group = row();
        TextView iconView = tv(icon, 18, GRAY, false);
        iconView.setGravity(Gravity.CENTER);
        iconView.setBackground(outline(BORDER, 16));
        group.addView(iconView, new LinearLayout.LayoutParams(dp(32), dp(32)));
        LinearLayout texts = col();
        texts.setPadding(dp(5), 0, dp(10), 0);
        texts.addView(tv(label, 10, GRAY, false));
        texts.addView(tv(NumberFormat.getInstance(Locale.JAPAN)
                .format(count), 13, INK, false));
        group.addView(texts);
        return group;
    }

    /** Bottom comment input (posting unsupported: offline viewer). */
    private LinearLayout commentInputBar() {
        LinearLayout bar = row();
        bar.setBackgroundColor(BG2);
        bar.setPadding(dp(12), dp(8), dp(12), dp(10));
        bar.addView(avatar());
        TextView input = tv("コメントを入力", 14, FAINT, false);
        input.setBackground(rounded(BG, 22));
        input.setPadding(dp(16), dp(11), dp(16), dp(11));
        LinearLayout.LayoutParams params = weight(1f);
        params.leftMargin = dp(10);
        bar.addView(input, params);
        bar.setOnClickListener(v -> Toast.makeText(this,
                "投稿は未対応です（閲覧・オフライン保存用）",
                Toast.LENGTH_SHORT).show());
        return bar;
    }

    private void fetchMore(JSONObject article) {
        if (fetchingComments) return;
        fetchingComments = true;
        showComments(article);
        executor.execute(() -> {
            String message;
            try {
                int added = NewsStore.fetchMoreComments(this, article);
                message = added > 0
                        ? "コメントを" + added + "件追加取得しました"
                        : "追加のコメントはありませんでした";
            } catch (Exception e) {
                message = "取得に失敗しました（オンラインで再試行してください）";
            }
            String resultMessage = message;
            runOnUiThread(() -> {
                fetchingComments = false;
                articles = NewsStore.load(this, selectedCategory);
                JSONObject updated = article;
                for (int i = 0; i < articles.length(); i++) {
                    JSONObject o = articles.optJSONObject(i);
                    if (o != null && article.optString("url")
                            .equals(o.optString("url"))) {
                        updated = o;
                        break;
                    }
                }
                if (screen == Screen.COMMENTS) showComments(updated);
                Toast.makeText(this, resultMessage, Toast.LENGTH_SHORT)
                        .show();
            });
        });
    }

    private void openUrl(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception e) {
            Toast.makeText(this, "開けませんでした", Toast.LENGTH_SHORT).show();
        }
    }

    private void refresh() {
        if (refreshing) return;
        refreshing = true;
        String category = selectedCategory;
        if (screen == Screen.LIST) refreshList();
        fetchWeatherIfStale();
        executor.execute(() -> {
            String message;
            try {
                int count = NewsStore.refresh(this, category);
                message = category + " " + count + "件を取得しました";
            } catch (Exception e) {
                message = "取得に失敗しました（オフライン表示中）";
            }
            String resultMessage = message;
            runOnUiThread(() -> {
                refreshing = false;
                articles = NewsStore.load(this, selectedCategory);
                if (screen == Screen.LIST) refreshList();
                Toast.makeText(this, resultMessage, Toast.LENGTH_SHORT)
                        .show();
            });
        });
    }

    /** Back: comments -> article -> list; on the top screen, exit. */
    @Override
    public void onBackPressed() {
        if (screen == Screen.COMMENTS && currentArticle != null) {
            showDetail(currentArticle, 0);
        } else if (screen == Screen.DETAIL) {
            showList();
            refreshList();
        } else {
            finish();
        }
    }
}
