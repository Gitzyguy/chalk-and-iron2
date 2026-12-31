package io.github.gitzyguy.chalkandiron;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;
import androidx.core.content.ContextCompat;

/**
 * A rest timer that still beeps on time when the app is not on screen.
 *
 * start() does two things, and both are needed:
 *  - It sets an alarm-clock alarm for just before the end of the rest. That is the one kind of alarm
 *    Android never delays, even on a sleeping phone. It goes to RestAlarmReceiver.
 *  - It starts RestService, which shows the countdown in the notifications and plays the beep. Since
 *    Android 17 an app that is not on screen can only make a sound while it runs a foreground service;
 *    without one the beep is dropped silently.
 *    https://developer.android.com/about/versions/17/changes/bg-audio
 *
 * The running rest is saved, so the alarm still knows what to do if the phone closed the app meanwhile.
 */
final class RestTimer {

    static final class Rest {

        long endAt; // clock time, for the alarm and the countdown
        long endElapsed; // time since the phone started, to measure lateness even if the clock is adjusted
        int seconds;
        float volume; // 0 = no beep, only the buzz
        String next; // the next set, for the notifications: "Bench Press · set 3 · 185 lb × 5"
    }

    private RestTimer() {}

    /** Starts a rest, or replaces the one that is running. One that should have ended already beeps at once. */
    static void start(Context context, long endAt, int seconds, float volume, String next) {
        prefs(context)
            .edit()
            .putLong("endAt", endAt)
            .putLong("endElapsed", SystemClock.elapsedRealtime() + endAt - System.currentTimeMillis())
            .putInt("seconds", seconds)
            .putFloat("volume", volume)
            .putString("next", next)
            .commit();

        try {
            show(context); // before the alarm: a rest that is already over beeps at once, and this would cut it off
        } catch (IllegalStateException e) {
            Log.w("RestTimer", "the app just left the screen; the alarm alone is enough", e);
        }
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        long wakeAt = endAt - RestService.LEAD_MS;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
            alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(wakeAt, openApp(context)), alarm(context));
        } else {
            // Android 12 only, if someone turned off "Alarms & reminders" for the app: later, but not never.
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, wakeAt, alarm(context));
        }
    }

    /** Shows the countdown of the running rest in the notifications. */
    static void show(Context context) {
        ContextCompat.startForegroundService(context, new Intent(context, RestService.class).setAction(RestService.SHOW));
    }

    static void cancel(Context context) {
        if (running(context) == null) return;
        context.getSystemService(AlarmManager.class).cancel(alarm(context));
        clear(context);
        context.startService(new Intent(context, RestService.class).setAction(RestService.CANCEL));
    }

    /** The rest that has not beeped yet, or null. */
    static Rest running(Context context) {
        SharedPreferences p = prefs(context);
        long endAt = p.getLong("endAt", 0);
        if (endAt == 0) return null;
        Rest rest = new Rest();
        rest.endAt = endAt;
        rest.endElapsed = p.getLong("endElapsed", 0);
        rest.seconds = p.getInt("seconds", 0);
        rest.volume = p.getFloat("volume", 1f);
        rest.next = p.getString("next", "");
        return rest;
    }

    static void clear(Context context) {
        prefs(context).edit().remove("endAt").commit();
    }

    /** Opens the app, or brings it back if it is already open. */
    static PendingIntent openApp(Context context) {
        Intent open = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent alarm(Context context) {
        Intent fire = new Intent(context, RestAlarmReceiver.class).addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        return PendingIntent.getBroadcast(context, 0, fire, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("rest", Context.MODE_PRIVATE);
    }
}
