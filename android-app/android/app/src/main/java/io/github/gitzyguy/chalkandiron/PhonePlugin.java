package io.github.gitzyguy.chalkandiron;

import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.util.AtomicFile;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The share menu, the backup folder and the second copy of the data.
 * In the page: Capacitor.Plugins.Phone, used by native.js.
 */
@CapacitorPlugin(name = "Phone")
public class PhonePlugin extends Plugin {

    /** All plugins share one thread. A slow folder must not hold up the rest timer, so it gets its own. */
    private final ExecutorService folderWork = Executors.newSingleThreadExecutor();

    /* ---------- share menu ---------- */

    private String pickedAction;
    private boolean shared;

    private final BroadcastReceiver appPicked = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            shared = true;
        }
    };

    @Override
    public void load() {
        pickedAction = getContext().getPackageName() + ".SHARED";
        ContextCompat.registerReceiver(getContext(), appPicked, new IntentFilter(pickedAction), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void handleOnDestroy() {
        getContext().unregisterReceiver(appPicked);
        folderWork.shutdown();
    }

    /** The app that was picked now covers this one. (The share menu itself does not.) */
    @Override
    protected void handleOnStop() {
        shared = true;
    }

    /** share({title, text}) or share({title, name, type, data}) for a file -> {sent}: false if the menu was closed. */
    @PluginMethod
    public void share(PluginCall call) {
        String title = call.getString("title"), text = call.getString("text", ""), name = call.getString("name");
        Intent send = new Intent(Intent.ACTION_SEND).setType(call.getString("type", "text/plain")).putExtra(Intent.EXTRA_SUBJECT, title);
        if (!text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
        try {
            if (name != null) {
                File file = new File(getContext().getCacheDir(), "share/" + new File(name).getName());
                file.getParentFile().mkdirs();
                Files.write(file.toPath(), call.getString("data", "").getBytes(StandardCharsets.UTF_8));
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".files", file);
                send.putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(ClipData.newRawUri(null, uri));
            }
            Intent picked = new Intent(pickedAction).setPackage(getContext().getPackageName());
            PendingIntent tellMe = PendingIntent.getBroadcast(getContext(), 0, picked, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            shared = false;
            startActivityForResult(call, Intent.createChooser(send, title, tellMe.getIntentSender()), "shareClosed");
        } catch (IOException | ActivityNotFoundException e) {
            call.reject(e.toString());
        }
    }

    @ActivityCallback
    private void shareClosed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        // The news that an app was picked can arrive just after this.
        new Handler(Looper.getMainLooper()).postDelayed(() -> call.resolve(new JSObject().put("sent", shared)), 500);
    }

    /* ---------- backup folder ---------- */

    /** folder() -> {name}, or {} if none was picked. */
    @PluginMethod
    public void folder(PluginCall call) {
        call.resolve(new JSObject().put("name", prefs().getString("name", null)));
    }

    /** Lets you pick a folder; Android then remembers that the app may use it. -> {name}, or {} if you went back. */
    @PluginMethod
    public void pickFolder(PluginCall call) {
        Uri now = tree();
        Uri start = now != null ? inside(now) : DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Documents");
        try {
            startActivityForResult(call, new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).putExtra(DocumentsContract.EXTRA_INITIAL_URI, start), "folderPicked");
        } catch (ActivityNotFoundException e) {
            call.reject(e.toString());
        }
    }

    @ActivityCallback
    private void folderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri picked = result.getData() == null ? null : result.getData().getData();
        if (picked == null) {
            call.resolve(new JSObject());
            return;
        }
        folderWork.execute(() -> {
            try {
                Uri before = tree();
                resolver().takePersistableUriPermission(picked, READ_WRITE);
                if (before != null && !before.equals(picked)) release(before);
                String name = nameOf(picked);
                prefs().edit().putString("tree", picked.toString()).putString("name", name).commit();
                call.resolve(new JSObject().put("name", name));
            } catch (RuntimeException e) {
                call.reject(e.toString());
            }
        });
    }

    @PluginMethod
    public void forgetFolder(PluginCall call) {
        Uri tree = tree();
        if (tree != null) release(tree);
        prefs().edit().clear().commit();
        call.resolve();
    }

    /** saveToFolder({name, data}). A file that is already there under that name is replaced. */
    @PluginMethod
    public void saveToFolder(PluginCall call) {
        folderWork.execute(() -> {
            try {
                Uri tree = tree(), file = find(tree, call.getString("name"));
                if (file == null) file = DocumentsContract.createDocument(resolver(), inside(tree), "application/json", call.getString("name"));
                try (OutputStream out = resolver().openOutputStream(file, "wt")) {
                    out.write(call.getString("data").getBytes(StandardCharsets.UTF_8));
                }
                call.resolve();
            } catch (IOException | RuntimeException e) { // the folder is gone or full, or Android took the permission back
                call.reject(e.toString());
            }
        });
    }

    private static final int READ_WRITE = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private Uri tree() {
        String tree = prefs().getString("tree", null);
        return tree == null ? null : Uri.parse(tree);
    }

    private static Uri inside(Uri tree) {
        return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
    }

    private String nameOf(Uri tree) {
        try (Cursor c = resolver().query(inside(tree), new String[] { Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            return c != null && c.moveToFirst() ? c.getString(0) : "your folder";
        }
    }

    private Uri find(Uri tree, String name) {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        String[] columns = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME };
        try (Cursor c = resolver().query(children, columns, null, null, null)) {
            while (c != null && c.moveToNext()) {
                if (name.equals(c.getString(1))) return DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
            }
        }
        return null;
    }

    private void release(Uri tree) {
        try {
            resolver().releasePersistableUriPermission(tree, READ_WRITE);
        } catch (SecurityException e) {
            // Android had already dropped it
        }
    }

    private ContentResolver resolver() {
        return getContext().getContentResolver();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("backup-folder", Context.MODE_PRIVATE);
    }

    /* ---------- the second copy of the data ---------- */

    /** keepCopy({data}). Writes a new file first and then swaps it in, so there is always a whole one. */
    @PluginMethod
    public void keepCopy(PluginCall call) {
        AtomicFile file = copy();
        FileOutputStream out = null;
        try {
            out = file.startWrite();
            out.write(call.getString("data").getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
            call.resolve();
        } catch (IOException e) {
            file.failWrite(out);
            call.reject(e.toString());
        }
    }

    /** savedCopy() -> {data}, or {} if there is none. */
    @PluginMethod
    public void savedCopy(PluginCall call) {
        JSObject saved = new JSObject();
        try {
            saved.put("data", new String(copy().readFully(), StandardCharsets.UTF_8));
        } catch (IOException e) {
            // a new app: nothing saved yet
        }
        call.resolve(saved);
    }

    /** Also named in res/xml/backup_rules.xml and data_extraction_rules.xml. */
    private AtomicFile copy() {
        return new AtomicFile(new File(getContext().getFilesDir(), "state.json"));
    }
}
