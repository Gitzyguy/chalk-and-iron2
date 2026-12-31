package io.github.gitzyguy.chalkandiron;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import androidx.core.content.ContextCompat;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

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

    private static final int KEEP_RESULTS = 50;

    /** Set while the page is loaded; called on the main thread after each beep. */
    static Runnable onDone;

    static final class Rest {

        long endAt; // clock time, for the alarm and the countdown
        long endElapsed; // time since the phone started, to measure lateness even if the clock is adjusted
        int seconds;
        float volume;
    }

    private RestTimer() {}

    /** Starts a rest, or replaces the one that is running. Returns when it ends, in clock time. */
    static long start(Context context, int seconds, float volume) {
        long endAt = System.currentTimeMillis() + seconds * 1000L;
        prefs(context)
            .edit()
            .putLong("endAt", endAt)
            .putLong("endElapsed", SystemClock.elapsedRealtime() + seconds * 1000L)
            .putInt("seconds", seconds)
            .putFloat("volume", volume)
            .commit();

        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        long wakeAt = endAt - RestService.LEAD_MS;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
            alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(wakeAt, openApp(context)), alarm(context));
        } else {
            // Android 12 only, if someone turned off "Alarms & reminders" for the app: later, but not never.
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, wakeAt, alarm(context));
        }
        ContextCompat.startForegroundService(context, new Intent(context, RestService.class).setAction(RestService.SHOW));
        return endAt;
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

    /* ---------- test results ---------- */

    static JSONArray results(Context context) {
        try {
            return new JSONArray(prefs(context).getString("results", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static void addResult(Context context, JSONObject result) {
        JSONArray all = results(context).put(result);
        while (all.length() > KEEP_RESULTS) all.remove(0);
        saveResults(context, all);
        if (onDone != null) onDone.run();
    }

    static void saveResults(Context context, JSONArray all) {
        prefs(context).edit().putString("results", all.toString()).commit();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("rest", Context.MODE_PRIVATE);
    }
}
