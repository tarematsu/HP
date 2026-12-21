package com.tarematsu.news;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * After reboot: re-arm the periodic jobs and try to restart
 * realtime mail (IMAP IDLE). Starting a foreground service
 * from boot may be blocked by background restrictions on some
 * Android versions; MailIdleService.start swallows that and
 * the 15-minute mail poll covers until the app is opened.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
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
