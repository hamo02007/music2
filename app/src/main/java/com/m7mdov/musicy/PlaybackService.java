package com.m7mdov.musicy;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.KeyEvent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;

/**
 * Unified audio engine: local files (gapless / crossfade, speed with natural pitch, EQ, A-B repeat,
 * sleep timer with fade-out) and live radio (silent fallback URLs, auto-reconnect 2s/4s/8s),
 * plus MediaSession, lock screen / notification, headset & car buttons and widgets.
 */
public class PlaybackService extends Service {
    interface Listener { void on(String json); }
    interface Cmd { void run(PlaybackService s); }
    interface TestCb { void done(boolean ok); }

    static volatile PlaybackService instance;
    static volatile Listener listener;
    static final ArrayList<Cmd> pending = new ArrayList<>();
    static final Handler H = new Handler(Looper.getMainLooper());

    static final String CH = "playback";
    static final int NID = 7;
    static final String A_TOGGLE = "musicy.TOGGLE", A_NEXT = "musicy.NEXT", A_PREV = "musicy.PREV", A_FAV = "musicy.FAV", A_STOP = "musicy.STOP";

    static final class Item {
        String id, uri, title, artist, album, art;
        long dur;
        boolean radio, fav;
        String[] urls;
    }

    final ArrayList<Item> queue = new ArrayList<>();
    int index = -1;
    int repeat = 0; // 0 off, 1 all, 2 one
    MediaPlayer cur, nxt;
    int nextFor = -1;
    boolean nextPrepared, preparing, playing, fading, buffering;
    long fadeStart;
    float speed = 1f;
    int xfadeMs = 0;
    long abA = -1, abB = -1;
    long sleepAt = 0;
    boolean sleepEndOfTrack;
    float duck = 1f, fadeVol = 1f;
    int sessionId;
    Equalizer eq;
    LoudnessEnhancer loud;
    boolean pure, normalize;
    String eqJson = "";
    MediaSession session;
    AudioManager am;
    AudioFocusRequest afr;
    boolean resumeOnFocus, noisyRegistered, foreground;
    int errCount;
    long lastEmit, lastSave;
    Bitmap artBmp;
    String artFor = "";
    String radioMeta = "";
    int radioUrl, radioAttempt;
    long radioStarted;
    volatile boolean icyEnabled = true;
    volatile int icyToken;
    int clicks;
    PowerManager.WakeLock wake;

    static void exec(Context c, Cmd cmd) {
        H.post(() -> {
            if (instance != null) { cmd.run(instance); return; }
            pending.add(cmd);
            try { c.startService(new Intent(c, PlaybackService.class)); } catch (Exception ignored) { }
        });
    }

    static void emit(String json) {
        Listener l = listener;
        if (l != null) l.on(json);
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        sessionId = am.generateAudioSessionId();
        try { eq = new Equalizer(0, sessionId); } catch (Throwable t) { eq = null; }
        try { loud = new LoudnessEnhancer(sessionId); } catch (Throwable t) { loud = null; }
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CH, "التشغيل", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(ch);
        }
        session = new MediaSession(this, "Musicy");
        session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { resume(); }
            @Override public void onPause() { pause(); }
            @Override public void onSkipToNext() { next(); }
            @Override public void onSkipToPrevious() { prev(); }
            @Override public void onStop() { pause(); }
            @Override public void onSeekTo(long pos) { seek(pos); }
            @Override public void onCustomAction(String action, android.os.Bundle extras) { if ("fav".equals(action)) toggleFavFromSystem(); }
            @Override public boolean onMediaButtonEvent(Intent intent) {
                KeyEvent ke = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                if (ke != null && (ke.getKeyCode() == KeyEvent.KEYCODE_HEADSETHOOK || ke.getKeyCode() == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)) {
                    if (ke.getAction() == KeyEvent.ACTION_DOWN && ke.getRepeatCount() == 0) {
                        clicks++;
                        H.removeCallbacks(clickRun);
                        H.postDelayed(clickRun, 450);
                    }
                    return true;
                }
                return super.onMediaButtonEvent(intent);
            }
        });
        session.setActive(true);
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "musicy:play");
        wake.setReferenceCounted(false);
        restore();
        ArrayList<Cmd> p = new ArrayList<>(pending);
        pending.clear();
        for (Cmd c : p) c.run(this);
    }

    final Runnable clickRun = () -> {
        int n = clicks;
        clicks = 0;
        if (n >= 3) prevForce();
        else if (n == 2) next();
        else toggle();
    };

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent == null ? null : intent.getAction();
        if (a != null) {
            if (queue.isEmpty()) restore();
            if (queue.isEmpty()) {
                goForeground();
                stopForegroundCompat(true);
                stopSelf();
                return START_NOT_STICKY;
            }
            goForeground();
            switch (a) {
                case A_TOGGLE: toggle(); break;
                case A_NEXT: next(); break;
                case A_PREV: prevForce(); break;
                case A_FAV: toggleFavFromSystem(); break;
                case A_STOP: pause(); stopForegroundCompat(true); break;
            }
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        savePos(true);
        releaseAll();
        try { session.release(); } catch (Exception ignored) { }
        try { if (eq != null) eq.release(); } catch (Exception ignored) { }
        try { if (loud != null) loud.release(); } catch (Exception ignored) { }
        unregisterNoisy();
        if (wake.isHeld()) wake.release();
        instance = null;
        super.onDestroy();
    }

    /* ---------------- queue ---------------- */
    static Item parseItem(JSONObject o) {
        Item it = new Item();
        it.id = o.optString("id");
        it.uri = o.optString("uri");
        it.title = o.optString("title");
        it.artist = o.optString("artist");
        it.album = o.optString("album");
        it.art = o.optString("art");
        it.dur = o.optLong("dur");
        it.radio = o.optBoolean("radio");
        it.fav = o.optBoolean("fav");
        JSONArray u = o.optJSONArray("urls");
        if (u != null) {
            it.urls = new String[u.length()];
            for (int i = 0; i < u.length(); i++) it.urls[i] = u.optString(i);
        } else it.urls = new String[]{it.uri};
        return it;
    }

    void parseQueue(String json) {
        queue.clear();
        try {
            JSONArray a = new JSONArray(json);
            for (int i = 0; i < a.length(); i++) queue.add(parseItem(a.getJSONObject(i)));
        } catch (Exception ignored) { }
    }

    Item current() { return index >= 0 && index < queue.size() ? queue.get(index) : null; }

    void setQueue(String json, int idx, long startMs, boolean play) {
        parseQueue(json);
        index = Math.max(0, Math.min(idx, queue.size() - 1));
        errCount = 0;
        abA = abB = -1;
        saveQueue(json);
        if (queue.isEmpty()) { stopAll(); return; }
        loadCurrent(startMs, play);
    }

    void updateQueue(String json, int idx) {
        Item before = current();
        parseQueue(json);
        index = Math.max(0, Math.min(idx, queue.size() - 1));
        saveQueue(json);
        Item now = current();
        if (before == null || now == null || !before.id.equals(now.id)) { loadCurrent(0, playing); return; }
        if (!fading) { releaseNext(); prepareNext(); }
        pushState();
    }

    void playIndex(int i) {
        if (i < 0 || i >= queue.size()) return;
        index = i;
        abA = abB = -1;
        loadCurrent(0, true);
    }

    int nextIndex() {
        if (index + 1 < queue.size()) return index + 1;
        return repeat == 1 && !queue.isEmpty() ? 0 : -1;
    }

    MediaPlayer newPlayer() {
        MediaPlayer mp = new MediaPlayer();
        mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
        try { mp.setAudioSessionId(sessionId); } catch (Exception ignored) { }
        mp.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
        return mp;
    }

    void releaseNext() {
        try { if (cur != null) cur.setNextMediaPlayer(null); } catch (Exception ignored) { }
        if (nxt != null) { try { nxt.release(); } catch (Exception ignored) { } }
        nxt = null;
        nextPrepared = false;
        nextFor = -1;
    }

    void releaseAll() {
        icyToken++;
        H.removeCallbacks(radioTimeout);
        H.removeCallbacks(reconnect);
        releaseNext();
        fading = false;
        if (cur != null) { try { cur.release(); } catch (Exception ignored) { } }
        cur = null;
        preparing = false;
        buffering = false;
    }

    void loadCurrent(final long startMs, final boolean autoplay) {
        releaseAll();
        Item it = current();
        if (it == null) return;
        radioMeta = "";
        updateMeta();
        if (it.radio) { radioAttempt = 0; startRadio(preferredUrl(it), autoplay); return; }
        final MediaPlayer mp = newPlayer();
        cur = mp;
        preparing = true;
        try { mp.setDataSource(this, Uri.parse(it.uri)); } catch (Exception e) { preparing = false; trackError(); return; }
        mp.setOnPreparedListener(p -> {
            if (p != cur) return;
            preparing = false;
            errCount = 0;
            p.setLooping(repeat == 2);
            if (startMs > 0) p.seekTo((int) startMs);
            if (autoplay) startPlayback(); else pushState();
            prepareNext();
        });
        mp.setOnErrorListener((p, w, x) -> {
            if (p == cur) { preparing = false; trackError(); }
            return true;
        });
        mp.setOnCompletionListener(this::onCompletion);
        mp.prepareAsync();
        playing = autoplay;
        pushState();
    }

    void trackError() {
        Item it = current();
        if (it != null) emit("{\"t\":\"err\",\"id\":" + JSONObject.quote(it.id) + "}");
        int ni = nextIndex();
        if (ni < 0 || ni == index || ++errCount > 5) { playing = false; pushState(); return; }
        index = ni;
        loadCurrent(0, true);
    }

    void prepareNext() {
        releaseNext();
        Item c = current();
        int ni = nextIndex();
        if (c == null || c.radio || ni < 0 || sleepEndOfTrack || repeat == 2) return;
        Item it = queue.get(ni);
        if (it.radio) return;
        final MediaPlayer mp = newPlayer();
        nxt = mp;
        nextFor = ni;
        try { mp.setDataSource(this, Uri.parse(it.uri)); } catch (Exception e) { releaseNext(); return; }
        mp.setOnPreparedListener(p -> {
            if (p != nxt) return;
            nextPrepared = true;
            if (xfadeMs == 0 && cur != null) { try { cur.setNextMediaPlayer(p); } catch (Exception ignored) { } }
        });
        mp.setOnErrorListener((p, w, x) -> { if (p == nxt) releaseNext(); return true; });
        mp.setOnCompletionListener(this::onCompletion);
        mp.prepareAsync();
    }

    void onCompletion(MediaPlayer mp) {
        if (mp != cur) return;
        Item it = current();
        if (it != null && it.radio) { radioDropped(); return; }
        if (fading) { finishFade(); return; }
        if (sleepEndOfTrack) {
            sleepEndOfTrack = false;
            releaseNext();
            playing = false;
            savePos(true);
            pushState();
            emit("{\"t\":\"sleepdone\"}");
            return;
        }
        if (nxt != null && nextPrepared && xfadeMs == 0 && nextFor == nextIndex()) {
            MediaPlayer old = cur;
            cur = nxt;
            nxt = null;
            nextPrepared = false;
            index = nextFor;
            nextFor = -1;
            try { old.release(); } catch (Exception ignored) { }
            if (!cur.isPlaying()) { try { cur.start(); } catch (Exception ignored) { } }
            applySpeed();
            applyVolume();
            abA = abB = -1;
            trackChanged();
            prepareNext();
            return;
        }
        int ni = nextIndex();
        if (ni < 0) {
            playing = false;
            try { cur.seekTo(0); } catch (Exception ignored) { }
            pushState();
            emit("{\"t\":\"ended\"}");
            return;
        }
        index = ni;
        abA = abB = -1;
        loadCurrent(0, true);
    }

    void trackChanged() {
        updateMeta();
        pushState();
        Item it = current();
        if (it != null) emit("{\"t\":\"index\",\"i\":" + index + ",\"id\":" + JSONObject.quote(it.id) + "}");
        savePos(true);
    }

    /* ---------------- transport ---------------- */
    boolean requestFocus() {
        if (Build.VERSION.SDK_INT >= 26) {
            if (afr == null) afr = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setOnAudioFocusChangeListener(focus, H).build();
            return am.requestAudioFocus(afr) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        }
        return am.requestAudioFocus(focus, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    final AudioManager.OnAudioFocusChangeListener focus = change -> {
        switch (change) {
            case AudioManager.AUDIOFOCUS_LOSS: resumeOnFocus = false; pause(); break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT: if (playing) { pause(); resumeOnFocus = true; } break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK: duck = 0.3f; applyVolume(); break;
            case AudioManager.AUDIOFOCUS_GAIN:
                duck = 1f; applyVolume();
                if (resumeOnFocus) { resumeOnFocus = false; resume(); }
                break;
        }
    };

    final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(i.getAction())) pause();
        }
    };

    void registerNoisy() {
        if (noisyRegistered) return;
        IntentFilter f = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisy, f);
        noisyRegistered = true;
    }

    void unregisterNoisy() {
        if (!noisyRegistered) return;
        try { unregisterReceiver(noisy); } catch (Exception ignored) { }
        noisyRegistered = false;
    }

    void startPlayback() {
        if (cur == null) return;
        requestFocus();
        try { cur.start(); } catch (Exception e) { return; }
        playing = true;
        applySpeed();
        applyVolume();
        registerNoisy();
        if (!wake.isHeld()) wake.acquire();
        goForeground();
        H.removeCallbacks(dropForeground);
        scheduleTick();
        pushState();
    }

    void resume() {
        Item it = current();
        if (it == null) return;
        if (cur == null) {
            if (it.radio) { radioAttempt = 0; startRadio(preferredUrl(it), true); }
            else loadCurrent(getSharedPreferences("now", 0).getLong("pos", 0), true);
            return;
        }
        if (preparing) { playing = true; pushState(); return; }
        if (it.radio) { loadCurrent(0, true); return; }
        startPlayback();
    }

    void pause() {
        playing = false;
        resumeOnFocus = resumeOnFocus && current() != null;
        Item it = current();
        if (cur != null) {
            if (it != null && it.radio) releaseAll();
            else { try { if (cur.isPlaying()) cur.pause(); } catch (Exception ignored) { } }
        }
        if (fading) finishFade();
        if (wake.isHeld()) wake.release();
        savePos(true);
        pushState();
        H.removeCallbacks(dropForeground);
        H.postDelayed(dropForeground, 30 * 60 * 1000L);
    }

    final Runnable dropForeground = () -> { if (!playing) stopForegroundCompat(false); };

    void toggle() { if (playing) pause(); else resume(); }

    void next() {
        Item it = current();
        if (it != null && it.radio && queue.size() <= 1) return;
        int ni = nextIndex();
        if (ni < 0) ni = 0;
        if (queue.isEmpty()) return;
        index = ni;
        abA = abB = -1;
        loadCurrent(0, true);
    }

    void prev() {
        if (pos() > 3000) { seek(0); return; }
        prevForce();
    }

    void prevForce() {
        if (pos() > 3000) { seek(0); return; }
        if (queue.isEmpty()) return;
        int pi = index - 1;
        if (pi < 0) pi = repeat == 1 ? queue.size() - 1 : 0;
        index = pi;
        abA = abB = -1;
        loadCurrent(0, true);
    }

    void stopAll() {
        playing = false;
        releaseAll();
        pushState();
        stopForegroundCompat(true);
    }

    void seek(long ms) {
        Item it = current();
        if (cur == null || preparing || it == null || it.radio) return;
        try { cur.seekTo((int) ms); } catch (Exception ignored) { }
        if (fading) finishFade();
        else if (xfadeMs > 0 && nxt != null) { /* keep prepared next */ }
        pushState();
    }

    long pos() { try { return cur != null && !preparing ? cur.getCurrentPosition() : 0; } catch (Exception e) { return 0; } }
    long dur() {
        Item it = current();
        try { if (cur != null && !preparing) { long d = cur.getDuration(); if (d > 0) return d; } } catch (Exception ignored) { }
        return it == null ? 0 : it.dur;
    }

    /* ---------------- effects ---------------- */
    void setSpeed(float s) { speed = Math.max(0.5f, Math.min(2f, s)); applySpeed(); pushState(); }

    void applySpeed() {
        Item it = current();
        if (cur == null || !playing || it == null || it.radio || preparing) return;
        if (Build.VERSION.SDK_INT >= 23) {
            try {
                PlaybackParams p = cur.getPlaybackParams();
                p.setSpeed(pure ? 1f : speed);
                p.setPitch(1f);
                cur.setPlaybackParams(p);
            } catch (Exception ignored) { }
        }
    }

    void setRepeat(int r) {
        repeat = r;
        try { if (cur != null && !preparing) cur.setLooping(r == 2); } catch (Exception ignored) { }
        if (!fading) prepareNext();
    }

    void setCrossfade(int ms) {
        int v = pure ? 0 : Math.max(0, Math.min(12000, ms));
        if (v == xfadeMs) return;
        xfadeMs = v;
        if (!fading) prepareNext();
    }

    void setAB(long a, long b) { abA = a; abB = b; }

    void setSleep(long ms, boolean eot) {
        sleepEndOfTrack = eot;
        sleepAt = ms > 0 ? SystemClock.elapsedRealtime() + ms : 0;
        if (!eot && ms <= 0) { fadeVol = 1f; applyVolume(); }
        if (eot) releaseNext();
        else if (!fading && nxt == null) prepareNext();
        scheduleTick();
    }

    float vol() { return duck * fadeVol; }

    void applyVolume() {
        if (fading) return;
        float v = vol();
        try { if (cur != null) cur.setVolume(v, v); } catch (Exception ignored) { }
    }

    void setEq(String json) {
        eqJson = json;
        applyEq();
    }

    void applyEq() {
        if (eq == null) return;
        try {
            if (pure) { eq.setEnabled(false); return; }
            JSONObject o = new JSONObject(eqJson.isEmpty() ? "{}" : eqJson);
            JSONArray g = o.optJSONArray("gains");
            double vocal = o.optDouble("vocal", 0);
            boolean any = vocal > 0.01;
            double[] gains = new double[5];
            double[] freqs = {60, 230, 910, 3600, 14000};
            for (int i = 0; i < 5; i++) { gains[i] = g == null ? 0 : g.optDouble(i, 0); if (Math.abs(gains[i]) > 0.01) any = true; }
            short n = eq.getNumberOfBands();
            short[] range = eq.getBandLevelRange();
            for (short b = 0; b < n; b++) {
                double f = eq.getCenterFreq(b) / 1000.0;
                int best = 0;
                double bd = Double.MAX_VALUE;
                for (int i = 0; i < 5; i++) {
                    double d = Math.abs(Math.log(f / freqs[i]));
                    if (d < bd) { bd = d; best = i; }
                }
                double db = gains[best];
                if (f >= 400 && f <= 4500) db -= 12 * vocal;
                int mb = (int) Math.round(db * 100);
                mb = Math.max(range[0], Math.min(range[1], mb));
                eq.setBandLevel(b, (short) mb);
            }
            eq.setEnabled(any);
        } catch (Exception ignored) { }
    }

    void setNormalize(boolean on) {
        normalize = on;
        try { if (loud != null) { loud.setTargetGain(on && !pure ? 300 : 0); loud.setEnabled(on && !pure); } } catch (Exception ignored) { }
    }

    void setPure(boolean on) {
        pure = on;
        if (on) setCrossfade(0);
        applyEq();
        setNormalize(normalize);
        applySpeed();
    }

    void setFav(boolean on) {
        Item it = current();
        if (it != null) it.fav = on;
        updateSessionState();
        updateNotification();
    }

    void toggleFavFromSystem() {
        Item it = current();
        if (it == null) return;
        it.fav = !it.fav;
        if (listener != null) emit("{\"t\":\"fav\",\"id\":" + JSONObject.quote(it.id) + ",\"on\":" + it.fav + "}");
        else {
            SharedPreferences sp = getSharedPreferences("now", 0);
            try {
                JSONArray a = new JSONArray(sp.getString("favq", "[]"));
                a.put(it.id);
                sp.edit().putString("favq", a.toString()).apply();
            } catch (Exception ignored) { }
        }
        updateSessionState();
        updateNotification();
    }

    /* ---------------- crossfade ---------------- */
    void startFade() {
        if (nxt == null || !nextPrepared) return;
        try {
            nxt.setVolume(0, 0);
            nxt.start();
            if (Build.VERSION.SDK_INT >= 23 && !pure) {
                PlaybackParams p = nxt.getPlaybackParams();
                p.setSpeed(speed);
                p.setPitch(1f);
                nxt.setPlaybackParams(p);
            }
            fading = true;
            fadeStart = SystemClock.elapsedRealtime();
        } catch (Exception e) { fading = false; }
    }

    void stepFade() {
        float t = Math.min(1f, (SystemClock.elapsedRealtime() - fadeStart) / (float) Math.max(1, xfadeMs));
        float v = vol();
        try {
            cur.setVolume((1 - t) * v, (1 - t) * v);
            nxt.setVolume(t * v, t * v);
        } catch (Exception ignored) { }
        if (t >= 1f) finishFade();
    }

    void finishFade() {
        if (!fading) return;
        fading = false;
        MediaPlayer old = cur;
        cur = nxt;
        nxt = null;
        nextPrepared = false;
        index = nextFor >= 0 ? nextFor : nextIndex();
        nextFor = -1;
        try { old.release(); } catch (Exception ignored) { }
        if (cur != null && !playing) { try { cur.pause(); } catch (Exception ignored) { } }
        applyVolume();
        abA = abB = -1;
        trackChanged();
        prepareNext();
    }

    /* ---------------- ticker ---------------- */
    final Runnable tick = new Runnable() {
        @Override public void run() {
            onTick();
            if (playing || fading || sleepAt > 0) H.postDelayed(this, fading ? 50 : 250);
        }
    };

    void scheduleTick() { H.removeCallbacks(tick); H.post(tick); }

    void onTick() {
        long now = SystemClock.elapsedRealtime();
        if (sleepAt > 0) {
            long rem = sleepAt - now;
            if (rem <= 0) {
                sleepAt = 0;
                pause();
                fadeVol = 1f;
                applyVolume();
                emit("{\"t\":\"sleepdone\"}");
                return;
            }
            float f = rem < 15000 ? rem / 15000f : 1f;
            if (f != fadeVol) { fadeVol = f; applyVolume(); }
        }
        if (fading) { stepFade(); return; }
        Item it = current();
        if (cur == null || preparing || it == null || !playing) return;
        long p = pos(), d = dur();
        if (!it.radio) {
            if (abB > 0 && abA >= 0 && p >= abB) { try { cur.seekTo((int) abA); } catch (Exception ignored) { } }
            else if (xfadeMs > 0 && repeat != 2 && abB < 0 && !sleepEndOfTrack && d > xfadeMs * 2L && p >= d - xfadeMs && nxt != null && nextPrepared) startFade();
        }
        if (now - lastEmit >= 500) {
            lastEmit = now;
            emit("{\"t\":\"pos\",\"pos\":" + (it.radio ? now - radioStarted : p) + ",\"dur\":" + (it.radio ? 0 : d) + "}");
        }
        if (now - lastSave >= 2000) { lastSave = now; savePos(false); }
    }

    /* ---------------- radio ---------------- */
    int preferredUrl(Item it) {
        String good = getSharedPreferences("radio", 0).getString(it.id, null);
        if (good != null) for (int i = 0; i < it.urls.length; i++) if (good.equals(it.urls[i])) return i;
        return 0;
    }

    final Runnable radioTimeout = () -> {
        Item it = current();
        if (it == null || !it.radio || !preparing) return;
        if (cur != null) { try { cur.release(); } catch (Exception ignored) { } cur = null; }
        preparing = false;
        tryNextUrl();
    };

    int radioTried;

    void startRadio(int urlIdx, boolean autoplay) {
        Item it = current();
        if (it == null) return;
        radioUrl = urlIdx;
        radioTried = 0;
        openRadio(autoplay);
    }

    void openRadio(final boolean autoplay) {
        final Item it = current();
        if (it == null) return;
        if (it.urls.length == 0) { radioFail(); return; }
        String url = it.urls[radioUrl % it.urls.length];
        final MediaPlayer mp = newPlayer();
        cur = mp;
        preparing = true;
        buffering = true;
        playing = autoplay;
        pushState();
        try { mp.setDataSource(url); } catch (Exception e) { cur = null; preparing = false; tryNextUrl(); return; }
        mp.setOnPreparedListener(p -> {
            if (p != cur) return;
            H.removeCallbacks(radioTimeout);
            preparing = false;
            buffering = false;
            radioAttempt = 0;
            radioStarted = SystemClock.elapsedRealtime();
            String good = it.urls[radioUrl % it.urls.length];
            getSharedPreferences("radio", 0).edit().putString(it.id, good).apply();
            emit("{\"t\":\"radio\",\"ok\":true,\"id\":" + JSONObject.quote(it.id) + "}");
            if (playing) startPlayback(); else pushState();
            startIcy(good);
        });
        mp.setOnErrorListener((p, w, x) -> {
            if (p != cur) return true;
            H.removeCallbacks(radioTimeout);
            boolean wasPlaying = !preparing;
            try { p.release(); } catch (Exception ignored) { }
            cur = null;
            preparing = false;
            if (wasPlaying) radioDropped(); else tryNextUrl();
            return true;
        });
        mp.setOnInfoListener((p, what, extra) -> {
            if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) { buffering = true; pushState(); }
            else if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END) { buffering = false; pushState(); }
            return false;
        });
        mp.setOnCompletionListener(this::onCompletion);
        H.postDelayed(radioTimeout, 5000);
        try { mp.prepareAsync(); } catch (Exception e) { H.removeCallbacks(radioTimeout); cur = null; preparing = false; tryNextUrl(); }
    }

    void tryNextUrl() {
        Item it = current();
        if (it == null) return;
        radioTried++;
        if (radioTried < it.urls.length) { radioUrl = (radioUrl + 1) % it.urls.length; openRadio(playing); return; }
        if (radioAttempt > 0 && radioAttempt < 3) { scheduleReconnect(); return; }
        radioFail();
    }

    void radioFail() {
        Item it = current();
        playing = false;
        buffering = false;
        releaseAll();
        pushState();
        emit("{\"t\":\"radio\",\"ok\":false,\"id\":" + JSONObject.quote(it == null ? "" : it.id) + "}");
    }

    final Runnable reconnect = () -> {
        Item it = current();
        if (it == null || !it.radio || !playing) return;
        radioTried = 0;
        openRadio(true);
    };

    void radioDropped() {
        icyToken++;
        if (cur != null) { try { cur.release(); } catch (Exception ignored) { } cur = null; }
        if (!playing) return;
        if (radioAttempt >= 3) { radioFail(); return; }
        scheduleReconnect();
    }

    void scheduleReconnect() {
        radioAttempt++;
        buffering = true;
        pushState();
        H.removeCallbacks(reconnect);
        H.postDelayed(reconnect, 2000L << (radioAttempt - 1));
    }

    /** Reads only the now-playing title from the stream every ~25s (tiny request, then closes). */
    void startIcy(final String url) {
        final int token = ++icyToken;
        if (!icyEnabled) return;
        new Thread(() -> {
            while (token == icyToken) {
                String title = readIcy(url);
                if (token != icyToken) break;
                if (title != null && !title.equals(radioMeta)) {
                    final String t = title;
                    H.post(() -> {
                        if (token != icyToken) return;
                        radioMeta = t;
                        emit("{\"t\":\"meta\",\"text\":" + JSONObject.quote(t) + "}");
                        updateMeta();
                    });
                }
                if (title == null) break;
                try { Thread.sleep(25000); } catch (InterruptedException e) { break; }
            }
        }).start();
    }

    static String readIcy(String url) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setRequestProperty("Icy-MetaData", "1");
            c.setConnectTimeout(6000);
            c.setReadTimeout(6000);
            String mi = c.getHeaderField("icy-metaint");
            if (mi == null) return null;
            int metaint = Integer.parseInt(mi.trim());
            InputStream in = c.getInputStream();
            long skip = metaint;
            byte[] buf = new byte[8192];
            while (skip > 0) {
                int r = in.read(buf, 0, (int) Math.min(buf.length, skip));
                if (r < 0) return null;
                skip -= r;
            }
            int len = in.read() * 16;
            if (len <= 0) return "";
            byte[] m = new byte[len];
            int off = 0;
            while (off < len) {
                int r = in.read(m, off, len - off);
                if (r < 0) break;
                off += r;
            }
            String s = new String(m, 0, off, "UTF-8");
            int a = s.indexOf("StreamTitle='");
            if (a < 0) return "";
            int b = s.indexOf("';", a + 13);
            return (b > a ? s.substring(a + 13, b) : s.substring(a + 13)).trim();
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    static void testStream(final String url, final TestCb cb) {
        H.post(() -> {
            final MediaPlayer mp = new MediaPlayer();
            final boolean[] done = {false};
            final Runnable fin = () -> {
                if (done[0]) return;
                done[0] = true;
                try { mp.release(); } catch (Exception ignored) { }
                cb.done(false);
            };
            try {
                mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build());
                mp.setDataSource(url);
                mp.setOnPreparedListener(p -> {
                    if (done[0]) return;
                    done[0] = true;
                    H.removeCallbacks(fin);
                    try { p.release(); } catch (Exception ignored) { }
                    cb.done(true);
                });
                mp.setOnErrorListener((p, w, x) -> { H.removeCallbacks(fin); fin.run(); return true; });
                H.postDelayed(fin, 9000);
                mp.prepareAsync();
            } catch (Exception e) { fin.run(); }
        });
    }

    /* ---------------- state, session, notification ---------------- */
    void pushState() {
        Item it = current();
        try {
            JSONObject o = new JSONObject();
            o.put("t", "state");
            o.put("playing", playing);
            o.put("buffering", buffering || preparing);
            o.put("index", index);
            o.put("id", it == null ? "" : it.id);
            o.put("pos", it != null && it.radio ? 0 : pos());
            o.put("dur", it != null && it.radio ? 0 : dur());
            o.put("speed", speed);
            o.put("sleepIn", sleepAt > 0 ? sleepAt - SystemClock.elapsedRealtime() : 0);
            emit(o.toString());
        } catch (Exception ignored) { }
        updateSessionState();
        updateNotification();
        Widgets.updateAll(this);
    }

    void updateSessionState() {
        Item it = current();
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP;
        boolean radio = it != null && it.radio;
        if (!radio) actions |= PlaybackState.ACTION_SEEK_TO;
        PlaybackState.Builder b = new PlaybackState.Builder().setActions(actions)
                .setState(buffering && playing ? PlaybackState.STATE_BUFFERING : playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        radio ? PlaybackState.PLAYBACK_POSITION_UNKNOWN : pos(), playing ? (radio ? 1f : speed) : 0f);
        b.addCustomAction(new PlaybackState.CustomAction.Builder("fav", "المفضلة",
                it != null && it.fav ? R.drawable.ic_star_fill : R.drawable.ic_star).build());
        try { session.setPlaybackState(b.build()); } catch (Exception ignored) { }
    }

    void updateMeta() {
        final Item it = current();
        if (it == null) return;
        MediaMetadata.Builder m = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, it.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, it.radio && !radioMeta.isEmpty() ? radioMeta : it.artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, it.album);
        if (!it.radio && it.dur > 0) m.putLong(MediaMetadata.METADATA_KEY_DURATION, it.dur);
        if (artBmp != null && it.art.equals(artFor)) m.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artBmp);
        try { session.setMetadata(m.build()); } catch (Exception ignored) { }
        getSharedPreferences("now", 0).edit().putString("title", it.title)
                .putString("artist", it.radio && !radioMeta.isEmpty() ? radioMeta : it.artist).apply();
        if (!it.art.equals(artFor)) {
            final String key = it.art;
            artFor = key;
            artBmp = null;
            if (!key.isEmpty()) new Thread(() -> {
                final Bitmap b = ArtCache.bitmap(this, key, 640);
                if (b != null) {
                    try (FileOutputStream fo = new FileOutputStream(new File(getFilesDir(), "widget_art.jpg"))) {
                        Bitmap.createScaledBitmap(b, 300, 300, true).compress(Bitmap.CompressFormat.JPEG, 85, fo);
                    } catch (Exception ignored) { }
                } else new File(getFilesDir(), "widget_art.jpg").delete();
                H.post(() -> {
                    if (!key.equals(artFor)) return;
                    artBmp = b;
                    updateMeta();
                    updateNotification();
                    Widgets.updateAll(this);
                });
            }).start();
            else new File(getFilesDir(), "widget_art.jpg").delete();
        }
        updateNotification();
    }

    PendingIntent svcIntent(String action) {
        Intent i = new Intent(this, PlaybackService.class).setAction(action);
        return PendingIntent.getService(this, action.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    Notification.Action action(int icon, String title, String a) {
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), title, svcIntent(a)).build();
    }

    Notification buildNotification() {
        Item it = current();
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        b.setSmallIcon(R.drawable.ic_note)
                .setContentTitle(it == null ? "Musicy" : it.title)
                .setContentText(it == null ? "" : (it.radio ? (radioMeta.isEmpty() ? "مباشر" : radioMeta) : it.artist))
                .setContentIntent(PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
                .setDeleteIntent(svcIntent(A_STOP))
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setShowWhen(false)
                .setOngoing(playing)
                .addAction(action(it != null && it.fav ? R.drawable.ic_star_fill : R.drawable.ic_star, "المفضلة", A_FAV))
                .addAction(action(R.drawable.ic_prev, "السابق", A_PREV))
                .addAction(action(playing ? R.drawable.ic_pause : R.drawable.ic_play, playing ? "إيقاف مؤقت" : "تشغيل", A_TOGGLE))
                .addAction(action(R.drawable.ic_next, "التالي", A_NEXT))
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(1, 2, 3));
        if (artBmp != null) b.setLargeIcon(artBmp);
        b.setColor(getSharedPreferences("now", 0).getInt("accent", 0xFFFA243C));
        return b.build();
    }

    void goForeground() {
        try {
            Notification n = buildNotification();
            if (Build.VERSION.SDK_INT >= 29) startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NID, n);
            foreground = true;
        } catch (Exception ignored) { }
    }

    @SuppressWarnings("deprecation")
    void stopForegroundCompat(boolean remove) {
        try { stopForeground(remove); } catch (Exception ignored) { }
        foreground = false;
    }

    void updateNotification() {
        if (current() == null) return;
        if (!foreground && !playing) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            try { nm.notify(NID, buildNotification()); } catch (Exception ignored) { }
            return;
        }
        if (playing && !foreground) { goForeground(); return; }
        try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(NID, buildNotification()); } catch (Exception ignored) { }
    }

    /* ---------------- persistence ---------------- */
    void saveQueue(final String json) {
        final int idx = index;
        new Thread(() -> {
            try (FileOutputStream fo = new FileOutputStream(new File(getFilesDir(), "queue.json"))) {
                fo.write(json.getBytes("UTF-8"));
            } catch (Exception ignored) { }
        }).start();
        getSharedPreferences("now", 0).edit().putInt("index", idx).apply();
    }

    void savePos(boolean force) {
        Item it = current();
        if (it == null) return;
        SharedPreferences.Editor e = getSharedPreferences("now", 0).edit();
        e.putInt("index", index).putString("id", it.id);
        if (!it.radio && cur != null && !preparing) e.putLong("pos", pos());
        try {
            JSONObject s = new JSONObject();
            s.put("index", index);
            s.put("id", it.id);
            s.put("pos", it.radio ? 0 : pos());
            e.putString("session", s.toString());
        } catch (Exception ignored) { }
        e.apply();
    }

    void restore() {
        if (!queue.isEmpty()) return;
        try {
            File f = new File(getFilesDir(), "queue.json");
            if (!f.exists()) return;
            byte[] b;
            try (InputStream in = new FileInputStream(f)) { b = AssetServer.readAll(in, 32 << 20); }
            parseQueue(new String(b, "UTF-8"));
            index = Math.max(0, Math.min(getSharedPreferences("now", 0).getInt("index", 0), queue.size() - 1));
            if (queue.isEmpty()) index = -1;
            else updateMeta();
        } catch (Exception ignored) { }
    }
}
