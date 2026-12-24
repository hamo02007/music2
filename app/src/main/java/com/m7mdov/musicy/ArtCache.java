package com.m7mdov.musicy;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.util.Size;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.Arrays;

/** Two-size artwork cache (160 for rows / mini player, 640 for now playing). */
final class ArtCache {
    static String md5(String s) {
        try {
            byte[] d = MessageDigest.getInstance("MD5").digest(s.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) { return Integer.toHexString(s.hashCode()); }
    }

    static byte[] get(Context c, String uriStr, int size) {
        File dir = new File(c.getCacheDir(), "art");
        dir.mkdirs();
        String key = md5(uriStr);
        File f = new File(dir, key + "_" + size + ".jpg");
        File none = new File(dir, key + ".none");
        try {
            if (f.exists()) {
                try (InputStream in = new FileInputStream(f)) { return AssetServer.readAll(in, 8 << 20); }
            }
            if (none.exists()) return null;
            Bitmap bmp = load(c, uriStr, size);
            if (bmp == null) { none.createNewFile(); return null; }
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, 86, bo);
            byte[] out = bo.toByteArray();
            try (FileOutputStream fo = new FileOutputStream(f)) { fo.write(out); }
            return out;
        } catch (Throwable t) { return null; }
    }

    static Bitmap bitmap(Context c, String uriStr, int size) {
        byte[] b = get(c, uriStr, size);
        if (b == null) return null;
        return BitmapFactory.decodeByteArray(b, 0, b.length);
    }

    static Bitmap load(Context c, String uriStr, int size) {
        Uri u = Uri.parse(uriStr);
        Bitmap bmp = null;
        if (uriStr.startsWith("/img/")) {
            File f = new File(new File(c.getFilesDir(), "img"), new File(uriStr).getName());
            bmp = BitmapFactory.decodeFile(f.getAbsolutePath());
        } else if (uriStr.startsWith("/assets/")) {
            try (InputStream in = c.getAssets().open(uriStr.substring(8))) { bmp = BitmapFactory.decodeStream(in); } catch (Exception ignored) { }
        }
        if (bmp == null && Build.VERSION.SDK_INT >= 29 && uriStr.startsWith("content://media/")) {
            try { bmp = c.getContentResolver().loadThumbnail(u, new Size(size, size), null); } catch (Exception ignored) { }
        }
        if (bmp == null && uriStr.startsWith("content://")) {
            MediaMetadataRetriever r = new MediaMetadataRetriever();
            try {
                r.setDataSource(c, u);
                byte[] pic = r.getEmbeddedPicture();
                if (pic != null) bmp = decodeBytes(pic, size);
            } catch (Exception ignored) {
            } finally {
                try { r.release(); } catch (Exception ignored) { }
            }
        }
        if (bmp == null) return null;
        return square(bmp, size);
    }

    static Bitmap decodeBytes(byte[] b, int size) {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(b, 0, b.length, o);
        o.inSampleSize = sample(o.outWidth, o.outHeight, size);
        o.inJustDecodeBounds = false;
        return BitmapFactory.decodeByteArray(b, 0, b.length, o);
    }

    static Bitmap decodeUri(Context c, Uri u, int size) throws Exception {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        try (InputStream in = c.getContentResolver().openInputStream(u)) { BitmapFactory.decodeStream(in, null, o); }
        o.inSampleSize = sample(o.outWidth, o.outHeight, size);
        o.inJustDecodeBounds = false;
        try (InputStream in = c.getContentResolver().openInputStream(u)) { return square(BitmapFactory.decodeStream(in, null, o), size); }
    }

    static int sample(int w, int h, int size) {
        int s = 1;
        while (w / (s * 2) >= size && h / (s * 2) >= size) s *= 2;
        return s;
    }

    static Bitmap square(Bitmap b, int size) {
        int w = b.getWidth(), h = b.getHeight(), m = Math.min(w, h);
        Bitmap c = Bitmap.createBitmap(b, (w - m) / 2, (h - m) / 2, m, m);
        if (m == size) return c;
        return Bitmap.createScaledBitmap(c, size, size, true);
    }

    /** Keeps the cache under ~120MB by removing the oldest files. */
    static void trim(Context c) {
        try {
            File[] fs = new File(c.getCacheDir(), "art").listFiles();
            if (fs == null) return;
            long total = 0;
            for (File f : fs) total += f.length();
            if (total < 120L << 20) return;
            Arrays.sort(fs, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
            for (File f : fs) {
                if (total < 80L << 20) break;
                total -= f.length();
                f.delete();
            }
        } catch (Exception ignored) { }
    }
}
