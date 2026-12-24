package com.musicy.app;

import android.app.PendingIntent;
import android.content.Intent;
import android.media.audiofx.Equalizer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public class PlaybackService extends MediaSessionService {
    static volatile PlaybackService I;
    static volatile Bridge bridge;

    ExoPlayer player;
    MediaSession session;
    final Handler h = new Handler(Looper.getMainLooper());

    volatile String snap = "{}";
    volatile String ids = "[]";
    int fadeMs = 0;
    boolean pure = false;
    boolean fadeIn = false;
    long sleepAt = 0;
    boolean sleepEnd = false;
    float speed = 1f;
    int audioSession = 0;

    Equalizer eq;
    boolean eqOn = false;
    short[] eqLevels;
    int eqPresetIdx = -1;

    @Override
    public void onCreate() {
        super.onCreate();
        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build();
        player = new ExoPlayer.Builder(this)
                .setAudioAttributes(attrs, true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build();
        audioSession = player.getAudioSessionId();
        player.addListener(new Player.Listener() {
            @Override public void onIsPlayingChanged(boolean isPlaying) { push(); Widgets.update(PlaybackService.this); }

            @Override public void onMediaItemTransition(MediaItem item, int reason) {
                fadeIn = reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO && fadeMs > 0 && !pure;
                push();
                Widgets.update(PlaybackService.this);
                emit("trans", String.valueOf(player.getCurrentMediaItemIndex()));
            }

            @Override public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
                if (reason == Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM && sleepEnd) {
                    sleepEnd = false;
                    sleepAt = 0;
                    player.setPauseAtEndOfMediaItems(false);
                    emit("sleepDone", "1");
                }
                push();
            }

            @Override public void onPlaybackStateChanged(int st) {
                push();
                if (st == Player.STATE_ENDED) emit("ended", "1");
            }

            @Override public void onPlayerError(PlaybackException error) {
                push();
                emit("error", String.valueOf(player.getCurrentMediaItemIndex()));
            }

            @Override public void onTimelineChanged(androidx.media3.common.Timeline timeline, int reason) { updateIds(); }

            @Override public void onAudioSessionIdChanged(int id) {
                audioSession = id;
                if (eqOn) { releaseEq(); ensureEq(); }
            }
        });

        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        session = new MediaSession.Builder(this, player).setSessionActivity(pi).build();
        I = this;
        h.post(tick);
        Widgets.update(this);
    }

    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return session;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        if (player == null || !player.getPlayWhenReady() || player.getMediaItemCount() == 0) {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        I = null;
        h.removeCallbacksAndMessages(null);
        releaseEq();
        if (session != null) session.release();
        if (player != null) player.release();
        session = null;
        player = null;
        Widgets.update(this);
        super.onDestroy();
    }

    void emit(String type, String payload) {
        Bridge b = bridge;
        if (b != null) b.emit(type, payload);
    }

    // ---------------- queue ----------------
    static MediaItem item(JSONObject o) {
        String art = o.optString("art", "");
        MediaMetadata md = new MediaMetadata.Builder()
                .setTitle(o.optString("t", ""))
                .setArtist(o.optString("a", ""))
                .setAlbumTitle(o.optString("al", ""))
                .setArtworkUri(art.isEmpty() ? null : Uri.parse(art))
                .setIsPlayable(true)
                .setIsBrowsable(false)
                .build();
        return new MediaItem.Builder()
                .setMediaId(o.optString("id", ""))
                .setUri(Uri.parse(o.optString("u", "")))
                .setMediaMetadata(md)
                .build();
    }

    static List<MediaItem> items(String json) {
        List<MediaItem> l = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(json);
            for (int i = 0; i < a.length(); i++) l.add(item(a.getJSONObject(i)));
        } catch (Exception ignored) {}
        return l;
    }

    void setQueue(String json, int index, long pos, boolean play) {
        List<MediaItem> l = items(json);
        if (l.isEmpty()) { player.clearMediaItems(); push(); return; }
        index = Math.max(0, Math.min(index, l.size() - 1));
        player.setMediaItems(l, index, Math.max(0, pos));
        player.prepare();
        player.setPlayWhenReady(play);
        updateIds();
        push();
    }

    void setTail(int from, String json) {
        int n = player.getMediaItemCount();
        from = Math.max(0, Math.min(from, n));
        if (from < n) player.removeMediaItems(from, n);
        player.addMediaItems(items(json));
        updateIds();
    }

    void insert(int at, String json) {
        List<MediaItem> l = items(json);
        at = Math.max(0, Math.min(at, player.getMediaItemCount()));
        player.addMediaItems(at, l);
        updateIds();
    }

    void replace(int at, String json, boolean play) {
        List<MediaItem> l = items(json);
        if (l.isEmpty() || at < 0 || at >= player.getMediaItemCount()) return;
        boolean current = at == player.getCurrentMediaItemIndex();
        player.replaceMediaItem(at, l.get(0));
        if (current) {
            player.seekTo(at, 0);
            player.prepare();
            if (play) player.play();
        }
        updateIds();
    }

    void move(int from, int to) {
        int n = player.getMediaItemCount();
        if (from < 0 || from >= n || to < 0 || to >= n || from == to) return;
        player.moveMediaItem(from, to);
        updateIds();
    }

    void removeAt(int at) {
        if (at < 0 || at >= player.getMediaItemCount()) return;
        player.removeMediaItem(at);
        updateIds();
    }

    void skip(int i) {
        if (i < 0 || i >= player.getMediaItemCount()) return;
        player.seekTo(i, 0);
        if (player.getPlaybackState() == Player.STATE_IDLE) player.prepare();
        player.play();
    }

    void play() {
        if (player.getPlaybackState() == Player.STATE_IDLE) player.prepare();
        if (player.getPlaybackState() == Player.STATE_ENDED) player.seekTo(player.getCurrentMediaItemIndex(), 0);
        player.play();
    }

    void setSpeed(float s) {
        speed = Math.max(0.5f, Math.min(2f, s));
        player.setPlaybackParameters(new PlaybackParameters(pure ? 1f : speed));
    }

    void setPure(boolean p) {
        pure = p;
        player.setPlaybackParameters(new PlaybackParameters(pure ? 1f : speed));
        if (pure && eq != null) eq.setEnabled(false);
        else if (!pure && eq != null) eq.setEnabled(eqOn);
    }

    void updateIds() {
        JSONArray a = new JSONArray();
        int n = player.getMediaItemCount();
        for (int i = 0; i < n; i++) a.put(player.getMediaItemAt(i).mediaId);
        ids = a.toString();
    }

    // ---------------- sleep timer ----------------
    void sleep(int minutes, boolean endOfSong) {
        sleepEnd = endOfSong;
        player.setPauseAtEndOfMediaItems(endOfSong);
        sleepAt = minutes > 0 && !endOfSong ? SystemClock.elapsedRealtime() + minutes * 60_000L : 0;
        if (minutes == 0 && !endOfSong) player.setVolume(1f);
        push();
    }

    void sleepAdd(int minutes) {
        long base = sleepAt > 0 ? sleepAt : SystemClock.elapsedRealtime();
        sleepAt = base + minutes * 60_000L;
        player.setVolume(1f);
        push();
    }

    // ---------------- tick: fades + snapshot ----------------
    final Runnable tick = new Runnable() {
        @Override public void run() {
            if (player == null) return;
            boolean playing = player.isPlaying();
            if (playing) {
                float v = 1f;
                long dur = player.getDuration();
                long pos = player.getCurrentPosition();
                boolean live = player.isCurrentMediaItemLive() || dur == C.TIME_UNSET;
                if (fadeMs > 0 && !pure && !live && dur > fadeMs * 3L) {
                    long rem = dur - pos;
                    boolean hasNext = player.hasNextMediaItem() && !sleepEnd;
                    if (hasNext && rem < fadeMs) v = Math.max(0f, rem / (float) fadeMs);
                    if (fadeIn) {
                        if (pos < fadeMs) v = Math.min(v, Math.max(0.05f, pos / (float) fadeMs));
                        else fadeIn = false;
                    }
                }
                if (sleepAt > 0) {
                    long left = sleepAt - SystemClock.elapsedRealtime();
                    if (left <= 0) {
                        sleepAt = 0;
                        player.pause();
                        v = 1f;
                        emit("sleepDone", "1");
                    } else if (left < 30_000) {
                        v *= Math.max(0f, left / 30_000f);
                    }
                }
                player.setVolume(v);
            } else if (sleepAt > 0 && sleepAt - SystemClock.elapsedRealtime() <= 0) {
                sleepAt = 0;
            }
            push();
            h.postDelayed(this, playing ? 200 : 600);
        }
    };

    void push() {
        if (player == null) return;
        try {
            JSONObject o = new JSONObject();
            o.put("i", player.getCurrentMediaItemIndex());
            o.put("p", player.getCurrentPosition());
            long d = player.getDuration();
            o.put("d", d == C.TIME_UNSET ? -1 : d);
            o.put("pl", player.isPlaying());
            o.put("pw", player.getPlayWhenReady());
            o.put("b", player.getPlaybackState() == Player.STATE_BUFFERING);
            o.put("st", player.getPlaybackState());
            o.put("n", player.getMediaItemCount());
            MediaItem cur = player.getCurrentMediaItem();
            o.put("id", cur == null ? "" : cur.mediaId);
            o.put("sl", sleepAt > 0 ? Math.max(0, sleepAt - SystemClock.elapsedRealtime()) : (sleepEnd ? -2 : 0));
            o.put("t", SystemClock.elapsedRealtime());
            snap = o.toString();
        } catch (Exception ignored) {}
    }

    // ---------------- equalizer ----------------
    void ensureEq() {
        if (eq != null) return;
        try {
            eq = new Equalizer(0, audioSession);
            if (eqLevels != null) for (short b = 0; b < eqLevels.length && b < eq.getNumberOfBands(); b++) eq.setBandLevel(b, eqLevels[b]);
            eq.setEnabled(eqOn && !pure);
        } catch (Throwable t) { eq = null; }
    }

    void releaseEq() {
        try { if (eq != null) eq.release(); } catch (Throwable ignored) {}
        eq = null;
    }

    String eqInfo() {
        final String[] out = {"{}"};
        ensureEq();
        if (eq == null) return "{}";
        try {
            JSONObject o = new JSONObject();
            short n = eq.getNumberOfBands();
            short[] range = eq.getBandLevelRange();
            JSONArray lv = new JSONArray(), fr = new JSONArray(), pr = new JSONArray();
            for (short b = 0; b < n; b++) { lv.put(eq.getBandLevel(b)); fr.put(eq.getCenterFreq(b)); }
            for (short p = 0; p < eq.getNumberOfPresets(); p++) pr.put(eq.getPresetName(p));
            o.put("on", eqOn);
            o.put("min", range[0]);
            o.put("max", range[1]);
            o.put("levels", lv);
            o.put("freqs", fr);
            o.put("presets", pr);
            o.put("preset", eqPresetIdx);
            out[0] = o.toString();
        } catch (Throwable ignored) {}
        return out[0];
    }

    void eqEnable(boolean on) {
        eqOn = on;
        ensureEq();
        try { if (eq != null) eq.setEnabled(on && !pure); } catch (Throwable ignored) {}
    }

    void eqBand(int band, int level) {
        ensureEq();
        try {
            if (eq == null) return;
            eq.setBandLevel((short) band, (short) level);
            eqPresetIdx = -1;
            saveLevels();
        } catch (Throwable ignored) {}
    }

    void eqPreset(int p) {
        ensureEq();
        try {
            if (eq == null) return;
            eq.usePreset((short) p);
            eqPresetIdx = p;
            saveLevels();
        } catch (Throwable ignored) {}
    }

    void saveLevels() {
        short n = eq.getNumberOfBands();
        eqLevels = new short[n];
        for (short b = 0; b < n; b++) eqLevels[b] = eq.getBandLevel(b);
    }

    void eqRestore(String json) {
        try {
            JSONObject o = new JSONObject(json);
            JSONArray lv = o.optJSONArray("levels");
            if (lv != null) {
                eqLevels = new short[lv.length()];
                for (int i = 0; i < lv.length(); i++) eqLevels[i] = (short) lv.getInt(i);
            }
            eqPresetIdx = o.optInt("preset", -1);
            eqOn = o.optBoolean("on", false);
            if (eqOn) {
                releaseEq();
                ensureEq();
            }
        } catch (Throwable ignored) {}
    }
}
