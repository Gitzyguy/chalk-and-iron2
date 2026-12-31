package io.github.gitzyguy.chalkandiron;

import android.Manifest;
import android.app.ActivityManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.media.AudioManager;
import android.os.Build;
import android.os.PowerManager;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What the page can ask the phone to do. In the page: Capacitor.Plugins.RestTimer */
@CapacitorPlugin(
    name = "RestTimer",
    permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class RestTimerPlugin extends Plugin {

    private final Runnable tellPage = () -> notifyListeners("restDone", new JSObject());

    @Override
    public void load() {
        RestTimer.onDone = tellPage;
    }

    @Override
    protected void handleOnDestroy() {
        if (RestTimer.onDone == tellPage) RestTimer.onDone = null;
    }

    /** start({seconds, volume}) -> {endAt}. Asks for notifications the first time; the beep works without them. */
    @PluginMethod
    public void start(PluginCall call) {
        boolean ask = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getPermissionState("notifications") == PermissionState.PROMPT;
        if (ask) requestPermissionForAlias("notifications", call, "startRest");
        else startRest(call);
    }

    @PermissionCallback
    private void startRest(PluginCall call) {
        Integer seconds = call.getInt("seconds");
        if (seconds == null || seconds < 1) {
            call.reject("seconds is missing");
            return;
        }
        long endAt = RestTimer.start(getContext(), seconds, call.getFloat("volume", 1f));
        call.resolve(new JSObject().put("endAt", endAt));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        RestTimer.cancel(getContext());
        call.resolve();
    }

    /** Everything the page shows: the running rest, the results so far, and the phone settings that matter. */
    @PluginMethod
    public void state(PluginCall call) {
        Context context = getContext();
        RestTimer.Rest rest = RestTimer.running(context);
        AudioManager audio = context.getSystemService(AudioManager.class);
        boolean restricted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
            context.getSystemService(ActivityManager.class).isBackgroundRestricted();
        boolean unrestricted = context.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(context.getPackageName());

        JSObject phone = new JSObject();
        phone.put("model", Build.MANUFACTURER + " " + Build.MODEL);
        phone.put("android", Build.VERSION.RELEASE);
        phone.put("battery", restricted ? "restricted" : unrestricted ? "unrestricted" : "optimized");
        phone.put("notifications", NotificationManagerCompat.from(context).areNotificationsEnabled());
        phone.put("volume", audio.getStreamVolume(AudioManager.STREAM_MUSIC));
        phone.put("volumeMax", audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC));

        JSObject state = new JSObject();
        state.put("endAt", rest == null ? 0 : rest.endAt);
        state.put("results", RestTimer.results(context));
        state.put("phone", phone);
        call.resolve(state);
    }

    /** heard({id, heard}): your answer to "Did you hear it?" */
    @PluginMethod
    public void heard(PluginCall call) throws JSONException {
        JSONArray all = RestTimer.results(getContext());
        for (int i = 0; i < all.length(); i++) {
            JSONObject result = all.getJSONObject(i);
            if (result.getLong("id") == call.getLong("id", 0L)) result.put("heard", call.getBoolean("heard"));
        }
        RestTimer.saveResults(getContext(), all);
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        RestTimer.saveResults(getContext(), new JSONArray());
        call.resolve();
    }

    @PluginMethod
    public void copy(PluginCall call) {
        ClipData text = ClipData.newPlainText("Timer test results", call.getString("text"));
        getContext().getSystemService(ClipboardManager.class).setPrimaryClip(text);
        call.resolve();
    }
}
