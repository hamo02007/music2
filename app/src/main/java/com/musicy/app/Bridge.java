package com.musicy.app;

import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.media.RingtoneManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** All calls coming from the web UI. Player calls are always forwarded to the main thread. */
public class Bridge {
    interface Op { void run(PlaybackService s); }

    final MainActivity a;
    final WebView web;
    final Handler main = new Handler(Looper.getMainLooper());
    final ExecutorService io = Executors.newFixedThreadPool(3);
    final List<Op> pending = new ArrayList<>();
    volatile String insets = "24,24,0,0";
    volatile String scanJson = "[]";
    volatile boolean scanning = false;

    Bridge(MainActivity a, WebView web) {
        this.a = a;
        this.web = web;
    }

    void emit(String type, String payload) {
        final String js = "window.__nb&&window.__nb(" + JSONObject.quote(type) + "," + JSONObject.quote(payload == null ? "" : payload) + ")";
        main.post(() -> {
            try { web.evaluateJavascript(js, null); } catch (Exception ignored) {}
        });
    }

    void onServiceReady() {
        PlaybackService s = PlaybackService.I;
        if (s == null) { main.postDelayed(this::onServiceReady, 120); return; }
        PlaybackService.bridge = this;
        for (Op op : pending) op.run(s);
        pending.clear();
        emit("ready", "1");
    }

    private void on(Op op) {
        main.post(() -> {
            PlaybackService s = PlaybackService.I;
            if (s != null && PlaybackService.bridge == this) op.run(s);
            else pending.add(op);
        });
    }

    // ---------- system ----------
    @JavascriptInterface public String insets() { return insets; }
    @JavascriptInterface public boolean hasPerm() { return a.hasAudioPerm(); }
    @JavascriptInterface public void askPerm() { main.post(a::askPerms); }
    @JavascriptInterface public boolean sysDark() { return a.isSystemDark(); }
    @JavascriptInterface public boolean ready() { return PlaybackService.I != null && PlaybackService.bridge == this; }

    @JavascriptInterface public void haptic() {
        main.post(() -> web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP));
    }

    @JavascriptInterface public void saveUi(String bgHex, boolean light) {
        try {
            final int bg = Color.parseColor(bgHex);
            SharedPreferences p = a.getSharedPreferences("ui", 0);
            p.edit().putInt("bg", bg).putBoolean("light", light).apply();
            main.post(() -> { a.applyBars(bg, light); web.setBackgroundColor(bg); });
        } catch (Exception ignored) {}
    }

    @JavascriptInterface public boolean online() {
        try {
            ConnectivityManager cm = (ConnectivityManager) a.getSystemService(android.content.Context.CONNECTIVITY_SERVICE);
            NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) { return true; }
    }

    // ---------- library ----------
    @JavascriptInterface public void scan() {
        if (scanning) return;
        scanning = true;
        io.execute(() -> {
            try {
                scanJson = Library.scan(a, this);
                emit("scan", "ok");
            } catch (Exception e) {
                emit("scan", "fail");
            } finally { scanning = false; }
        });
    }
    @JavascriptInterface public String scanResult() { String s = scanJson; scanJson = "[]"; return s; }
    @JavascriptInterface public void pickFiles(boolean multi, String tag) { main.post(() -> a.pickFiles(multi, tag)); }
    @JavascriptInterface public void pickFolder() { main.post(a::pickFolder); }

    @JavascriptInterface public String setRingtone(String uri) {
        try {
            if (!Settings.System.canWrite(a)) {
                Intent i = new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:" + a.getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                a.startActivity(i);
                return "perm";
            }
            RingtoneManager.setActualDefaultRingtoneUri(a, RingtoneManager.TYPE_RINGTONE, Uri.parse(uri));
            return "ok";
        } catch (Exception e) { return "fail"; }
    }

    @JavascriptInterface public String setAlarm(String uri) {
        try {
            if (!Settings.System.canWrite(a)) return setRingtone(uri);
            RingtoneManager.setActualDefaultRingtoneUri(a, RingtoneManager.TYPE_ALARM, Uri.parse(uri));
            return "ok";
        } catch (Exception e) { return "fail"; }
    }

    // ---------- network (radio only) ----------
    @JavascriptInterface public void httpGet(String id, String url) {
        io.execute(() -> {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id);
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(10000);
                c.setRequestProperty("User-Agent", "Musicy/1.0");
                int code = c.getResponseCode();
                InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
                StringBuilder sb = new StringBuilder();
                if (in != null) {
                    BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
                    String line;
                    while ((line = r.readLine()) != null && sb.length() < 2_000_000) sb.append(line).append('\n');
                    r.close();
                }
                c.disconnect();
                o.put("ok", code < 400);
                o.put("body", sb.toString());
            } catch (Exception e) {
                try { o.put("ok", false); o.put("body", ""); } catch (Exception ignored) {}
            }
            emit("http", o.toString());
        });
    }

    @JavascriptInterface public void testStream(String id, String url) {
        io.execute(() -> {
            boolean ok = false;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(7000);
                c.setReadTimeout(7000);
                c.setInstanceFollowRedirects(true);
                c.setRequestProperty("User-Agent", "Musicy/1.0");
                c.setRequestProperty("Icy-MetaData", "0");
                int code = c.getResponseCode();
                String type = c.getContentType() == null ? "" : c.getContentType().toLowerCase();
                if (code < 400) {
                    InputStream in = c.getInputStream();
                    byte[] buf = new byte[2048];
                    int n = in.read(buf);
                    in.close();
                    ok = n > 0 && (type.contains("audio") || type.contains("mpegurl") || type.contains("octet") || type.contains("ogg")
                            || type.contains("aac") || type.contains("mpeg") || type.contains("scpls") || type.isEmpty()
                            || url.toLowerCase().contains(".m3u8"));
                }
                c.disconnect();
            } catch (Exception ignored) {}
            emit("test", id + "|" + (ok ? "1" : "0"));
        });
    }

    // ---------- playback ----------
    @JavascriptInterface public String state() { PlaybackService s = PlaybackService.I; return s == null ? "{}" : s.snap; }
    @JavascriptInterface public String queueIds() { PlaybackService s = PlaybackService.I; return s == null ? "[]" : s.ids; }

    @JavascriptInterface public void setQueue(String json, int index, double pos, boolean play) {
        on(s -> s.setQueue(json, index, (long) pos, play));
    }
    @JavascriptInterface public void setTail(int from, String json) { on(s -> s.setTail(from, json)); }
    @JavascriptInterface public void insert(int at, String itemJson) { on(s -> s.insert(at, itemJson)); }
    @JavascriptInterface public void replace(int at, String itemJson, boolean play) { on(s -> s.replace(at, itemJson, play)); }
    @JavascriptInterface public void move(int from, int to) { on(s -> s.move(from, to)); }
    @JavascriptInterface public void remove(int at) { on(s -> s.removeAt(at)); }
    @JavascriptInterface public void play() { on(PlaybackService::play); }
    @JavascriptInterface public void pause() { on(s -> s.player.pause()); }
    @JavascriptInterface public void next() { on(s -> { if (s.player.hasNextMediaItem()) s.player.seekToNextMediaItem(); }); }
    @JavascriptInterface public void prev() { on(s -> s.player.seekToPreviousMediaItem()); }
    @JavascriptInterface public void restart() { on(s -> s.player.seekTo(0)); }
    @JavascriptInterface public void skip(int i) { on(s -> s.skip(i)); }
    @JavascriptInterface public void seek(double ms) { on(s -> s.player.seekTo((long) ms)); }
    @JavascriptInterface public void setSpeed(float sp) { on(s -> s.setSpeed(sp)); }
    @JavascriptInterface public void setRepeat(int mode) { on(s -> s.player.setRepeatMode(mode)); }
    @JavascriptInterface public void setFade(int ms) { on(s -> s.fadeMs = ms); }
    @JavascriptInterface public void setPure(boolean pure) { on(s -> s.setPure(pure)); }
    @JavascriptInterface public void sleep(int minutes, boolean endOfSong) { on(s -> s.sleep(minutes, endOfSong)); }
    @JavascriptInterface public void sleepAdd(int minutes) { on(s -> s.sleepAdd(minutes)); }
    @JavascriptInterface public void sleepCancel() { on(s -> s.sleep(0, false)); }

    // ---------- equalizer ----------
    @JavascriptInterface public String eqInfo() { PlaybackService s = PlaybackService.I; return s == null ? "{}" : s.eqInfo(); }
    @JavascriptInterface public void eqEnable(boolean on) { on(s -> s.eqEnable(on)); }
    @JavascriptInterface public void eqBand(int band, int level) { on(s -> s.eqBand(band, level)); }
    @JavascriptInterface public void eqPreset(int preset) { on(s -> s.eqPreset(preset)); }
    @JavascriptInterface public void eqRestore(String json) { on(s -> s.eqRestore(json)); }

    static String arr(List<String> l) { return new JSONArray(l).toString(); }
}
