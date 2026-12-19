package com.tarematsu.news;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Periodic (30 min, unmetered/Wi-Fi only) background refresh.
 * Each run refreshes the stalest few categories (5.5h+ old, never
 * opened ones included), staggered so every category of every
 * source is covered within the 6h auto-refresh cycle without a
 * burst. See NewsStore.backgroundBatchSize. The カクヨム
 * 直近更新 / 閲覧履歴 account lists refresh on the same cycle. */
public class RefreshJobService extends JobService {
    private volatile Thread worker;
    private volatile Thread mailWorker;
    @Override
    public boolean onStartJob(JobParameters params) {
        if (params.getJobId() == 4202) {
            // Mail notification poll (15 min, any network).
            mailWorker = new Thread(() -> {
                try {
                    MailNotifier.check(this);
                } finally {
                    jobFinished(params, false);
                }
            });
            mailWorker.start();
            return true;
        }
        NewsStore.backgroundCancelled = false;
        worker = new Thread(() -> {
            boolean reschedule = false;
            try {
                int done = NewsStore.refreshStale(this,
                        NewsStore.BACKGROUND_MIN_AGE_MS,
                        NewsStore.backgroundBatchSize());
                // カクヨム直近更新 / 閲覧履歴 ride the same
                // rotation: due on the same 5.5h/6h terms,
                // login cookie required, cache kept on
                // failure (see KakuyomuViewer).
                if (!NewsStore.backgroundCancelled) {
                    KakuyomuViewer.refreshStaleAccountCache(this);
                }
                // Due categories existed but every attempt failed:
                // ask JobScheduler to retry with backoff instead of
                // waiting for the next 30 min period. (Nothing due
                // returns -1 and does not reschedule.)
                reschedule = done == 0;
            } catch (Throwable ignored) {
                reschedule = true;
            } finally {
                jobFinished(params, reschedule);
            }
        });
        worker.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        if (params.getJobId() == 4202) {
            Thread thread = mailWorker;
            if (thread != null) thread.interrupt();
            return true;
        }
        // Constraints lost (Wi-Fi gone): stop fetching instead
        // of continuing on metered data.
        NewsStore.backgroundCancelled = true;
        Thread thread = worker;
        if (thread != null) thread.interrupt();
        return true;
    }
}
