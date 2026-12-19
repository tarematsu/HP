package com.tarematsu.news;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Periodic (30 min, unmetered/Wi-Fi only) background refresh.
 * Each run refreshes the stalest few categories (never opened
 * ones included), staggered so every category of every source
 * -- ニュース services, 天気, 株価, 資産 / 使った額 /
 * 支払い管理, メール -- is covered within the sync cycle
 * selected in settings (同期リズム, default 3h, off cancels
 * this job) without a burst. See NewsStore.backgroundBatchSize.
 * The カクヨム 直近更新 / 閲覧履歴 account lists and ランキング
 * ride this job but refresh only once a day. A one-off
 * catch-up job (same
 * service) runs right after the rhythm is shortened. Mail
 * IDLE realtime and its poll fallback are separate. */
public class RefreshJobService extends JobService {
    private volatile Thread worker;
    private volatile Thread mailWorker;
    @Override
    public boolean onStartJob(JobParameters params) {
        if (params.getJobId() == MainActivity.MAIL_JOB_ID) {
            // Mail notification poll (15 min, any network).
            // Skipped while IMAP IDLE is healthy: IDLE pushes
            // new mail within seconds, so the poll is only a
            // fallback for a dead/absent IDLE connection.
            mailWorker = new Thread(() -> {
                try {
                    if (!GmailImap.idleHealthy()) {
                        MailNotifier.check(this);
                    }
                } finally {
                    jobFinished(params, false);
                }
            });
            mailWorker.start();
            return true;
        }
        long cycleMs = NewsStore.syncCycleMs(this);
        if (cycleMs <= 0) {
            // 同期リズム off (a stale pending job can outlive
            // the setting change): do not sync at all.
            return false;
        }
        NewsStore.backgroundCancelled = false;
        worker = new Thread(() -> {
            boolean reschedule = false;
            try {
                int done = NewsStore.refreshStale(this,
                        NewsStore.backgroundMinAgeMs(cycleMs),
                        NewsStore.backgroundBatchSize(cycleMs));
                // カクヨム直近更新 / 閲覧履歴 / ランキング ride
                // this job but are due only once a day,
                // cache kept on failure (see KakuyomuViewer).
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
        if (params.getJobId() == MainActivity.MAIL_JOB_ID) {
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
