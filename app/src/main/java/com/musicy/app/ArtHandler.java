package com.musicy.app;

import android.content.ContentUris;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.LruCache;
import android.util.Size;
import android.webkit.WebResourceResponse;

import androidx.webkit.WebViewAssetLoader;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Serves album art as small JPEGs to the web UI: /art/{albumId} and /pic/{encoded file uri}. */
final class ArtHandler implements WebViewAssetLoader.PathHandler {
    static final LruCache<String, byte[]> CACHE = new LruCache<String, byte[]>(12 * 1024 * 1024) {
        @Override protected int sizeOf(String k, byte[] v) { return v.length; }
    };
    static final java.util.Set<String> MISSING = java.util.Collections.synchronizedSet(new java.util.HashSet<>());

    final Context ctx;
    final boolean embedded;

    ArtHandler(Context c, boolean embedded) {
        this.ctx = c.getApplicationContext();
        this.embedded = embedded;
    }

    @Override
    public WebResourceResponse handle(String path) {
        String key = (embedded ? "p:" : "a:") + path;
        byte[] cached = CACHE.get(key);
        if (cached != null) return ok(cached);
        if (MISSING.contains(key)) return missing();
        try {
            Bitmap bm = null;
            if (!embedded) {
                long albumId = Long.parseLong(path.replaceAll("[^0-9]", ""));
                if (Build.VERSION.SDK_INT >= 29) {
                    Uri au = ContentUris.withAppendedId(MediaStore.Audio.Albums.EXTERNAL_CONTENT_URI, albumId);
                    try { bm = ctx.getContentResolver().loadThumbnail(au, new Size(320, 320), null); } catch (Exception ignored) {}
                }
                if (bm == null) {
                    Uri legacy = ContentUris.withAppendedId(Uri.parse("content://media/external/audio/albumart"), albumId);
                    try (InputStream in = ctx.getContentResolver().openInputStream(legacy)) {
                        if (in != null) bm = BitmapFactory.decodeStream(in);
                    } catch (Exception ignored) {}
                }
            } else {
                Uri fu = Uri.parse(Uri.decode(path));
                MediaMetadataRetriever r = new MediaMetadataRetriever();
                try {
                    r.setDataSource(ctx, fu);
                    byte[] b = r.getEmbeddedPicture();
                    if (b != null) {
                        BitmapFactory.Options o = new BitmapFactory.Options();
                        o.inJustDecodeBounds = true;
                        BitmapFactory.decodeByteArray(b, 0, b.length, o);
                        int s = 1;
                        while (Math.max(o.outWidth, o.outHeight) / (s * 2) >= 320) s *= 2;
                        BitmapFactory.Options o2 = new BitmapFactory.Options();
                        o2.inSampleSize = s;
                        bm = BitmapFactory.decodeByteArray(b, 0, b.length, o2);
                    }
                } finally {
                    try { r.release(); } catch (Exception ignored) {}
                }
            }
            if (bm == null) { MISSING.add(key); return missing(); }
            if (Math.max(bm.getWidth(), bm.getHeight()) > 360) {
                float f = 320f / Math.max(bm.getWidth(), bm.getHeight());
                bm = Bitmap.createScaledBitmap(bm, Math.round(bm.getWidth() * f), Math.round(bm.getHeight() * f), true);
            }
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            bm.compress(Bitmap.CompressFormat.JPEG, 84, bo);
            byte[] bytes = bo.toByteArray();
            CACHE.put(key, bytes);
            return ok(bytes);
        } catch (Exception e) {
            MISSING.add(key);
            return missing();
        }
    }

    static WebResourceResponse ok(byte[] b) {
        Map<String, String> hd = new HashMap<>();
        hd.put("Cache-Control", "max-age=86400");
        hd.put("Access-Control-Allow-Origin", "*");
        return new WebResourceResponse("image/jpeg", null, 200, "OK", hd, new ByteArrayInputStream(b));
    }

    static WebResourceResponse missing() {
        Map<String, String> hd = new HashMap<>();
        hd.put("Cache-Control", "max-age=3600");
        return new WebResourceResponse("image/jpeg", null, 404, "Not Found", hd, new ByteArrayInputStream(new byte[0]));
    }
}
