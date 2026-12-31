package io.github.gitzyguy.chalkandiron;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import androidx.core.app.NotificationChannelCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Runs from the start of a rest until its beep. See RestTimer for why this has to be a foreground service.
 *
 * The beep is always played here, on screen or not, so it is the same sound everywhere. It is a recording
 * of the web app's own beep (tools/render-beep.js) and uses the media volume, as the web app does, so it
 * goes to the headphones and is still heard when the phone is set to vibrate.
 */
public class RestService extends Service {

    static final String SHOW = "show";
    static final String DONE = "done";
    static final String CANCEL = "cancel";

    private static final String TAG = "RestTimer";
    private static final String COUNTDOWN = "countdown";
    private static final String REST_DONE = "rest-done";
    private static final int COUNTDOWN_ID = 1;
    private static final int REST_DONE_ID = 2;
    private static final long[] BUZZ = { 0, 400, 150, 400 };

    /** Long enough for the beep (0.7 s) and the buzz (0.95 s) to finish. */
    private static final long ALERT_MS = 1500;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable finish = this::finish;
    private MediaPlayer player;
    private boolean alerting; // the beep is sounding; finish() is on its way

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? CANCEL : intent.getAction();
        RestTimer.Rest rest = RestTimer.running(this);
        // Android closes the app if a service started this way does not show its notification, whatever it is for.
        ServiceCompat.startForeground(this, COUNTDOWN_ID, countdown(rest), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        if (SHOW.equals(action)) {
            handler.removeCallbacks(finish); // a new rest started while the last beep was still sounding
            alerting = false;
            clearDoneNote(this);
        } else if (DONE.equals(action) && rest != null) {
            // More than a second to go: this alarm was already on its way when the rest was changed. The new one will come.
            if (rest.endAt - System.currentTimeMillis() < 1000) alert(rest);
        } else if (!alerting) {
            finish();
        }
        return START_NOT_STICKY; // if the phone closes the app, the alarm brings it back
    }

    private void alert(RestTimer.Rest rest) {
        RestTimer.clear(this);
        alerting = true;
        String where = where();
        String error = beep(rest.volume);
        long lateMs = SystemClock.elapsedRealtime() - rest.endElapsed;
        buzz();
        if (!where.equals("app")) showDoneNote(rest);
        handler.postDelayed(finish, ALERT_MS);

        AudioManager audio = getSystemService(AudioManager.class);
        try {
            JSONObject result = new JSONObject()
                .put("id", System.currentTimeMillis())
                .put("seconds", rest.seconds)
                .put("where", where)
                .put("lateMs", lateMs)
                .put("volume", audio.getStreamVolume(AudioManager.STREAM_MUSIC))
                .put("error", error == null ? JSONObject.NULL : error);
            Log.i(TAG, "done " + result);
            RestTimer.addResult(this, result);
        } catch (JSONException e) {
            Log.e(TAG, "result not saved", e);
        }
    }

    private void finish() {
        handler.removeCallbacks(finish);
        alerting = false;
        if (player != null) player.release();
        player = null;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    /** Where the phone was when the rest ended: "locked" (or screen off), "app" or "other". */
    private String where() {
        boolean screenOn = getSystemService(PowerManager.class).isInteractive();
        if (!screenOn || getSystemService(KeyguardManager.class).isKeyguardLocked()) return "locked";
        return MainActivity.onScreen ? "app" : "other";
    }

    /** Returns what went wrong, or null. */
    private String beep(float volume) {
        try {
            if (player != null) player.release();
            AudioAttributes media = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            player = MediaPlayer.create(this, R.raw.rest_beep, media, AudioManager.AUDIO_SESSION_ID_GENERATE);
            player.setVolume(volume, volume);
            player.start();
            return null;
        } catch (RuntimeException e) {
            Log.e(TAG, "beep failed", e);
            return e.toString();
        }
    }

    private void buzz() {
        // Same rule as the web app in Chrome: buzz on ring and on vibrate, not on silent.
        if (getSystemService(AudioManager.class).getRingerMode() == AudioManager.RINGER_MODE_SILENT) return;
        Vibrator vibrator = getSystemService(Vibrator.class);
        VibrationEffect effect = VibrationEffect.createWaveform(BUZZ, -1);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM));
        } else {
            vibrator.vibrate(effect, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        }
    }

    /* ---------- notifications ---------- */

    private Notification countdown(RestTimer.Rest rest) {
        NotificationCompat.Builder note = note(COUNTDOWN, "Rest countdown", NotificationManagerCompat.IMPORTANCE_LOW)
            .setContentTitle("Resting")
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setOngoing(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (rest != null) {
            note.setContentText(clock(rest.seconds) + " rest");
            note.setWhen(rest.endAt).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true);
        }
        return note.build();
    }

    private void showDoneNote(RestTimer.Rest rest) {
        // No sound or buzz of its own: beep() and buzz() have done that.
        Notification note = note(REST_DONE, "Rest done", NotificationManagerCompat.IMPORTANCE_HIGH)
            .setContentTitle("Rest done")
            .setContentText("Your " + clock(rest.seconds) + " rest is over.")
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .build();
        try {
            NotificationManagerCompat.from(this).notify(REST_DONE_ID, note);
        } catch (SecurityException e) {
            Log.i(TAG, "notifications are off, beep only");
        }
    }

    static void clearDoneNote(Context context) {
        NotificationManagerCompat.from(context).cancel(REST_DONE_ID);
    }

    private NotificationCompat.Builder note(String channel, String name, int importance) {
        NotificationManagerCompat.from(this).createNotificationChannel(
            new NotificationChannelCompat.Builder(channel, importance).setName(name).setSound(null, null).setVibrationEnabled(false).build()
        );
        return new NotificationCompat.Builder(this, channel)
            .setSmallIcon(R.drawable.ic_rest)
            .setColor(getColor(R.color.rust))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(RestTimer.openApp(this));
    }

    private static String clock(int seconds) {
        return seconds / 60 + ":" + (seconds % 60 < 10 ? "0" : "") + seconds % 60;
    }

    /** Keeps the processor running long enough to start this service and beep. */
    static void stayAwake(Context context) {
        context
            .getSystemService(PowerManager.class)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "chalkandiron:rest-done")
            .acquire(ALERT_MS + 3500);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
