package com.musicy.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class WidgetActions extends BroadcastReceiver {
    static final String TOGGLE = "com.musicy.app.TOGGLE";
    static final String NEXT = "com.musicy.app.NEXT";
    static final String PREV = "com.musicy.app.PREV";

    @Override
    public void onReceive(Context c, Intent i) {
        PlaybackService s = PlaybackService.I;
        if (s == null || s.player == null) {
            Widgets.update(c);
            return;
        }
        String a = i.getAction();
        if (TOGGLE.equals(a)) {
            if (s.player.isPlaying()) s.player.pause(); else s.play();
        } else if (NEXT.equals(a)) {
            if (s.player.hasNextMediaItem()) s.player.seekToNextMediaItem();
        } else if (PREV.equals(a)) {
            s.player.seekToPreviousMediaItem();
        }
    }
}
