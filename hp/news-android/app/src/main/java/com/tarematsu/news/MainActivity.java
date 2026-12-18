package com.tarematsu.news;

import android.app.Activity;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Intent;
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
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.AbsListView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Offline Yahoo!ニュース viewer with an original-like look: white list,
 * red accent, category tabs, comment counts, and a comment section with
 * on-demand extra fetching. No "original article" button by design.
 */
public class MainActivity extends Activity {
    private static final int JOB_ID = 4201;
    private static final long AUTO_REFRESH_AGE_MS = 3L * 60 * 60 * 1000;

    // Yahoo!ニュース-like palette.
    private static final int RED = Color.rgb(255, 0, 51);
    private static final int INK = Color.rgb(26, 26, 26);
    private static final int GRAY = Color.rgb(102, 102, 102);
    private static final int FAINT = Color.rgb(153, 153, 153);
    private static final int BORDER = Color.rgb(229, 229, 229);
    private static final int BG_GRAY = Color.rgb(245, 245, 245);
    private static final int BLUE = Color.rgb(0, 102, 204);
    private static final String[] CATEGORIES = {
        "主要", "国内", "国際", "経済", "エンタメ", "スポーツ",
        "IT", "科学", "ライフ", "地域",
    };
    private static final int[] AVATAR_COLORS = {
        Color.rgb(255, 193, 7), Color.rgb(33, 150, 243),
        Color.rgb(76, 175, 80), Color.rgb(244, 67, 54),
        Color.rgb(255, 152, 0), Color.rgb(156, 39, 176),
        Color.rgb(0, 188, 212), Color.rgb(121, 85, 72),
    };

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private JSONArray articles = new JSONArray();
    private ListView listView;
    private TextView statusView;
    private boolean refreshing;
    private boolean inDetail;
    private boolean fetchingComments;
    private String selectedCategory = NewsStore.DEFAULT_CATEGORY;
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
        getWindow().setStatusBarColor(Color.WHITE);
        schedulePeriodicRefresh();
        AppUpdater.checkOnLaunch(this);
        showList();
        articles = NewsStore.load(this, selectedCategory);
        refreshList();
        if (System.currentTimeMillis()
                - NewsStore.lastFetch(this, selectedCategory)
                > AUTO_REFRESH_AGE_MS) {
            refresh();
        }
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

    // ---------- List ----------

    private void showList() {
        inDetail = false;
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        root.addView(header(true));
        root.addView(categoryTabs());

        statusView = new TextView(this);
        statusView.setTextColor(GRAY);
        statusView.setTextSize(11);
        statusView.setBackgroundColor(BG_GRAY);
        statusView.setPadding(dp(16), dp(6), dp(16), dp(6));
        statusView.setSingleLine(true);
        statusView.setEllipsize(android.text.TextUtils.TruncateAt.END);
        root.addView(statusView);

        listView = new ListView(this);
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
                // Near the bottom: reveal the next chunk of cached
                // articles below, endlessly until the 30-day cache ends.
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
        setContentView(root);
    }

    /** White header: red "Yahoo!" + black "ニュース", refresh on the right. */
    private LinearLayout header(boolean withRefresh) {
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(16), dp(10), dp(8), dp(10));

        TextView logo = new TextView(this);
        android.text.SpannableString text =
                new android.text.SpannableString("Yahoo!ニュース");
        text.setSpan(new android.text.style.ForegroundColorSpan(RED),
                0, 6, 0);
        text.setSpan(new android.text.style.ForegroundColorSpan(INK),
                6, text.length(), 0);
        logo.setText(text);
        logo.setTextSize(21);
        logo.setTypeface(Typeface.DEFAULT_BOLD);
        header.addView(logo, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        if (withRefresh) {
            TextView refresh = new TextView(this);
            refresh.setText("⟳ 更新");
            refresh.setTextColor(BLUE);
            refresh.setTextSize(14);
            refresh.setPadding(dp(12), dp(8), dp(12), dp(8));
            refresh.setOnClickListener(v -> refresh());
            header.addView(refresh);
        }
        return header;
    }

    /** Category tab row; tapping fetches/caches that category. */
    private HorizontalScrollView categoryTabs() {
        LinearLayout tabs = new LinearLayout(this);
        tabs.setOrientation(LinearLayout.HORIZONTAL);
        for (String category : CATEGORIES) {
            boolean selected = category.equals(selectedCategory);
            LinearLayout tab = new LinearLayout(this);
            tab.setOrientation(LinearLayout.VERTICAL);
            tab.setGravity(Gravity.CENTER_HORIZONTAL);
            TextView label = new TextView(this);
            label.setText(category);
            label.setTextSize(14);
            label.setTextColor(selected ? RED : INK);
            if (selected) label.setTypeface(Typeface.DEFAULT_BOLD);
            label.setPadding(dp(14), dp(8), dp(14), dp(6));
            tab.addView(label);
            View underline = new View(this);
            underline.setBackgroundColor(selected ? RED : BORDER);
            tab.addView(underline, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, dp(selected ? 3 : 1)));
            if (!selected) {
                tab.setOnClickListener(v -> selectCategory(category));
            }
            tabs.addView(tab);
        }
        HorizontalScrollView scroll = new HorizontalScrollView(this);
        scroll.setHorizontalScrollBarEnabled(false);
        scroll.addView(tabs);
        return scroll;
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

    private View articleRow(JSONObject article) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(dp(16), dp(12), dp(16), dp(12));
        row.setBackgroundColor(Color.WHITE);
        if (article == null) return row;

        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);

        TextView title = new TextView(this);
        title.setText(article.optString("title"));
        title.setTextColor(INK);
        title.setTextSize(16);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setLineSpacing(0, 1.25f);
        texts.addView(title);

        LinearLayout meta = new LinearLayout(this);
        meta.setOrientation(LinearLayout.HORIZONTAL);
        meta.setGravity(Gravity.CENTER_VERTICAL);
        meta.setPadding(0, dp(6), 0, 0);
        if (isNew(article)) {
            TextView newLabel = new TextView(this);
            newLabel.setText("NEW");
            newLabel.setTextColor(Color.WHITE);
            newLabel.setTextSize(10);
            newLabel.setTypeface(Typeface.DEFAULT_BOLD);
            newLabel.setBackground(rounded(RED, dp(3)));
            newLabel.setPadding(dp(4), dp(1), dp(4), dp(1));
            meta.addView(newLabel);
            meta.addView(spacer(dp(6)));
        }
        TextView source = new TextView(this);
        source.setText(metaText(article));
        source.setTextColor(GRAY);
        source.setTextSize(12);
        source.setSingleLine(true);
        source.setEllipsize(android.text.TextUtils.TruncateAt.END);
        meta.addView(source, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        meta.addView(spacer(dp(10)));
        meta.addView(commentCountView(article, 12),
                new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT));
        texts.addView(meta);

        row.addView(texts, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        Bitmap bitmap = loadImage(article);
        if (bitmap != null) {
            ImageView thumb = new ImageView(this);
            thumb.setScaleType(ImageView.ScaleType.CENTER_CROP);
            thumb.setImageBitmap(bitmap);
            LinearLayout.LayoutParams params =
                    new LinearLayout.LayoutParams(dp(104), dp(78));
            params.leftMargin = dp(12);
            row.addView(thumb, params);
        }
        return row;
    }

    private boolean isNew(JSONObject article) {
        long pub = article.optLong("pubEpoch", 0);
        return pub > 0
                && System.currentTimeMillis() - pub < 3L * 60 * 60 * 1000;
    }

    private String metaText(JSONObject article) {
        StringBuilder sb = new StringBuilder();
        String source = article.optString("source");
        if (!source.isEmpty()) sb.append(source).append(" ");
        long pub = article.optLong("pubEpoch", 0);
        if (pub > 0) {
            sb.append(new SimpleDateFormat("M/d HH:mm", Locale.JAPAN)
                    .format(new Date(pub)));
        }
        return sb.toString().trim();
    }

    /** Original-style comment count: speech bubble + number. */
    private TextView commentCountView(JSONObject article, float sizeSp) {
        TextView view = new TextView(this);
        int count = article.optInt("commentCount", 0);
        JSONArray comments = article.optJSONArray("comments");
        if (count == 0 && comments != null) count = comments.length();
        view.setText("💬 " + NumberFormat.getInstance(Locale.JAPAN)
                .format(count));
        view.setTextColor(count > 0 ? GRAY : FAINT);
        view.setTextSize(sizeSp);
        // Never wrap digit-by-digit when the row gets tight.
        view.setSingleLine(true);
        view.setEllipsize(null);
        return view;
    }

    private View spacer(int width) {
        View view = new View(this);
        view.setLayoutParams(new LinearLayout.LayoutParams(width, 1));
        return view;
    }

    private GradientDrawable rounded(int color, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(radius);
        return drawable;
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

    // ---------- Detail ----------

    private void showDetail(JSONObject article, int scrollY) {
        inDetail = true;
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);

        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(dp(8), dp(6), dp(16), dp(6));
        TextView back = new TextView(this);
        back.setText("＜ 一覧");
        back.setTextColor(BLUE);
        back.setTextSize(15);
        back.setPadding(dp(8), dp(8), dp(8), dp(8));
        back.setOnClickListener(v -> {
            showList();
            refreshList();
        });
        topBar.addView(back);
        TextView logo = new TextView(this);
        android.text.SpannableString logoText =
                new android.text.SpannableString("Yahoo!ニュース");
        logoText.setSpan(new android.text.style.ForegroundColorSpan(RED),
                0, 6, 0);
        logoText.setSpan(new android.text.style.ForegroundColorSpan(INK),
                6, logoText.length(), 0);
        logo.setText(logoText);
        logo.setTextSize(17);
        logo.setTypeface(Typeface.DEFAULT_BOLD);
        topBar.addView(logo);
        root.addView(topBar);
        root.addView(divider(1, BORDER));

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.WHITE);
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(16), dp(14), dp(16), dp(40));

        TextView title = new TextView(this);
        title.setText(article.optString("title"));
        title.setTextColor(INK);
        title.setTextSize(22);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setLineSpacing(0, 1.3f);
        body.addView(title);

        LinearLayout meta = new LinearLayout(this);
        meta.setOrientation(LinearLayout.HORIZONTAL);
        meta.setGravity(Gravity.CENTER_VERTICAL);
        meta.setPadding(0, dp(10), 0, dp(12));
        TextView source = new TextView(this);
        String metaLine = metaText(article);
        source.setText(metaLine.isEmpty() ? "" : metaLine + "配信");
        source.setTextColor(GRAY);
        source.setTextSize(12);
        meta.addView(source, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView pill = commentCountView(article, 13);
        pill.setBackground(rounded(BG_GRAY, dp(12)));
        pill.setPadding(dp(10), dp(4), dp(10), dp(4));
        meta.addView(pill);
        body.addView(meta);

        Bitmap bitmap = loadImage(article);
        if (bitmap != null) {
            ImageView image = new ImageView(this);
            image.setImageBitmap(bitmap);
            image.setAdjustViewBounds(true);
            image.setScaleType(ImageView.ScaleType.FIT_CENTER);
            body.addView(image);
        }

        TextView text = new TextView(this);
        String articleBody = article.optString("body");
        text.setText(articleBody.isEmpty()
                ? "本文を取得できませんでした。更新してみてください。"
                : articleBody);
        text.setTextColor(INK);
        text.setTextSize(16);
        text.setLineSpacing(0, 1.6f);
        text.setPadding(0, dp(16), 0, dp(8));
        body.addView(text);

        String videoUrl = article.optString("videoUrl");
        if (!videoUrl.isEmpty()) {
            Button video = new Button(this);
            video.setText("▶ 動画を開く（オンライン）");
            video.setOnClickListener(v -> openUrl(videoUrl));
            body.addView(video);
        }

        body.addView(commentSection(article, scroll));
        scroll.addView(body);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        if (scrollY > 0) {
            scroll.post(() -> scroll.scrollTo(0, scrollY));
        }
    }

    private View divider(int heightDp, int color) {
        View view = new View(this);
        view.setBackgroundColor(color);
        view.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(heightDp)));
        return view;
    }

    /** Comment section at the article bottom, original-style. */
    private LinearLayout commentSection(JSONObject article, ScrollView scroll) {
        LinearLayout section = new LinearLayout(this);
        section.setOrientation(LinearLayout.VERTICAL);
        section.setPadding(0, dp(20), 0, 0);

        View thick = divider(8, BG_GRAY);
        LinearLayout.LayoutParams thickParams =
                (LinearLayout.LayoutParams) thick.getLayoutParams();
        thickParams.leftMargin = -dp(16);
        thickParams.rightMargin = -dp(16);
        section.addView(thick);

        JSONArray comments = article.optJSONArray("comments");
        int have = comments == null ? 0 : comments.length();
        int total = article.optInt("commentCount", 0);
        if (total < have) total = have;

        LinearLayout heading = new LinearLayout(this);
        heading.setOrientation(LinearLayout.HORIZONTAL);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setPadding(0, dp(14), 0, dp(4));
        TextView headingText = new TextView(this);
        headingText.setText("コメント");
        headingText.setTextColor(INK);
        headingText.setTextSize(18);
        headingText.setTypeface(Typeface.DEFAULT_BOLD);
        heading.addView(headingText);
        TextView countText = new TextView(this);
        countText.setText("  " + NumberFormat.getInstance(Locale.JAPAN)
                .format(total) + "件");
        countText.setTextColor(RED);
        countText.setTextSize(15);
        countText.setTypeface(Typeface.DEFAULT_BOLD);
        heading.addView(countText);
        section.addView(heading);

        LinearLayout orderTabs = new LinearLayout(this);
        orderTabs.setOrientation(LinearLayout.HORIZONTAL);
        orderTabs.setPadding(0, dp(6), 0, dp(6));
        orderTabs.addView(orderTab("おすすめ順", true));
        orderTabs.addView(orderTab("新着順", false));
        section.addView(orderTabs);
        section.addView(divider(1, BORDER));

        if (have == 0) {
            TextView empty = new TextView(this);
            empty.setText("取得済みのコメントはありません。"
                    + "下のボタンで取得できます（オンライン）。");
            empty.setTextColor(GRAY);
            empty.setTextSize(14);
            empty.setPadding(0, dp(16), 0, dp(16));
            section.addView(empty);
        } else {
            for (int i = 0; i < have; i++) {
                Object value = comments.opt(i);
                JSONObject comment = value instanceof JSONObject
                        ? (JSONObject) value : null;
                String text = comment != null
                        ? comment.optString("text") : String.valueOf(value);
                section.addView(commentRow(comment, text));
                section.addView(divider(1, BORDER));
            }
        }

        TextView fetched = new TextView(this);
        fetched.setText("取得済み " + have + "件"
                + (total > have ? " / 全" + NumberFormat
                        .getInstance(Locale.JAPAN).format(total) + "件" : ""));
        fetched.setTextColor(FAINT);
        fetched.setTextSize(12);
        fetched.setGravity(Gravity.CENTER);
        fetched.setPadding(0, dp(14), 0, dp(8));
        section.addView(fetched);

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
        GradientDrawable border = new GradientDrawable();
        border.setColor(Color.WHITE);
        border.setStroke(dp(1), exhausted ? BORDER : BLUE);
        border.setCornerRadius(dp(24));
        more.setBackground(border);
        more.setEnabled(!exhausted && !fetchingComments);
        more.setOnClickListener(v -> fetchMore(article, scroll));
        section.addView(more, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));
        return section;
    }

    private LinearLayout orderTab(String label, boolean selected) {
        LinearLayout tab = new LinearLayout(this);
        tab.setOrientation(LinearLayout.VERTICAL);
        tab.setGravity(Gravity.CENTER_HORIZONTAL);
        TextView text = new TextView(this);
        text.setText(label);
        text.setTextSize(14);
        text.setTextColor(selected ? RED : GRAY);
        if (selected) text.setTypeface(Typeface.DEFAULT_BOLD);
        text.setPadding(dp(12), dp(4), dp(12), dp(4));
        tab.addView(text);
        View underline = new View(this);
        underline.setBackgroundColor(selected ? RED : Color.TRANSPARENT);
        tab.addView(underline, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(2)));
        return tab;
    }

    private View commentRow(JSONObject comment, String text) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(0, dp(12), 0, dp(12));

        String name = comment == null ? "" : comment.optString("name");
        TextView avatar = new TextView(this);
        avatar.setText(name.isEmpty() ? "?" : name.substring(0, 1));
        avatar.setTextColor(Color.WHITE);
        avatar.setTextSize(14);
        avatar.setTypeface(Typeface.DEFAULT_BOLD);
        avatar.setGravity(Gravity.CENTER);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(AVATAR_COLORS[
                Math.abs(name.hashCode()) % AVATAR_COLORS.length]);
        avatar.setBackground(circle);
        row.addView(avatar, new LinearLayout.LayoutParams(dp(36), dp(36)));

        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(dp(10), 0, 0, 0);

        LinearLayout nameLine = new LinearLayout(this);
        nameLine.setOrientation(LinearLayout.HORIZONTAL);
        TextView nameView = new TextView(this);
        nameView.setText(name.isEmpty() ? "ユーザー" : name);
        nameView.setTextColor(INK);
        nameView.setTextSize(13);
        nameView.setTypeface(Typeface.DEFAULT_BOLD);
        nameLine.addView(nameView);
        String time = comment == null ? "" : comment.optString("time");
        if (!time.isEmpty()) {
            TextView timeView = new TextView(this);
            timeView.setText("  " + time);
            timeView.setTextColor(FAINT);
            timeView.setTextSize(11);
            nameLine.addView(timeView);
        }
        texts.addView(nameLine);

        TextView body = new TextView(this);
        body.setText(text);
        body.setTextColor(INK);
        body.setTextSize(14);
        body.setLineSpacing(0, 1.45f);
        body.setPadding(0, dp(4), 0, 0);
        texts.addView(body);

        if (comment != null) {
            int good = comment.optInt("good", 0);
            int bad = comment.optInt("bad", 0);
            int reply = comment.optInt("reply", 0);
            if (good > 0 || bad > 0 || reply > 0) {
                TextView reactions = new TextView(this);
                StringBuilder sb = new StringBuilder();
                if (good > 0) sb.append("👍 ").append(good).append("   ");
                if (bad > 0) sb.append("👎 ").append(bad).append("   ");
                if (reply > 0) sb.append("返信 ").append(reply);
                reactions.setText(sb.toString().trim());
                reactions.setTextColor(GRAY);
                reactions.setTextSize(12);
                reactions.setPadding(0, dp(6), 0, 0);
                texts.addView(reactions);
            }
        }

        row.addView(texts, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        return row;
    }

    private void fetchMore(JSONObject article, ScrollView scroll) {
        if (fetchingComments) return;
        fetchingComments = true;
        int scrollY = scroll.getScrollY();
        showDetail(article, scrollY);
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
                if (inDetail) showDetail(updated, scrollY);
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
        if (!inDetail) refreshList();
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
                if (!inDetail) refreshList();
                Toast.makeText(this, resultMessage, Toast.LENGTH_SHORT)
                        .show();
            });
        });
    }

    /** Back: detail -> list; on the top (list) screen, exit the app. */
    @Override
    public void onBackPressed() {
        if (inDetail) {
            showList();
            refreshList();
        } else {
            finish();
        }
    }
}
