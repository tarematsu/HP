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
            try {
                NewsStore.refreshStale(this,
                        150L * 60 * 1000, 3);
            } catch (Exception ignored) {
            }
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}
