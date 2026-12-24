package com.tarematsu.news;

import android.app.NotificationManager;
import android.app.Service;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;

/**
 * Realtime mail push: a plain background service (no
 * resident notification, 2026-12-25 user request) holding
 * one IMAP IDLE connection to Gmail INBOX
 * (GmailImap.runIdle) plus the Felis inbox long-poll.
 * The server pushes a change the moment mail arrives, so
 * new-mail and verification-code notifications fire within
 * seconds while the process lives.
 *
 * Without a foreground service the process has ordinary
 * background importance: started while the app is in the
 * foreground, kept by START_STICKY, and protected from
 * Doze by the battery-optimization exemption offered in
 * the mail setup panel. If the process is killed anyway
 * (LMK / OEM task killer / force-stop), reception does
 * not stop: the persisted 15-minute mail job polls IMAP
 * once and checks the Felis inbox once per tick, and
 * tries to restart this service (a background start may
 * be refused, in which case the next app open restarts
 * it and the job keeps covering at 15-minute cadence).
 * Worst-case delay while dead is therefore one job
 * period (~15 min, flex 5 min); while alive it stays
 * realtime. BootReceiver re-arms the jobs after reboot.
 *
 * Battery: IDLE is not polling — the socket sits idle, the
 * CPU sleeps, and the only periodic traffic is re-issuing
 * IDLE every 25 minutes. Failures reconnect with
 * exponential backoff (30s doubling to a 15-minute cap).
 * No wake lock is held.
 */
public class MailIdleService extends Service {
    // Pre-1.8.196 resident notification, cancelled and its
    // channel deleted on first start after the update.
    private static final String OLD_CHANNEL_ID = "mail-idle";
    private static final int OLD_NOTIFICATION_ID = 4300;

    private volatile boolean running;
    private Thread thread;
    private Thread inboxThread;
    private static volatile MailIdleService instance;

    /** True while the resident threads are (meant to be)
     *  running in this process; the 15-minute job uses it
     *  to decide whether it must cover reception itself. */
    static boolean isRunning() {
        MailIdleService service = instance;
        return service != null && service.running;
    }

    private static boolean wanted(Context context) {
        return GmailImap.isConfigured(context)
                || (FelisInbox.enabled(context)
                        && Pairing.isPaired(context));
    }

    private static void clearOldNotification(
            Context context) {
        try {
            NotificationManager manager =
                    context.getSystemService(
                            NotificationManager.class);
            if (manager != null) {
                manager.cancel(OLD_NOTIFICATION_ID);
                manager.deleteNotificationChannel(
                        OLD_CHANNEL_ID);
            }
        } catch (Exception ignored) {
        }
    }

    /** Start if mail or the Felis inbox wants reception;
     *  safe to call repeatedly. */
    static void start(Context context) {
        clearOldNotification(context);
        if (!wanted(context)) return;
        try {
            context.startService(new Intent(context,
                    MailIdleService.class));
        } catch (Exception ignored) {
            // Background-start restriction (e.g. from boot
            // or the periodic job): the 15-minute job covers
            // reception until the app opens.
        }
    }

    static void stop(Context context) {
        // Explicit stop (account delete / re-save) must not
        // be undone by a revival job queued earlier.
        try {
            JobScheduler scheduler =
                    context.getSystemService(JobScheduler.class);
            if (scheduler != null) {
                scheduler.cancel(MainActivity.MAIL_REVIVE_JOB_ID);
            }
        } catch (Exception ignored) {
        }
        try {
            context.stopService(new Intent(context,
                    MailIdleService.class));
        } catch (Exception ignored) {
        }
    }

    /**
     * Queue a one-off revival attempt after delayMs. The job
     * lives in the system server, so it survives this
     * process being killed right after queueing (the MIUI
     * task-swipe case); re-queueing replaces any pending
     * attempt, so it can never accumulate. Persisted, so a
     * queued revival also survives reboot when an OEM
     * autostart gate swallows the boot broadcast (the
     * RECEIVE_BOOT_COMPLETED permission covers persisted
     * jobs). No network constraint: the start attempt
     * itself needs none, and the idle loop's backoff covers
     * a dead network. No-op when Gmail is not configured,
     * so an explicit account delete never resurrects it
     * (the job also re-checks via start() when it runs).
     */
    static void scheduleRevival(Context context, long delayMs) {
        if (!wanted(context)) return;
        try {
            JobScheduler scheduler =
                    context.getSystemService(JobScheduler.class);
            if (scheduler != null) {
                scheduler.schedule(revivalJob(context, delayMs));
            }
        } catch (Exception ignored) {
        }
    }

    static JobInfo revivalJob(Context context, long delayMs) {
        return new JobInfo.Builder(
                MainActivity.MAIL_REVIVE_JOB_ID,
                new ComponentName(context,
                        RefreshJobService.class))
                .setMinimumLatency(delayMs)
                .setPersisted(true)
                .build();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        // The resident process also records phone screen
        // on/off for the sleep tab's estimation.
        SleepMaterial.ensureScreenTracking(this);
        clearOldNotification(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags,
            int startId) {
        if (!wanted(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (GmailImap.isConfigured(this)
                && (thread == null || !thread.isAlive())) {
            running = true;
            thread = new Thread(this::idleLoop, "mail-idle");
            thread.setDaemon(true);
            thread.start();
        }
        // The resident process also receives main-chat Felis
        // replies (FelisInbox poll, 20s) for phone
        // notification + speech.
        if (FelisInbox.enabled(this) && Pairing.isPaired(this)
                && (inboxThread == null
                        || !inboxThread.isAlive())) {
            running = true;
            inboxThread = new Thread(
                    () -> FelisInbox.pollLoop(this, () -> running),
                    "felis-inbox");
            inboxThread.setDaemon(true);
            inboxThread.start();
        }
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Task swipe: stock Android keeps a started service
        // running, but MIUI may kill the process
        // right after. Queue one revival attempt 10s out --
        // long enough for the kill to land; if the service
        // survived and IDLE is healthy, the job no-ops.
        scheduleRevival(this, 10_000);
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        running = false;
        GmailImap.closeIdle();
        if (thread != null) thread.interrupt();
        if (inboxThread != null) inboxThread.interrupt();
        super.onDestroy();
    }

    private void idleLoop() {
        long backoffMs = 30_000;
        while (running && GmailImap.isConfigured(this)) {
            long startedAt = System.currentTimeMillis();
            try {
                // Catch-up on anything that arrived while the
                // connection was down runs inside runIdle on
                // the IDLE connection itself (no second TLS).
                // Reconnect cadence doubles as the weather /
                // room summary cache refresh (one throttled
                // lightweight GET, failures keep the cache).
                NewsStore.refreshEnvironmentSummary(this);
                GmailImap.runIdle(this, () -> running,
                        () -> MailNotifier.check(this),
                        () -> NewsStore
                                .refreshEnvironmentSummary(
                                        this));
                return; // running went false
            } catch (Error e) {
                // A dead idle thread must not leave a zombie
                // service; stop and queue one
                // revival attempt a minute out (the delay and
                // the single replaceable job keep a repeated
                // crash from turning into a restart loop; the
                // 15-minute mail job remains the backstop).
                scheduleRevival(this, 60_000);
                stopSelf();
                return;
            } catch (Exception e) {
                if (!running) return;
                // A long-lived connection that finally dropped
                // resets the backoff; rapid failures grow it.
                if (System.currentTimeMillis() - startedAt
                        > 5L * 60 * 1000) {
                    backoffMs = 30_000;
                }
                try {
                    Thread.sleep(backoffMs);
                } catch (InterruptedException interrupted) {
                    return;
                }
                backoffMs = Math.min(backoffMs * 2,
                        15L * 60 * 1000);
            }
        }
        stopSelf();
    }

}
