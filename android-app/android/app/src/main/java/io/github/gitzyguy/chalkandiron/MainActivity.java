package io.github.gitzyguy.chalkandiron;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** True while the app can be seen. RestService then skips the "Rest done" notification. */
    static volatile boolean onScreen;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(RestTimerPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public void onStart() {
        super.onStart();
        onScreen = true;
        RestService.clearDoneNote(this);
    }

    @Override
    public void onStop() {
        onScreen = false;
        super.onStop();
    }
}
