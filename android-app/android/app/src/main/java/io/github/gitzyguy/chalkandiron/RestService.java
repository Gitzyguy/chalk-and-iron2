package io.github.gitzyguy.chalkandiron;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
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
import java.io.DataInputStream;
import java.io.IOException;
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
    static final String ALARM = "alarm";
    static final String CANCEL = "cancel";

    /** How long before the end of the rest the alarm goes off. See startSound(). */
    static final int LEAD_MS = 1000;

    private static final String TAG = "RestTimer";
    private static final String COUNTDOWN = "countdown";
    private static final String REST_DONE = "rest-done";
    private static final int COUNTDOWN_ID = 1;
    private static final int REST_DONE_ID = 2;
    private static final long[] BUZZ = { 0, 400, 150, 400 };

    /** Long enough for the beep (0.7 s) and the buzz (0.95 s) to finish. */
    private static final long ALERT_MS = 1500;

    /** rest_beep.wav, as tools/render-beep.js writes it: 16-bit mono. */
    private static final int RATE = 44100;
    private static final int WAV_HEADER = 44;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private AudioTrack track;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? CANCEL : intent.getAction();
        RestTimer.Rest rest = RestTimer.running(this);
        // Android closes the app if a service started this way does not show its notification, whatever it is for.
        ServiceCompat.startForeground(this, COUNTDOWN_ID, countdown(rest), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        if (SHOW.equals(action)) {
            stopSound(); // of the rest before this one, if it is still beeping
            clearDoneNote(this);
        } else if (ALARM.equals(action) && rest != null) {
            long left = rest.endAt - System.currentTimeMillis();
            // A lot more to go: this alarm was already on its way when the rest was changed. The new one will come.
            if (left < LEAD_MS + 1000) startSound(rest, Math.max(0, left));
        } else {
            finish();
        }
        return START_NOT_STICKY; // if the phone closes the app, the alarm brings it back
    }

    /**
     * Plays `left` ms of silence and then the beep, so the beep sounds exactly when the rest ends. The silence
     * wakes the speaker or the headphones first: Bluetooth ones that were quiet can swallow the start of a sound.
     */
    private void startSound(RestTimer.Rest rest, long left) {
        stopSound();
        String error = null;
        try (DataInputStream wav = new DataInputStream(getResources().openRawResource(R.raw.rest_beep))) {
            wav.skipBytes(WAV_HEADER);
            int silence = (int) (left * RATE / 1000) * 2; // 16-bit samples, so always an even number of bytes
            byte[] sound = new byte[silence + wav.available()];
            wav.readFully(sound, silence, sound.length - silence);
            track = new AudioTrack.Builder()
                .setAudioAttributes(
                    new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                .setAudioFormat(
                    new AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(RATE)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(sound.length)
                .build();
            int written = track.write(sound, 0, sound.length);
            if (written != sound.length) throw new IOException("wrote " + written + " of " + sound.length);
            track.setVolume(rest.volume);
            track.play();
        } catch (IOException | RuntimeException e) {
            Log.e(TAG, "beep failed", e);
            error = e.toString();
        }
        long beepAt = SystemClock.elapsedRealtime() + left;
        String problem = error;
        handler.postDelayed(() -> restOver(rest, beepAt, problem), left);
    }

    private void restOver(RestTimer.Rest rest, long beepAt, String error) {
        RestTimer.clear(this);
        String where = where();
        buzz();
        if (!where.equals("app")) showDoneNote(rest);
        handler.postDelayed(this::finish, ALERT_MS);

        AudioManager audio = getSystemService(AudioManager.class);
        try {
            JSONObject result = new JSONObject()
                .put("id", System.currentTimeMillis())
                .put("seconds", rest.seconds)
                .put("where", where)
                .put("lateMs", beepAt - rest.endElapsed)
                .put("volume", audio.getStreamVolume(AudioManager.STREAM_MUSIC))
                .put("error", error == null ? JSONObject.NULL : error);
            Log.i(TAG, "done " + result);
            RestTimer.addResult(this, result);
        } catch (JSONException e) {
            Log.e(TAG, "result not saved", e);
        }
    }

    private void stopSound() {
        handler.removeCallbacksAndMessages(null);
        if (track != null) track.release();
        track = null;
    }

    private void finish() {
        stopSound();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    /** Where the phone was when the rest ended: "locked" (or screen off), "app" or "other". */
    private String where() {
        boolean screenOn = getSystemService(PowerManager.class).isInteractive();
        if (!screenOn || getSystemService(KeyguardManager.class).isKeyguardLocked()) return "locked";
        return MainActivity.onScreen ? "app" : "other";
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
        // No sound or buzz of its own: the beep and buzz() have done that.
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
            .acquire(LEAD_MS + ALERT_MS + 3500);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
