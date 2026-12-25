package com.tarematsu.news;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * After reboot: re-arm the periodic jobs and try to restart
 * realtime reception (IMAP IDLE + Felis inbox). Starting a
 * background service from boot is blocked on modern
 * Android; MailIdleService.start swallows that and the
 * 15-minute job covers mail + Felis until the app opens.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        CrashLog.install(context);
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !"android.intent.action.QUICKBOOT_POWERON"
                        .equals(action)
                && !Intent.ACTION_MY_PACKAGE_REPLACED
                        .equals(action)) {
            return;
        }
        MainActivity.schedulePeriodicRefresh(context);
        MailIdleService.start(context);
    }
}
