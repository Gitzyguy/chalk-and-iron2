package io.github.gitzyguy.chalkandiron;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;

/** Makes the full screen button of the form videos work: Capacitor's own web view client ignores it. */
class FullScreenVideo extends BridgeWebChromeClient {

    private final Activity activity;
    private View video;
    private CustomViewCallback page;

    FullScreenVideo(Bridge bridge) {
        super(bridge);
        activity = bridge.getActivity();
    }

    @Override
    public void onShowCustomView(View view, CustomViewCallback callback) {
        if (video != null) {
            callback.onCustomViewHidden();
            return;
        }
        video = view;
        page = callback;
        window().addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        bars().hide(WindowInsetsCompat.Type.systemBars());
        activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
    }

    @Override
    public void onHideCustomView() {
        if (video == null) return;
        window().removeView(video);
        video = null;
        bars().show(WindowInsetsCompat.Type.systemBars());
        activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT); // as in the manifest
    }

    /** For the back button: leaves full screen if a video is using it. The page then calls onHideCustomView(). */
    boolean leave() {
        if (video == null) return false;
        page.onCustomViewHidden();
        return true;
    }

    private ViewGroup window() {
        return (ViewGroup) activity.getWindow().getDecorView();
    }

    private WindowInsetsControllerCompat bars() {
        return WindowCompat.getInsetsController(activity.getWindow(), window());
    }
}
