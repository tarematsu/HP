package com.tarematsu.news;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Periodic (30 min, unmetered/trusted-Wi-Fi only) background refresh.
 * Each run refreshes the stalest few categories (never opened
 * ones included), staggered so every category of every source
 * -- ニュース services, 天気, 株価, 資産 / 使った額 /
 * 支払い管理, メール -- is covered within the sync cycle
 * selected in settings (同期リズム, default 3h, off cancels
 * this job) without a burst. See NewsStore.backgroundBatchSize.
 * The カクヨム 直近更新 / 閲覧履歴 account lists and ランキング
 * ride this job but refresh only once a day. A one-off
 * catch-up job (same
 * service) runs right after the rhythm is shortened. The
 * 15-min mail poll and the one-off mail IDLE revival job
 * also run here (see mailJobTick). */
public class RefreshJobService extends JobService {
    private volatile Thread worker;
    private volatile Thread mailWorker;
    private static boolean isMailJob(int jobId) {
        return jobId == MainActivity.MAIL_JOB_ID
                || jobId == MainActivity.MAIL_REVIVE_JOB_ID;
    }

    /**
     * One mail-job tick: while IMAP IDLE is healthy do
     * nothing (it pushes new mail within seconds). When it
     * is not -- process killed by LMK/MIUI with the sticky
     * restart delayed or suppressed, idle thread dead, or
     * simply reconnecting -- first re-attempt the IDLE
     * service start, then poll once so mail is covered even
     * if the background start is refused. start() is
     * idempotent: onStartCommand only spawns the idle thread
     * when none is alive, so a service that is merely in
     * reconnect backoff never gets a second connection.
     */
    static void mailJobTick(boolean idleHealthy,
            Runnable reviveIdle, Runnable poll) {
        if (idleHealthy) return;
        reviveIdle.run();
        poll.run();
    }

    /** Felis inbox cover for the same tick: only when the
     *  resident service is dead (its long-poll would race
     *  this check on lastSeq and double-deliver). */
    static void felisJobTick(boolean serviceRunning,
            Runnable check) {
        if (!serviceRunning) check.run();
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        if (isMailJob(params.getJobId())) {
            // Mail notification poll (15 min, any network)
            // and the one-off IDLE revival job share this
            // path; both are no-ops while IDLE is healthy.
            mailWorker = new Thread(() -> {
                try {
                    mailJobTick(GmailImap.idleHealthy(),
                            () -> MailIdleService.start(this),
                            () -> MailNotifier.check(this));
                    felisJobTick(MailIdleService.isRunning(),
                            () -> FelisInbox.checkOnce(this));
                } finally {
                    jobFinished(params, false);
                }
            });
            mailWorker.start();
            return true;
        }
        if (!TrustedWifi.isAutoSyncNetwork(this)) {
            // The job constraint is any unmetered network,
            // but with a trusted-Wi-Fi list registered,
            // public Wi-Fi counts as mobile data: skip
            // this run (the periodic job fires again in
            // its next window, e.g. back on home Wi-Fi).
            return false;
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
                // Bulk sync defers while a private viewing
                // session is open: its traffic is excluded
                // from the settings figure, and a large
                // fetch inside the window would be excluded
                // with it. The next periodic window retries.
                if (NewsStore.privateTrafficSessionOpen(this)) {
                    return;
                }
                int done = NewsStore.refreshStale(this,
                        NewsStore.backgroundMinAgeMs(cycleMs),
                        NewsStore.backgroundBatchSize(cycleMs));
                // Sleep judgment material rides this existing
                // sync wakeup too (throttled/hash-skipped), so
                // it lands before the 21:48 judgment even when
                // the sleep category was not in this batch.
                if (!NewsStore.backgroundCancelled) {
                    NewsStore.uploadSleepMaterialIfDue(
                            this, false);
                }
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
        if (isMailJob(params.getJobId())) {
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
