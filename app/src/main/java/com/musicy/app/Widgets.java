package com.musicy.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.widget.RemoteViews;

import androidx.media3.common.MediaItem;

import java.io.InputStream;

final class Widgets {
    private Widgets() {}

    static void update(Context ctx) {
        Context c = ctx.getApplicationContext();
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] small = m.getAppWidgetIds(new ComponentName(c, WidgetSmall.class));
        int[] wide = m.getAppWidgetIds(new ComponentName(c, WidgetWide.class));
        if (small.length == 0 && wide.length == 0) return;

        PlaybackService s = PlaybackService.I;
        String title = c.getString(R.string.nothing), artist = c.getString(R.string.tap_open);
        boolean playing = false;
        Uri art = null;
        if (s != null && s.player != null) {
            MediaItem cur = s.player.getCurrentMediaItem();
            if (cur != null) {
                if (cur.mediaMetadata.title != null) title = cur.mediaMetadata.title.toString();
                artist = cur.mediaMetadata.artist == null ? "" : cur.mediaMetadata.artist.toString();
                art = cur.mediaMetadata.artworkUri;
            }
            playing = s.player.isPlaying();
        }
        Bitmap bm = null;
        if (art != null) {
            try (InputStream in = c.getContentResolver().openInputStream(art)) {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inSampleSize = 2;
                if (in != null) bm = BitmapFactory.decodeStream(in, null, o);
            } catch (Exception ignored) {}
        }
        boolean alive = s != null;
        for (int id : small) m.updateAppWidget(id, build(c, R.layout.widget_small, title, artist, playing, bm, alive));
        for (int id : wide) m.updateAppWidget(id, build(c, R.layout.widget_wide, title, artist, playing, bm, alive));
    }

    static RemoteViews build(Context c, int layout, String title, String artist, boolean playing, Bitmap art, boolean alive) {
        RemoteViews v = new RemoteViews(c.getPackageName(), layout);
        v.setTextViewText(R.id.w_title, title);
        v.setTextViewText(R.id.w_artist, artist);
        v.setImageViewResource(R.id.w_play, playing ? R.drawable.w_pause : R.drawable.w_play);
        if (art != null) v.setImageViewBitmap(R.id.w_art, art);
        else v.setImageViewResource(R.id.w_art, R.drawable.ic_launcher_fg);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(c, 100, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        if (alive) {
            v.setOnClickPendingIntent(R.id.w_play, action(c, WidgetActions.TOGGLE, 1));
            v.setOnClickPendingIntent(R.id.w_next, action(c, WidgetActions.NEXT, 2));
            if (layout == R.layout.widget_wide) v.setOnClickPendingIntent(R.id.w_prev, action(c, WidgetActions.PREV, 3));
        } else {
            Intent resume = new Intent(c, MainActivity.class).putExtra("cmd", "resume")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(c, 101, resume, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            v.setOnClickPendingIntent(R.id.w_play, pi);
            v.setOnClickPendingIntent(R.id.w_next, pi);
            if (layout == R.layout.widget_wide) v.setOnClickPendingIntent(R.id.w_prev, pi);
        }
        return v;
    }

    static PendingIntent action(Context c, String act, int code) {
        Intent i = new Intent(c, WidgetActions.class).setAction(act);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
