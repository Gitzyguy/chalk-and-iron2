package io.github.gitzyguy.chalkandiron;

import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/** Shows the web app (index.html, packed into this app) and gives it what a browser would: back button, keyboard, full screen video. */
public class MainActivity extends BridgeActivity {

    /** True while the app can be seen. RestService then skips the "Rest done" notification. */
    static volatile boolean onScreen;

    private boolean typing;
    private boolean pageLost;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(RestTimerPlugin.class);
        registerPlugin(PhonePlugin.class);
        registerPlugin(UpdatesPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (bridge == null) return; // no working web view on this phone: Capacitor shows a message

        WebView page = bridge.getWebView();
        page.getSettings().setTextZoom(100); // the page's own text sizes, as in Chrome, whatever the phone's font size
        FullScreenVideo video = new FullScreenVideo(bridge);
        page.setWebChromeClient(video);

        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (video.leave()) return;
                    page.evaluateJavascript("window.chalkBack ? chalkBack() : false", closedSheet -> {
                        if (!"true".equals(closedSheet)) moveTaskToBack(true);
                    });
                }
            }
        );

        // Tells the page when the keyboard opens and closes. See "keyboard" in native.js.
        page.getViewTreeObserver().addOnGlobalLayoutListener(() -> {
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(page);
            boolean open = insets != null && insets.isVisible(WindowInsetsCompat.Type.ime());
            if (open == typing) return;
            typing = open;
            page.evaluateJavascript("document.documentElement.classList.toggle('typing', " + open + ")", null);
        });

        // Android can close the page, and only the page, when it needs memory. Load it again instead of crashing.
        // Nothing is lost: the page saves when it goes out of view, and the rest timer does not depend on it.
        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    if (onScreen) recreate();
                    else pageLost = true;
                    return true;
                }
            }
        );
    }

    @Override
    public void onStart() {
        super.onStart();
        onScreen = true;
        RestService.clearDoneNote(this);
        if (pageLost) recreate();
    }

    @Override
    public void onStop() {
        onScreen = false;
        super.onStop();
    }
}
