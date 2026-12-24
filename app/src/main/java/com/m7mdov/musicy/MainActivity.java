package com.m7mdov.musicy;

import android.app.Activity;
import android.app.PendingIntent;
import android.app.RecoverableSecurityException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.ContentObserver;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.AudioManager;
import android.media.RingtoneManager;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.UUID;

public class MainActivity extends Activity {
    static final int REQ_PERM = 1, REQ_FILES = 10, REQ_TREE = 11, REQ_IMAGE = 12, REQ_TEXT = 13, REQ_SAVE = 14, REQ_DELETE = 15;
    static MainActivity live;
    WebView web;
    boolean visible;
    String pendingTag = "";
    String pendingSave;
    String pendingDeleteId;
    float density;
    int insTop, insBottom, insLeft, insRight, insKb;
    final Handler main = new Handler(Looper.getMainLooper());
    ContentObserver msObserver;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        live = this;
        density = getResources().getDisplayMetrics().density;
        Window w = getWindow();
        SharedPreferences sp = getSharedPreferences("ui", 0);
        boolean sysDark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        boolean dark = sp.getBoolean("dark", sysDark);
        int bg = sp.getInt("bg", dark ? 0xFF121214 : 0xFFFFFFFF);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) w.setNavigationBarContrastEnforced(false);
        w.getDecorView().setBackgroundColor(bg);
        applyBars(!dark);

        web = new WebView(this);
        web.setBackgroundColor(bg);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.addJavascriptInterface(new Bridge(), "MusicyNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return AssetServer.handle(MainActivity.this, req);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !AssetServer.HOST.equals(req.getUrl().getHost());
            }
        });
        web.setOnApplyWindowInsetsListener((v, ins) -> {
            insTop = Math.round(ins.getSystemWindowInsetTop() / density);
            insLeft = Math.round(ins.getSystemWindowInsetLeft() / density);
            insRight = Math.round(ins.getSystemWindowInsetRight() / density);
            int sb = ins.getSystemWindowInsetBottom();
            int stable = ins.getStableInsetBottom();
            insBottom = Math.round(Math.min(sb, stable) / density);
            insKb = Math.round(Math.max(0, sb - stable) / density);
            emit(insetsJson("insets"));
            return v.onApplyWindowInsets(ins);
        });
        setContentView(web);
        web.loadUrl("https://" + AssetServer.HOST + "/index.html");
        PlaybackService.listener = this::emit;

        msObserver = new ContentObserver(main) {
            final Runnable fire = () -> emit("{\"t\":\"msChanged\"}");
            @Override
            public void onChange(boolean selfChange) {
                main.removeCallbacks(fire);
                main.postDelayed(fire, 3000);
            }
        };
        try {
            getContentResolver().registerContentObserver(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, true, msObserver);
        } catch (Exception ignored) { }
        new Thread(() -> ArtCache.trim(MainActivity.this)).start();
    }

    String insetsJson(String t) {
        return "{\"t\":\"" + t + "\",\"top\":" + insTop + ",\"bottom\":" + insBottom + ",\"left\":" + insLeft + ",\"right\":" + insRight + ",\"kb\":" + insKb + "}";
    }

    void applyBars(boolean lightBg) {
        int f = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
        if (lightBg) {
            f |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) f |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        getWindow().getDecorView().setSystemUiVisibility(f);
    }

    void emit(final String json) {
        main.post(() -> {
            if (web != null) web.evaluateJavascript("window.__nativeEvent&&window.__nativeEvent(" + json + ")", null);
        });
    }

    void emitObj(JSONObject o) { emit(o.toString()); }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        emit("{\"t\":\"visible\",\"v\":true}");
    }

    @Override
    protected void onPause() {
        super.onPause();
        visible = false;
        emit("{\"t\":\"visible\",\"v\":false}");
    }

    @Override
    protected void onDestroy() {
        if (PlaybackService.listener != null) PlaybackService.listener = null;
        try { getContentResolver().unregisterContentObserver(msObserver); } catch (Exception ignored) { }
        if (live == this) live = null;
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("window.App&&window.App.back?String(window.App.back()):'false'", v -> {
            if (v == null || !v.contains("true")) moveTaskToBack(true);
        });
    }

    boolean hasMedia() {
        String p = Build.VERSION.SDK_INT >= 33 ? "android.permission.READ_MEDIA_AUDIO" : "android.permission.READ_EXTERNAL_STORAGE";
        return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        super.onRequestPermissionsResult(code, perms, res);
        if (code == REQ_PERM) emit("{\"t\":\"perm\",\"granted\":" + hasMedia() + "}");
    }

    static ArrayList<Uri> resultUris(Intent data) {
        ArrayList<Uri> out = new ArrayList<>();
        if (data == null) return out;
        ClipData cd = data.getClipData();
        if (cd != null) for (int i = 0; i < cd.getItemCount(); i++) out.add(cd.getItemAt(i).getUri());
        else if (data.getData() != null) out.add(data.getData());
        return out;
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        final String tag = pendingTag;
        if (req == REQ_DELETE) {
            emit("{\"t\":\"deleted\",\"ok\":" + (res == RESULT_OK) + ",\"id\":" + JSONObject.quote(pendingDeleteId == null ? "" : pendingDeleteId) + "}");
            return;
        }
        if (res != RESULT_OK || data == null) {
            emit("{\"t\":\"cancel\",\"tag\":" + JSONObject.quote(tag) + "}");
            return;
        }
        final ContentResolver cr = getContentResolver();
        if (req == REQ_FILES) {
            final ArrayList<Uri> uris = resultUris(data);
            new Thread(() -> {
                JSONArray arr = new JSONArray();
                int n = 0;
                for (Uri u : uris) {
                    try { cr.takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
                    arr.put(Meta.read(this, u));
                    if (++n % 5 == 0) emit("{\"t\":\"scanprog\",\"n\":" + n + "}");
                }
                try {
                    JSONObject o = new JSONObject();
                    o.put("t", "files"); o.put("tag", tag); o.put("items", arr);
                    emitObj(o);
                } catch (Exception ignored) { }
            }).start();
        } else if (req == REQ_TREE) {
            final Uri tree = data.getData();
            try { cr.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
            new Thread(() -> emitObj(Meta.scanTree(this, tree, new HashSet<>(), this::emit))).start();
        } else if (req == REQ_IMAGE) {
            final Uri u = data.getData();
            new Thread(() -> {
                try {
                    Bitmap bm = ArtCache.decodeUri(this, u, 800);
                    File dir = new File(getFilesDir(), "img");
                    dir.mkdirs();
                    String name = UUID.randomUUID().toString() + ".jpg";
                    try (FileOutputStream fo = new FileOutputStream(new File(dir, name))) {
                        bm.compress(Bitmap.CompressFormat.JPEG, 88, fo);
                    }
                    JSONObject o = new JSONObject();
                    o.put("t", "image"); o.put("tag", tag); o.put("url", "/img/" + name);
                    emitObj(o);
                } catch (Exception e) {
                    emit("{\"t\":\"cancel\",\"tag\":" + JSONObject.quote(tag) + "}");
                }
            }).start();
        } else if (req == REQ_TEXT) {
            final Uri u = data.getData();
            new Thread(() -> {
                try (InputStream in = cr.openInputStream(u)) {
                    byte[] buf = AssetServer.readAll(in, 4 * 1024 * 1024);
                    JSONObject o = new JSONObject();
                    o.put("t", "text"); o.put("tag", tag);
                    o.put("text", new String(buf, "UTF-8"));
                    o.put("name", Meta.displayName(this, u));
                    emitObj(o);
                } catch (Exception e) {
                    emit("{\"t\":\"cancel\",\"tag\":" + JSONObject.quote(tag) + "}");
                }
            }).start();
        } else if (req == REQ_SAVE) {
            final Uri u = data.getData();
            final String content = pendingSave;
            new Thread(() -> {
                boolean ok = false;
                try (OutputStream os = cr.openOutputStream(u, "wt")) {
                    os.write(content.getBytes("UTF-8"));
                    ok = true;
                } catch (Exception ignored) { }
                emit("{\"t\":\"saved\",\"ok\":" + ok + "}");
            }).start();
        }
    }

    void startPicker(Intent i, int req, String tag) {
        pendingTag = tag == null ? "" : tag;
        try { startActivityForResult(i, req); } catch (Exception e) { emit("{\"t\":\"cancel\",\"tag\":" + JSONObject.quote(pendingTag) + "}"); }
    }

    /* ======================= JS bridge ======================= */
    public class Bridge {
        @JavascriptInterface
        public String info() {
            try {
                JSONObject o = new JSONObject();
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                android.app.ActivityManager acm = (android.app.ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
                o.put("sdk", Build.VERSION.SDK_INT);
                o.put("lowRam", acm.isLowRamDevice() || acm.getMemoryClass() <= 128 || Runtime.getRuntime().availableProcessors() <= 4);
                o.put("cores", Runtime.getRuntime().availableProcessors());
                o.put("perm", hasMedia());
                o.put("top", insTop); o.put("bottom", insBottom); o.put("left", insLeft); o.put("right", insRight);
                o.put("sysDark", (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);
                o.put("vol", am.getStreamVolume(AudioManager.STREAM_MUSIC) / (float) Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)));
                o.put("online", isOnline());
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface public boolean isOnline() { return MainActivity.this.isOnline(); }
        @JavascriptInterface public boolean hasPermission() { return hasMedia(); }

        @JavascriptInterface
        public void requestPermission() {
            main.post(() -> {
                ArrayList<String> p = new ArrayList<>();
                if (Build.VERSION.SDK_INT >= 33) {
                    p.add("android.permission.READ_MEDIA_AUDIO");
                    p.add("android.permission.READ_MEDIA_VIDEO");
                    p.add("android.permission.POST_NOTIFICATIONS");
                } else p.add("android.permission.READ_EXTERNAL_STORAGE");
                requestPermissions(p.toArray(new String[0]), REQ_PERM);
            });
        }

        @JavascriptInterface
        public void scanLibrary(final double since) {
            new Thread(() -> emitObj(Meta.scanMediaStore(MainActivity.this, (long) since))).start();
        }

        @JavascriptInterface
        public void scanVideos() { new Thread(() -> emitObj(Meta.scanVideos(MainActivity.this))).start(); }

        @JavascriptInterface
        public void rescanTree(final String tree, final String knownJson) {
            new Thread(() -> {
                HashSet<String> known = new HashSet<>();
                try {
                    JSONArray a = new JSONArray(knownJson);
                    for (int i = 0; i < a.length(); i++) known.add(a.getString(i));
                } catch (Exception ignored) { }
                emitObj(Meta.scanTree(MainActivity.this, Uri.parse(tree), known, null));
            }).start();
        }

        @JavascriptInterface
        public void pickFiles(final String tag, final boolean multi) {
            main.post(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"audio/*", "video/*"});
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multi);
                startPicker(i, REQ_FILES, tag);
            });
        }

        @JavascriptInterface
        public void pickFolder() {
            main.post(() -> startPicker(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), REQ_TREE, "tree"));
        }

        @JavascriptInterface
        public void pickImage(final String tag) {
            main.post(() -> {
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.setType("image/*");
                startPicker(i, REQ_IMAGE, tag);
            });
        }

        @JavascriptInterface
        public void pickText(final String tag) {
            main.post(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                startPicker(i, REQ_TEXT, tag);
            });
        }

        @JavascriptInterface
        public void saveText(final String name, final String content) {
            main.post(() -> {
                pendingSave = content;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, name);
                startPicker(i, REQ_SAVE, "save");
            });
        }

        /* ---- player ---- */
        @JavascriptInterface public void setQueue(final String json, final int index, final double startMs, final boolean play) {
            PlaybackService.exec(MainActivity.this, s -> s.setQueue(json, index, (long) startMs, play));
        }
        @JavascriptInterface public void updateQueue(final String json, final int index) {
            PlaybackService.exec(MainActivity.this, s -> s.updateQueue(json, index));
        }
        @JavascriptInterface public void playIndex(final int i) { PlaybackService.exec(MainActivity.this, s -> s.playIndex(i)); }
        @JavascriptInterface public void toggle() { PlaybackService.exec(MainActivity.this, PlaybackService::toggle); }
        @JavascriptInterface public void play() { PlaybackService.exec(MainActivity.this, PlaybackService::resume); }
        @JavascriptInterface public void pause() { PlaybackService.exec(MainActivity.this, PlaybackService::pause); }
        @JavascriptInterface public void next() { PlaybackService.exec(MainActivity.this, PlaybackService::next); }
        @JavascriptInterface public void prev() { PlaybackService.exec(MainActivity.this, PlaybackService::prevForce); }
        @JavascriptInterface public void stop() { PlaybackService.exec(MainActivity.this, PlaybackService::stopAll); }
        @JavascriptInterface public void seek(final double ms) { PlaybackService.exec(MainActivity.this, s -> s.seek((long) ms)); }
        @JavascriptInterface public void setSpeed(final double v) { PlaybackService.exec(MainActivity.this, s -> s.setSpeed((float) v)); }
        @JavascriptInterface public void setRepeat(final int r) { PlaybackService.exec(MainActivity.this, s -> s.setRepeat(r)); }
        @JavascriptInterface public void setCrossfade(final int ms) { PlaybackService.exec(MainActivity.this, s -> s.setCrossfade(ms)); }
        @JavascriptInterface public void setAB(final double a, final double b) { PlaybackService.exec(MainActivity.this, s -> s.setAB((long) a, (long) b)); }
        @JavascriptInterface public void setSleep(final double ms, final boolean eot) { PlaybackService.exec(MainActivity.this, s -> s.setSleep((long) ms, eot)); }
        @JavascriptInterface public void setEq(final String json) { PlaybackService.exec(MainActivity.this, s -> s.setEq(json)); }
        @JavascriptInterface public void setNormalize(final boolean on) { PlaybackService.exec(MainActivity.this, s -> s.setNormalize(on)); }
        @JavascriptInterface public void setPure(final boolean on) { PlaybackService.exec(MainActivity.this, s -> s.setPure(on)); }
        @JavascriptInterface public void setFav(final boolean on) { PlaybackService.exec(MainActivity.this, s -> s.setFav(on)); }
        @JavascriptInterface public void setRadioMeta(final boolean on) { PlaybackService.exec(MainActivity.this, s -> s.icyEnabled = on); }
        @JavascriptInterface public void requestState() { PlaybackService.exec(MainActivity.this, PlaybackService::pushState); }
        @JavascriptInterface public void testStream(final String url, final String token) {
            PlaybackService.testStream(url, ok -> emit("{\"t\":\"test\",\"token\":" + JSONObject.quote(token) + ",\"ok\":" + ok + "}"));
        }
        @JavascriptInterface public String takeFavToggles() {
            SharedPreferences sp = getSharedPreferences("now", 0);
            String v = sp.getString("favq", "[]");
            sp.edit().putString("favq", "[]").apply();
            return v;
        }
        @JavascriptInterface public String savedSession() {
            return getSharedPreferences("now", 0).getString("session", "");
        }

        /* ---- system ---- */
        @JavascriptInterface
        public void setAppearance(final boolean dark, final int bg, final int accent) {
            getSharedPreferences("ui", 0).edit().putBoolean("dark", dark).putInt("bg", bg).apply();
            getSharedPreferences("now", 0).edit().putBoolean("dark", dark).putInt("accent", accent).apply();
            main.post(() -> {
                applyBars(!dark);
                if (web != null) web.setBackgroundColor(bg);
                getWindow().getDecorView().setBackgroundColor(bg);
                Widgets.updateAll(MainActivity.this);
            });
        }

        @JavascriptInterface
        public double getVolume() {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            return am.getStreamVolume(AudioManager.STREAM_MUSIC) / (double) Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
        }

        @JavascriptInterface
        public void setVolume(final double v) {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            am.setStreamVolume(AudioManager.STREAM_MUSIC, (int) Math.round(Math.max(0, Math.min(1, v)) * max), 0);
        }

        @JavascriptInterface
        public void haptic(final int kind) {
            main.post(() -> {
                if (web != null) web.performHapticFeedback(kind == 1 ? HapticFeedbackConstants.LONG_PRESS
                        : (Build.VERSION.SDK_INT >= 27 ? HapticFeedbackConstants.KEYBOARD_PRESS : HapticFeedbackConstants.VIRTUAL_KEY));
            });
        }

        @JavascriptInterface
        public String getClipboard() {
            final String[] out = {""};
            final Object lock = new Object();
            main.post(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm.hasPrimaryClip() && cm.getPrimaryClip().getItemCount() > 0) {
                        CharSequence t = cm.getPrimaryClip().getItemAt(0).coerceToText(MainActivity.this);
                        out[0] = t == null ? "" : t.toString();
                    }
                } catch (Exception ignored) { }
                synchronized (lock) { lock.notifyAll(); }
            });
            synchronized (lock) { try { lock.wait(1500); } catch (InterruptedException ignored) { } }
            return out[0];
        }

        @JavascriptInterface
        public void openOutputPicker() {
            main.post(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 31) {
                        Intent i = new Intent("com.android.systemui.action.LAUNCH_MEDIA_OUTPUT_DIALOG");
                        i.setPackage("com.android.systemui");
                        i.putExtra("package_name", getPackageName());
                        sendBroadcast(i);
                        return;
                    }
                } catch (Exception ignored) { }
                try { startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)); } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface
        public void openBackgroundSettings() {
            main.post(() -> {
                try {
                    Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()));
                    startActivity(i);
                } catch (Exception e) {
                    try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) { }
                }
            });
        }

        @JavascriptInterface
        public void setRingtone(final String uri, final String type, final String title) {
            if (Build.VERSION.SDK_INT >= 23 && !Settings.System.canWrite(MainActivity.this)) {
                main.post(() -> {
                    try { startActivity(new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) { }
                });
                emit("{\"t\":\"ringtone\",\"ok\":false,\"perm\":true}");
                return;
            }
            new Thread(() -> {
                boolean ok = false;
                try {
                    Uri target = Uri.parse(uri);
                    boolean alarm = "alarm".equals(type);
                    if (Build.VERSION.SDK_INT >= 29) {
                        ContentResolver cr = getContentResolver();
                        String mime = cr.getType(target);
                        if (mime == null) mime = "audio/mpeg";
                        ContentValues cv = new ContentValues();
                        cv.put(MediaStore.MediaColumns.DISPLAY_NAME, (title == null ? "Musicy" : title.replaceAll("[\\\\/:*?\"<>|]", " ")));
                        cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                        cv.put(MediaStore.MediaColumns.RELATIVE_PATH, alarm ? Environment.DIRECTORY_ALARMS : Environment.DIRECTORY_RINGTONES);
                        cv.put(alarm ? MediaStore.Audio.AudioColumns.IS_ALARM : MediaStore.Audio.AudioColumns.IS_RINGTONE, 1);
                        cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
                        Uri dst = cr.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, cv);
                        try (InputStream in = cr.openInputStream(target); OutputStream os = cr.openOutputStream(dst)) {
                            byte[] b = new byte[65536]; int r;
                            while ((r = in.read(b)) > 0) os.write(b, 0, r);
                        }
                        cv.clear();
                        cv.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        cr.update(dst, cv, null, null);
                        target = dst;
                    }
                    RingtoneManager.setActualDefaultRingtoneUri(MainActivity.this, alarm ? RingtoneManager.TYPE_ALARM : RingtoneManager.TYPE_RINGTONE, target);
                    ok = true;
                } catch (Exception ignored) { }
                emit("{\"t\":\"ringtone\",\"ok\":" + ok + "}");
            }).start();
        }

        @JavascriptInterface
        public void saveImage(final String base64, final boolean share) {
            new Thread(() -> {
                Uri dst = null;
                try {
                    byte[] png = Base64.decode(base64.substring(base64.indexOf(',') + 1), Base64.DEFAULT);
                    ContentResolver cr = getContentResolver();
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.MediaColumns.DISPLAY_NAME, "musicy-" + System.currentTimeMillis() + ".png");
                    cv.put(MediaStore.MediaColumns.MIME_TYPE, "image/png");
                    if (Build.VERSION.SDK_INT >= 29) cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Musicy");
                    dst = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
                    try (OutputStream os = cr.openOutputStream(dst)) { os.write(png); }
                } catch (Exception e) { dst = null; }
                final Uri fin = dst;
                emit("{\"t\":\"imageSaved\",\"ok\":" + (fin != null) + "}");
                if (fin != null && share) main.post(() -> {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("image/png");
                    i.putExtra(Intent.EXTRA_STREAM, fin);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    try { startActivity(Intent.createChooser(i, null)); } catch (Exception ignored) { }
                });
            }).start();
        }

        @JavascriptInterface
        public void deleteFile(final String id, final String uriStr) {
            pendingDeleteId = id;
            main.post(() -> {
                Uri u = Uri.parse(uriStr);
                try {
                    if (DocumentsContract.isDocumentUri(MainActivity.this, u)) {
                        boolean ok = DocumentsContract.deleteDocument(getContentResolver(), u);
                        emit("{\"t\":\"deleted\",\"ok\":" + ok + ",\"id\":" + JSONObject.quote(id) + "}");
                        return;
                    }
                    if (Build.VERSION.SDK_INT >= 30) {
                        ArrayList<Uri> l = new ArrayList<>();
                        l.add(u);
                        PendingIntent pi = MediaStore.createDeleteRequest(getContentResolver(), l);
                        startIntentSenderForResult(pi.getIntentSender(), REQ_DELETE, null, 0, 0, 0);
                        return;
                    }
                    int n = getContentResolver().delete(u, null, null);
                    emit("{\"t\":\"deleted\",\"ok\":" + (n > 0) + ",\"id\":" + JSONObject.quote(id) + "}");
                } catch (Exception e) {
                    if (Build.VERSION.SDK_INT >= 29 && e instanceof RecoverableSecurityException) {
                        try {
                            startIntentSenderForResult(((RecoverableSecurityException) e).getUserAction().getActionIntent().getIntentSender(), REQ_DELETE, null, 0, 0, 0);
                            return;
                        } catch (Exception ignored) { }
                    }
                    emit("{\"t\":\"deleted\",\"ok\":false,\"id\":" + JSONObject.quote(id) + "}");
                }
            });
        }
    }

    boolean isOnline() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkInfo ni = cm.getActiveNetworkInfo();
            return ni != null && ni.isConnected();
        } catch (Exception e) { return true; }
    }
}
