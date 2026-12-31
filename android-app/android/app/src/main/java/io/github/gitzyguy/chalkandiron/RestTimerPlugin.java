package io.github.gitzyguy.chalkandiron;

import android.Manifest;
import android.media.AudioManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** The page's side of RestTimer. In the page: Capacitor.Plugins.RestTimer, used by native.js. */
@CapacitorPlugin(
    name = "RestTimer",
    permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class RestTimerPlugin extends Plugin {

    /**
     * start({endAt, seconds, next, sound, volume}) -> {volume}: the phone's media volume, 0 = off.
     * Asks for notifications the first time. The rest does not wait for the answer: the beep works without them.
     */
    @PluginMethod
    public void start(PluginCall call) {
        Long endAt = call.getLong("endAt");
        Integer seconds = call.getInt("seconds");
        if (endAt == null || seconds == null) {
            call.reject("endAt or seconds is missing");
            return;
        }
        float volume = call.getBoolean("sound", true) ? call.getFloat("volume", 1f) : 0;
        RestTimer.start(getContext(), endAt, seconds, volume, call.getString("next", ""));

        boolean ask = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getPermissionState("notifications") == PermissionState.PROMPT;
        if (ask) requestPermissionForAlias("notifications", call, "asked");
        else started(call);
    }

    @PermissionCallback
    private void asked(PluginCall call) {
        // Android only shows the countdown if it is posted again after "Allow". Not in the last seconds: the beep is on its way.
        RestTimer.Rest rest = RestTimer.running(getContext());
        if (rest != null && rest.endAt - System.currentTimeMillis() > RestService.LEAD_MS + 1000) RestTimer.show(getContext());
        started(call);
    }

    private void started(PluginCall call) {
        int volume = getContext().getSystemService(AudioManager.class).getStreamVolume(AudioManager.STREAM_MUSIC);
        call.resolve(new JSObject().put("volume", volume));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        RestTimer.cancel(getContext());
        call.resolve();
    }

    /** running() -> {endAt, seconds}, with endAt 0 when there is none. */
    @PluginMethod
    public void running(PluginCall call) {
        RestTimer.Rest rest = RestTimer.running(getContext());
        call.resolve(new JSObject().put("endAt", rest == null ? 0 : rest.endAt).put("seconds", rest == null ? 0 : rest.seconds));
    }
}
