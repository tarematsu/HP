package com.tarematsu.news;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Periodic (30 min, unmetered/Wi-Fi only) background refresh.
 * Each run refreshes the stalest few categories (5.5h+ old, never
 * opened ones included), staggered so every category of every
 * source is covered within the 6h auto-refresh cycle without a
 * burst. See NewsStore.backgroundBatchSize. */
public class RefreshJobService extends JobService {
    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            boolean reschedule = false;
            try {
                int done = NewsStore.refreshStale(this,
                        NewsStore.BACKGROUND_MIN_AGE_MS,
                        NewsStore.backgroundBatchSize());
                // Due categories existed but every attempt failed:
                // ask JobScheduler to retry with backoff instead of
                // waiting for the next 30 min period. (Nothing due
                // returns -1 and does not reschedule.)
                reschedule = done == 0;
            } catch (Exception ignored) {
                reschedule = true;
            }
            jobFinished(params, reschedule);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}
