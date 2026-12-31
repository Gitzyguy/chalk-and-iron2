package io.github.gitzyguy.chalkandiron;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;

/** The rest is about to end. Works even if the phone closed the app: Android starts it again for this. */
public class RestAlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        RestService.stayAwake(context); // the phone may go back to sleep as soon as this method returns
        ContextCompat.startForegroundService(context, new Intent(context, RestService.class).setAction(RestService.ALARM));
    }
}
