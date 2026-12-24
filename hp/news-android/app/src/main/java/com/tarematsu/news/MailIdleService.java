package com.tarematsu.news;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Realtime mail push: a foreground service holding one IMAP
 * IDLE connection to Gmail INBOX (GmailImap.runIdle). The
 * server pushes a change the moment mail arrives, so new-mail
 * and verification-code notifications fire within seconds
 * instead of on the 15-minute poll (which remains as a
 * fallback for when this service is not running, e.g. after
 * reboot before the app is opened).
 *
 * Revival after the process is killed (LMK / MIUI task
 * swipe): START_STICKY alone can be delayed or suppressed
 * by OEM task killers, so three cheap re-entry points all
 * funnel into the idempotent start() -- the 15-minute mail
 * job re-attempts the start whenever IDLE is unhealthy, a
 * one-off revival job is queued from onTaskRemoved and on
 * idle-thread death, and BootReceiver covers reboot /
 * package replace. A background foreground-service start
 * can still be refused (start() swallows it and the poll
 * covers); the battery-optimization exemption offered in
 * the mail setup panel is what makes these revivals
 * reliable, and force-stop / OEM autostart denial cannot
 * be worked around from inside the app at all.
 *
 * Battery: IDLE is not polling — the socket sits idle, the
 * CPU sleeps, and the only periodic traffic is re-issuing
 * IDLE every 25 minutes. Failures reconnect with exponential
 * backoff (30s doubling to a 15-minute cap) so a dead network
 * never spins. No wake lock is held. In Doze the network may
 * be suspended for non-exempt apps; the connection then
 * re-establishes on wake, and the mail setup panel offers the
 * battery-optimization exemption for stable realtime push.
 *
 * Android requires a visible notification for a foreground
 * service; it uses a low-importance channel so it stays quiet
 * in the shade (and can be minimized by the user).
 */
public class MailIdleService extends Service {
    private static final String CHANNEL_ID = "mail-idle";
    private static final int NOTIFICATION_ID = 4300;

    private volatile boolean running;
    private Thread thread;
    private Thread inboxThread;
    private static volatile MailIdleService instance;
    // Last posted resident-notification title: re-posting
    // an identical notification every IDLE cycle / mail
    // change is pure IPC + shade churn.
    private String lastPostedTitle;

    /**
     * Re-post the resident notification (e.g. after the weather
     * cache refreshes) — only while the service is actually
     * running, so this never creates a stray notification.
     */
    static void refreshNotification(Context context) {
        MailIdleService service = instance;
        if (service == null) return;
        try {
            String title = service.notificationTitle();
            if (title.equals(service.lastPostedTitle)) return;
            NotificationManager manager =
                    context.getSystemService(
                            NotificationManager.class);
            if (manager != null) {
                manager.notify(NOTIFICATION_ID,
                        service.buildNotification(title));
                service.lastPostedTitle = title;
            }
        } catch (Exception ignored) {
        }
    }

    /** Start if Gmail is configured; safe to call repeatedly. */
    static void start(Context context) {
        if (!GmailImap.isConfigured(context)) return;
        try {
            Intent intent = new Intent(context,
                    MailIdleService.class);
            if (Build.VERSION.SDK_INT >= 26) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception ignored) {
            // Background-start restriction (e.g. from boot):
            // the 15-minute poll covers until the app opens.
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
        if (!GmailImap.isConfigured(context)) return;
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
        ensureChannel(this);
        String title = notificationTitle();
        Notification notification = buildNotification(title);
        lastPostedTitle = title;
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFICATION_ID, notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags,
            int startId) {
        if (!GmailImap.isConfigured(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (thread == null || !thread.isAlive()) {
            running = true;
            thread = new Thread(this::idleLoop, "mail-idle");
            thread.setDaemon(true);
            thread.start();
        }
        // The resident process also receives main-chat Felis
        // replies (FelisInbox poll, 20s) for phone
        // notification + speech.
        if (inboxThread == null || !inboxThread.isAlive()) {
            running = true;
            inboxThread = new Thread(
                    () -> FelisInbox.pollLoop(this, () -> running),
                    "felis-inbox");
            inboxThread.setDaemon(true);
            inboxThread.start();
        }
        // Pick up a weather line that arrived since the service
        // first posted its notification.
        refreshNotification(this);
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Task swipe: stock Android keeps this foreground
        // service running, but MIUI may kill the process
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
                // room-line refresh (weather is a prefs read;
                // room temperature/CO2 is one throttled
                // lightweight GET, failures keep the cache).
                NewsStore.refreshEnvironmentSummary(this);
                refreshNotification(this);
                GmailImap.runIdle(this, () -> running,
                        () -> MailNotifier.check(this), () -> {
                            NewsStore.refreshEnvironmentSummary(
                                    this);
                            refreshNotification(this);
                        });
                return; // running went false
            } catch (Error e) {
                // A dead idle thread must not leave a zombie
                // foreground service; stop and queue one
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

    private String notificationTitle() {
        String weather = NewsStore.weatherSummaryLine(this);
        String room = NewsStore.environmentSummaryLine(this);
        String line = weather == null ? room
                : room == null ? weather
                : weather + " " + room;
        return line != null ? line : "新着メール待機中";
    }

    private Notification buildNotification(String title) {
        Intent open = new Intent(this, MainActivity.class);
        open.putExtra("openMail", true);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(this, 4301,
                open, PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
        // The outside / room temperature / CO2 line (user
        // request) is the
        // title so it stays visible when collapsed, with
        // "新着メール待機中" as the body text. Stale/missing
        // parts are omitted; with neither, the waiting text
        // stands alone as the title.
        Notification.Builder builder =
                new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_home)
                .setContentTitle(title);
        if (!"新着メール待機中".equals(title)) {
            builder.setContentText("新着メール待機中")
                    .setStyle(new Notification.BigTextStyle()
                            .bigText("新着メール待機中"));
        }
        return builder
                .setOngoing(true)
                .setVisibility(
                        Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(new Notification.Builder(
                        this, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_home)
                        .setContentTitle("新着メール待機中")
                        .build())
                .setContentIntent(pending)
                .build();
    }

    private static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager == null) return;
        // Re-creating with the same id updates the visible name.
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "新着メール待機中",
                NotificationManager.IMPORTANCE_LOW);
        channel.setDescription(
                "IMAP IDLEで新着メールを即時受信するための常駐表示");
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }
}
