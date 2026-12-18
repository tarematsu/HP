package com.tarematsu.news;

import android.app.Activity;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Offline Yahoo!ニュース viewer: cached list + detail, manual/periodic refresh. */
public class MainActivity extends Activity {
    private static final int JOB_ID = 4201;
    private static final long AUTO_REFRESH_AGE_MS = 3L * 60 * 60 * 1000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private JSONArray articles = new JSONArray();
    private ListView listView;
    private TextView statusView;
    private LinearLayout root;
    private boolean refreshing;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        schedulePeriodicRefresh();
        showList();
        articles = NewsStore.load(this);
        refreshList();
        if (System.currentTimeMillis() - NewsStore.lastFetch(this)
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

    private void showList() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(18, 18, 20));

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(24, 16, 24, 16);
        TextView title = new TextView(this);
        title.setText("ニュース");
        title.setTextColor(Color.WHITE);
        title.setTextSize(20);
        header.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        Button refreshButton = new Button(this);
        refreshButton.setText("更新");
        refreshButton.setOnClickListener(v -> refresh());
        header.addView(refreshButton);
        root.addView(header);

        statusView = new TextView(this);
        statusView.setTextColor(Color.rgb(170, 170, 175));
        statusView.setTextSize(12);
        statusView.setPadding(24, 0, 24, 12);
        root.addView(statusView);

        listView = new ListView(this);
        listView.setDividerHeight(1);
        listView.setOnItemClickListener((parent, view, position, id) -> {
            JSONObject article = articles.optJSONObject(position);
            if (article != null) showDetail(article);
        });
        root.addView(listView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
    }

    private void refreshList() {
        long fetched = NewsStore.lastFetch(this);
        String when = fetched == 0 ? "未取得"
                : new SimpleDateFormat("M/d HH:mm", Locale.JAPAN)
                        .format(new Date(fetched));
        statusView.setText(articles.length() + "件 ・ 最終更新 " + when
                + (refreshing ? " ・ 更新中…" : " ・ オフライン閲覧可"));
        listView.setAdapter(new BaseAdapter() {
            @Override public int getCount() { return articles.length(); }
            @Override public Object getItem(int i) {
                return articles.optJSONObject(i);
            }
            @Override public long getItemId(int i) { return i; }
            @Override public View getView(int i, View convert, ViewGroup parent) {
                JSONObject article = articles.optJSONObject(i);
                LinearLayout row = new LinearLayout(MainActivity.this);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setPadding(24, 16, 24, 16);
                ImageView thumb = new ImageView(MainActivity.this);
                thumb.setScaleType(ImageView.ScaleType.CENTER_CROP);
                Bitmap bitmap = loadImage(article);
                if (bitmap != null) thumb.setImageBitmap(bitmap);
                row.addView(thumb, new LinearLayout.LayoutParams(220, 150));
                TextView text = new TextView(MainActivity.this);
                text.setText(article == null ? "" : article.optString("title"));
                text.setTextColor(Color.WHITE);
                text.setTextSize(15);
                text.setPadding(20, 0, 0, 0);
                row.addView(text, new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
                return row;
            }
        });
    }

    private Bitmap loadImage(JSONObject article) {
        if (article == null) return null;
        String name = article.optString("image");
        if (name.isEmpty()) return null;
        File file = NewsStore.imageFile(this, name);
        if (!file.exists()) return null;
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = 2;
        return BitmapFactory.decodeFile(file.getAbsolutePath(), options);
    }

    private void showDetail(JSONObject article) {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.rgb(18, 18, 20));
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(32, 24, 32, 48);

        Button back = new Button(this);
        back.setText("← 一覧へ");
        back.setOnClickListener(v -> {
            showList();
            refreshList();
        });
        body.addView(back);

        TextView title = new TextView(this);
        title.setText(article.optString("title"));
        title.setTextColor(Color.WHITE);
        title.setTextSize(20);
        title.setPadding(0, 24, 0, 16);
        body.addView(title);

        Bitmap bitmap = loadImage(article);
        if (bitmap != null) {
            ImageView image = new ImageView(this);
            image.setImageBitmap(bitmap);
            image.setAdjustViewBounds(true);
            body.addView(image);
        }

        TextView text = new TextView(this);
        String articleBody = article.optString("body");
        text.setText(articleBody.isEmpty()
                ? "本文を取得できませんでした。更新するか、元記事を開いてください。"
                : articleBody);
        text.setTextColor(Color.rgb(230, 230, 235));
        text.setTextSize(16);
        text.setLineSpacing(0, 1.4f);
        text.setPadding(0, 24, 0, 24);
        body.addView(text);

        JSONArray comments = article.optJSONArray("comments");
        if (comments != null && comments.length() > 0) {
            TextView heading = new TextView(this);
            heading.setText("コメント（取得分）");
            heading.setTextColor(Color.WHITE);
            heading.setTextSize(17);
            body.addView(heading);
            for (int i = 0; i < comments.length(); i++) {
                TextView comment = new TextView(this);
                comment.setText("・" + comments.optString(i));
                comment.setTextColor(Color.rgb(200, 200, 205));
                comment.setTextSize(14);
                comment.setPadding(0, 12, 0, 0);
                body.addView(comment);
            }
        }

        String videoUrl = article.optString("videoUrl");
        if (!videoUrl.isEmpty()) {
            Button video = new Button(this);
            video.setText("動画を開く（オンライン）");
            video.setOnClickListener(v -> openUrl(videoUrl));
            body.addView(video);
        }
        Button original = new Button(this);
        original.setText("元記事・コメントを開く（オンライン）");
        original.setOnClickListener(v -> openUrl(article.optString("url")));
        body.addView(original);

        scroll.addView(body);
        setContentView(scroll);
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
        refreshList();
        executor.execute(() -> {
            String message;
            try {
                int count = NewsStore.refresh(this);
                message = count + "件を取得しました";
            } catch (Exception e) {
                message = "取得に失敗しました（オフライン表示中）";
            }
            String resultMessage = message;
            runOnUiThread(() -> {
                refreshing = false;
                articles = NewsStore.load(this);
                if (listView != null && listView.getParent() != null) {
                    refreshList();
                }
                Toast.makeText(this, resultMessage, Toast.LENGTH_SHORT).show();
            });
        });
    }

    @Override
    public void onBackPressed() {
        if (listView == null || listView.getParent() == null) {
            showList();
            refreshList();
        } else {
            super.onBackPressed();
        }
    }
}
