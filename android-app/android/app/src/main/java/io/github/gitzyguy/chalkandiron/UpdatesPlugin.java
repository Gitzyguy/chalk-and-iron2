package io.github.gitzyguy.chalkandiron;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;

/**
 * Finds and downloads a newer version, then hands it to Android, which asks you before it installs it. Android only
 * accepts it if it is signed with the same key as this one, so nobody else can put an update here.
 * In the page: Capacitor.Plugins.Updates, used by native.js.
 */
@CapacitorPlugin(name = "Updates")
public class UpdatesPlugin extends Plugin {

    /** Not on the thread all plugins share: a slow connection must not hold up the rest timer. */
    private final ExecutorService web = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        web.shutdown();
    }

    /** check() -> {version, url, size, sha256} of the newest version. .github/workflows/android.yml writes that file. */
    @PluginMethod
    public void check(PluginCall call) {
        web.execute(() -> {
            ByteArrayOutputStream json = new ByteArrayOutputStream();
            try (InputStream in = open(BuildConfig.UPDATES + "version.json")) {
                copy(in, json, null);
                call.resolve(new JSObject(json.toString("UTF-8")));
            } catch (IOException | JSONException e) {
                call.reject(e.toString());
            }
        });
    }

    /** install({version, url, size, sha256}). Sends "progress" events, {percent}, while it downloads. */
    @PluginMethod
    public void install(PluginCall call) {
        web.execute(() -> {
            File apk = new File(getContext().getCacheDir(), "update/chalk-and-iron.apk");
            try {
                String sha256 = call.getString("sha256");
                if (!sha256.equals(sha256(apk))) { // else it was downloaded before and only the installing is left
                    download(call.getString("url"), apk, call.getInt("size"));
                    if (!sha256.equals(sha256(apk))) throw new IOException("the download is damaged");
                }
                if (!MainActivity.onScreen) throw new IOException("the app is not on screen, so Android would not show its question");
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".files", apk);
                getActivity().startActivity(
                    new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                );
                call.resolve();
            } catch (IOException | ActivityNotFoundException e) {
                call.reject(e.toString());
            }
        });
    }

    private void download(String url, File apk, long size) throws IOException {
        apk.getParentFile().mkdirs();
        try (InputStream in = open(url); OutputStream out = new FileOutputStream(apk)) {
            int[] said = { -1 };
            copy(in, out, done -> {
                int percent = (int) (done * 100 / size / 10 * 10);
                if (percent != said[0]) notifyListeners("progress", new JSObject().put("percent", said[0] = percent));
            });
        }
    }

    private static InputStream open(String url) throws IOException {
        HttpURLConnection web = (HttpURLConnection) new URL(url).openConnection();
        web.setConnectTimeout(10000);
        web.setReadTimeout(20000);
        web.setUseCaches(false);
        web.setRequestProperty("User-Agent", "Chalk-and-Iron"); // Android's own would name the phone
        if (web.getResponseCode() != 200) throw new IOException("HTTP " + web.getResponseCode());
        return web.getInputStream();
    }

    private interface Progress {
        void at(long bytes);
    }

    private static void copy(InputStream in, OutputStream out, Progress progress) throws IOException {
        byte[] some = new byte[1 << 16];
        long done = 0;
        for (int n; (n = in.read(some)) > 0; ) {
            out.write(some, 0, n);
            done += n;
            if (progress != null) progress.at(done);
        }
    }

    private static String sha256(File file) throws IOException {
        if (!file.exists()) return "";
        try (InputStream in = new FileInputStream(file)) {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            byte[] some = new byte[1 << 16];
            for (int n; (n = in.read(some)) > 0; ) sha.update(some, 0, n);
            StringBuilder hex = new StringBuilder();
            for (byte b : sha.digest()) hex.append(String.format("%02x", b));
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IOException(e); // every phone has it
        }
    }
}
