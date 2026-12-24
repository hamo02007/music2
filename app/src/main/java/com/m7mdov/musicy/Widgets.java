package com.m7mdov.musicy;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.widget.RemoteViews;

import java.io.File;

final class Widgets {
    static PendingIntent svc(Context c, String action) {
        Intent i = new Intent(c, PlaybackService.class).setAction(action);
        int f = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return Build.VERSION.SDK_INT >= 26 ? PendingIntent.getForegroundService(c, 100 + action.hashCode(), i, f)
                : PendingIntent.getService(c, 100 + action.hashCode(), i, f);
    }

    static void updateAll(Context c) {
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            int[] small = m.getAppWidgetIds(new ComponentName(c, WidgetSmall.class));
            int[] wide = m.getAppWidgetIds(new ComponentName(c, WidgetWide.class));
            if (small.length == 0 && wide.length == 0) return;
            SharedPreferences sp = c.getSharedPreferences("now", 0);
            String title = sp.getString("title", "Musicy");
            String artist = sp.getString("artist", "");
            boolean dark = sp.getBoolean("dark", true);
            PlaybackService s = PlaybackService.instance;
            boolean playing = s != null && s.playing;
            boolean fav = false;
            if (s != null) { PlaybackService.Item it = s.current(); fav = it != null && it.fav; }
            File af = new File(c.getFilesDir(), "widget_art.jpg");
            Bitmap art = af.exists() ? BitmapFactory.decodeFile(af.getAbsolutePath()) : null;
            PendingIntent open = PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class),
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            int text = dark ? 0xFFFFFFFF : 0xFF000000;
            if (small.length > 0) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_small);
                v.setInt(R.id.root, "setBackgroundResource", dark ? R.drawable.wbg_dark : R.drawable.wbg_light);
                v.setTextViewText(R.id.title, title);
                if (art != null) v.setImageViewBitmap(R.id.art, art); else v.setImageViewResource(R.id.art, R.drawable.ic_launcher);
                v.setImageViewResource(R.id.play, playing ? R.drawable.ic_pause : R.drawable.ic_play);
                v.setOnClickPendingIntent(R.id.play, svc(c, PlaybackService.A_TOGGLE));
                v.setOnClickPendingIntent(R.id.art, open);
                m.updateAppWidget(small, v);
            }
            if (wide.length > 0) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_wide);
                v.setInt(R.id.root, "setBackgroundResource", dark ? R.drawable.wbg_dark : R.drawable.wbg_light);
                v.setTextViewText(R.id.title, title);
                v.setTextViewText(R.id.artist, artist);
                v.setTextColor(R.id.title, text);
                v.setTextColor(R.id.artist, (text & 0x00FFFFFF) | 0xB3000000);
                if (art != null) v.setImageViewBitmap(R.id.art, art); else v.setImageViewResource(R.id.art, R.drawable.ic_launcher);
                v.setImageViewResource(R.id.play, playing ? R.drawable.ic_pause : R.drawable.ic_play);
                v.setImageViewResource(R.id.fav, fav ? R.drawable.ic_star_fill : R.drawable.ic_star);
                int tint = dark ? 0xFFFFFFFF : 0xFF1C1C1E;
                v.setInt(R.id.prev, "setColorFilter", tint);
                v.setInt(R.id.next, "setColorFilter", tint);
                v.setInt(R.id.fav, "setColorFilter", tint);
                v.setInt(R.id.play, "setColorFilter", tint);
                v.setOnClickPendingIntent(R.id.play, svc(c, PlaybackService.A_TOGGLE));
                v.setOnClickPendingIntent(R.id.next, svc(c, PlaybackService.A_NEXT));
                v.setOnClickPendingIntent(R.id.prev, svc(c, PlaybackService.A_PREV));
                v.setOnClickPendingIntent(R.id.fav, svc(c, PlaybackService.A_FAV));
                v.setOnClickPendingIntent(R.id.art, open);
                v.setOnClickPendingIntent(R.id.root, open);
                m.updateAppWidget(wide, v);
            }
        } catch (Exception ignored) { }
    }
}
