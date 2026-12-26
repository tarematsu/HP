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
 * Realtime mail push: a foreground service with a resident
 * notification (restored 2026-12-25 at user request; it was
 * briefly a plain background service in 1.8.197-1.8.217)
 * holding one IMAP IDLE connection to Gmail INBOX
 * (GmailImap.runIdle) plus the Felis inbox long-poll.
 * The server pushes a change the moment mail arrives, so
 * new-mail and verification-code notifications fire within
 * seconds, and Felis replies are received realtime.
 *
 * Revival after the process is killed (LMK / OEM task
 * swipe): START_STICKY alone can be delayed or suppressed
 * by OEM task killers, so cheap re-entry points funnel
 * into the idempotent start() -- the persisted 15-minute
 * job (which also covers reception itself while dead),
 * a one-off revival job queued from onTaskRemoved and on
 * idle-thread death, and BootReceiver for reboot /
 * package replace. A background foreground-service start
 * can still be refused (start() swallows it and the job
 * covers); the battery-optimization exemption offered in
 * the mail setup panel makes revivals reliable.
 *
 * Battery: IDLE is not polling -- the socket sits idle,
 * the CPU sleeps, and the only periodic traffic is
 * re-issuing IDLE every 9 minutes. Failures reconnect
 * with exponential backoff (30s doubling to a 15-minute
 * cap). No wake lock is held.
 *
 * Android requires a visible notification for a foreground
 * service; it uses a low-importance channel so it stays
 * quiet in the shade. Its title carries the weather /
 * room line when available.
 */
public class MailIdleService extends Service {
    private static final String CHANNEL_ID = "mail-idle";
    private static final int NOTIFICATION_ID = 4300;

    private volatile boolean running;
    // Chat voice input wants the mic kept alive in the
    // background (2026-12-27 user request). In-process
    // only: a sticky restart after process death cannot
    // reclaim while-in-use mic access from the
    // background, so this never persists; reopening the
    // chat tab re-arms it from the foreground.
    private static volatile boolean voiceInputWanted;
    private static volatile long lastVoiceStartAttempt;
    private volatile boolean micPromoted;
    private Thread thread;
    private Thread inboxThread;
    private static volatile MailIdleService instance;
    // Last posted resident-notification title: re-posting
    // an identical notification every IDLE cycle is churn.
    private String lastPostedTitle;

    /** True while the resident threads are (meant to be)
     *  running in this process; the 15-minute job uses it
     *  to decide whether it must cover reception itself. */
    static boolean isRunning() {
        MailIdleService service = instance;
        return service != null && service.running;
    }

    private static boolean wanted(Context context) {
        return voiceInputWanted
                || GmailImap.isConfigured(context)
                || (FelisInbox.enabled(context)
                        && Pairing.isPaired(context));
    }

    /**
     * Re-post the resident notification (e.g. after the
     * weather cache refreshes) -- only while the service
     * is actually running, so this never creates a stray
     * notification.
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

    /**
     * Chat tab voice input on/off. Turning on (from the
     * foreground tab) starts/re-promotes this service
     * with the microphone type so recognition survives
     * another app coming to the front; turning off
     * re-promotes without it (tab leave / XXX privacy).
     * Safe to call repeatedly: the gate tick calls it
     * while listening, and it only starts the service
     * when the mic type is not yet promoted.
     */
    static void setVoiceInputWanted(Context context,
            boolean wanted) {
        // Background voice input was dropped 2026-12-27,
        // so turning off when it was never on (every chat
        // pause / tab leave) must be a no-op instead of
        // re-promoting the FGS / risking stopSelf churn.
        if (!wanted && !voiceInputWanted) return;
        voiceInputWanted = wanted;
        MailIdleService service = instance;
        if (wanted) {
            // Throttled: the gate tick calls this every
            // 250ms, and a refused mic type must not turn
            // into a startForegroundService churn loop.
            long now = System.currentTimeMillis();
            if ((service == null || !service.micPromoted)
                    && now - lastVoiceStartAttempt > 5_000) {
                lastVoiceStartAttempt = now;
                start(context);
            }
        } else if (service != null) {
            if (service.micPromoted) {
                service.promoteForeground();
            }
            // Voice was the only reason to run: stop
            // instead of leaving a zombie foreground
            // service behind.
            if (!wanted(context)) service.stopSelf();
        }
    }

    /** Start if mail or the Felis inbox wants reception;
     *  safe to call repeatedly. */
    static void start(Context context) {
        if (!wanted(context)) return;
        try {
            Intent intent = new Intent(context,
                    MailIdleService.class);
            if (Build.VERSION.SDK_INT >= 26) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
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
        CrashLog.install(this);
        instance = this;
        // Must call startForeground promptly after
        // startForegroundService, even if onStartCommand
        // then decides nothing is wanted and stops.
        ensureChannel(this);
        promoteForeground();
        // Keep the trusted-Wi-Fi SSID tracked while
        // resident, so background read-aloud can verify it
        // (2026-12-26 report: speech only with app open).
        // After startForeground: nothing may delay FGS
        // promotion (5s limit) on the mail realtime path.
        TrustedWifi.ensureSsidTracking(this);
    }

    /**
     * (Re-)promote to foreground with the types currently
     * wanted: remote-messaging always, location with a
     * location grant (trusted-Wi-Fi SSID in background),
     * microphone while chat voice input is wanted and
     * RECORD_AUDIO is granted (recognition in background;
     * the type is only claimable because voice input is
     * armed from the foreground chat tab). Refusals fall
     * back type by type so mail realtime never dies with
     * an optional type.
     */
    private void promoteForeground() {
        String title = notificationTitle();
        Notification notification = buildNotification(title);
        lastPostedTitle = title;
        if (Build.VERSION.SDK_INT < 29) {
            startForeground(NOTIFICATION_ID, notification);
            return;
        }
        int remote = ServiceInfo
                .FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING;
        int type = remote;
        if (checkSelfPermission(
                "android.permission.ACCESS_FINE_LOCATION")
                == android.content.pm.PackageManager
                        .PERMISSION_GRANTED
                || checkSelfPermission(
                        "android.permission.ACCESS_COARSE_LOCATION")
                        == android.content.pm.PackageManager
                                .PERMISSION_GRANTED) {
            type |= ServiceInfo
                    .FOREGROUND_SERVICE_TYPE_LOCATION;
        }
        boolean mic = voiceInputWanted
                && Build.VERSION.SDK_INT >= 30
                && checkSelfPermission(
                        "android.permission.RECORD_AUDIO")
                        == android.content.pm.PackageManager
                                .PERMISSION_GRANTED;
        if (mic) {
            type |= ServiceInfo
                    .FOREGROUND_SERVICE_TYPE_MICROPHONE;
        }
        try {
            startForeground(NOTIFICATION_ID, notification,
                    type);
            micPromoted = mic;
        } catch (Throwable e) {
            // An optional type was refused (background
            // start / while-in-use grant): retry without
            // location, then remote-messaging only.
            micPromoted = false;
            int retry = remote;
            if (mic) {
                retry |= ServiceInfo
                        .FOREGROUND_SERVICE_TYPE_MICROPHONE;
            }
            try {
                startForeground(NOTIFICATION_ID,
                        notification, retry);
                micPromoted = mic;
            } catch (Throwable e2) {
                startForeground(NOTIFICATION_ID,
                        notification, remote);
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags,
            int startId) {
        // Re-promote on every start: arming voice input
        // from the foreground tab reaches here and must
        // add the microphone type before the user leaves
        // for another app.
        promoteForeground();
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
        // Pick up a weather line that arrived since the
        // service first posted its notification.
        refreshNotification(this);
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
        micPromoted = false;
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
                refreshNotification(this);
                GmailImap.runIdle(this, () -> running,
                        () -> MailNotifier.check(this), () -> {
                            NewsStore
                                    .refreshEnvironmentSummary(
                                            this);
                            refreshNotification(this);
                        });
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

    private String notificationTitle() {
        String weather = NewsStore.weatherSummaryLine(this);
        String room = NewsStore.environmentSummaryLine(this);
        String line = weather == null ? room
                : room == null ? weather
                : weather + " " + room;
        return line != null ? line : "フェリス待機中";
    }

    private Notification buildNotification(String title) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
                this, 4301, open,
                PendingIntent.FLAG_UPDATE_CURRENT
                        | PendingIntent.FLAG_IMMUTABLE);
        // Weather / room line as title so it stays visible
        // collapsed, waiting text as body. Lock screen shows
        // only the generic waiting text (public version).
        Notification.Builder builder =
                new Notification.Builder(this, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_home)
                        .setContentTitle(title);
        if (!"フェリス待機中".equals(title)) {
            builder.setContentText("フェリス待機中")
                    .setStyle(new Notification.BigTextStyle()
                            .bigText("フェリス待機中"));
        }
        return builder
                .setOngoing(true)
                .setVisibility(
                        Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(new Notification.Builder(
                        this, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_home)
                        .setContentTitle("フェリス待機中")
                        .build())
                .setContentIntent(pending)
                .build();
    }

    private static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(
                NotificationManager.class);
        if (manager == null) return;
        // Same id as before 1.8.197 (deleted then, recreated
        // now); re-creating updates the visible name.
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "フェリス待機中",
                NotificationManager.IMPORTANCE_LOW);
        channel.setDescription(
                "メールとフェリスの即時受信のための常駐表示");
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }
}
