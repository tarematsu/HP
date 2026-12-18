package com.tarematsu.news;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** Periodic (3h, unmetered/Wi-Fi only) background refresh.
 * Each run refreshes at most the 3 stalest categories (2.5h+ old),
 * rotating through all of them without excessive requests. */
public class RefreshJobService extends JobService {
    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            boolean reschedule = false;
            try {
                int done = NewsStore.refreshStale(this,
                        150L * 60 * 1000, 3);
                // Stale categories existed but every refresh
                // failed: ask JobScheduler to retry with backoff
                // instead of waiting for the next 3h period.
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
