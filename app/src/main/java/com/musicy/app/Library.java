package com.musicy.app;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/** Reads the device music library. Paths never leave this class except as a hashed folder key + short folder name. */
final class Library {
    private Library() {}

    static String scan(Context c, Bridge b) throws Exception {
        ContentResolver cr = c.getContentResolver();
        Uri base = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
        List<String> proj = new ArrayList<>();
        proj.add(MediaStore.Audio.Media._ID);
        proj.add(MediaStore.Audio.Media.TITLE);
        proj.add(MediaStore.Audio.Media.ARTIST);
        proj.add(MediaStore.Audio.Media.ALBUM);
        proj.add(MediaStore.Audio.Media.ALBUM_ID);
        proj.add(MediaStore.Audio.Media.DURATION);
        proj.add(MediaStore.Audio.Media.TRACK);
        proj.add(MediaStore.Audio.Media.YEAR);
        proj.add(MediaStore.Audio.Media.DATE_ADDED);
        proj.add(MediaStore.Audio.Media.DATE_MODIFIED);
        proj.add(MediaStore.Audio.Media.DATA);
        proj.add(MediaStore.Audio.Media.DISPLAY_NAME);
        proj.add(MediaStore.Audio.Media.COMPOSER);
        proj.add(MediaStore.Audio.Media.SIZE);
        boolean q30 = Build.VERSION.SDK_INT >= 30;
        if (q30) {
            proj.add(MediaStore.Audio.Media.GENRE);
            proj.add(MediaStore.Audio.Media.ALBUM_ARTIST);
        }
        JSONArray out = new JSONArray();
        String sel = MediaStore.Audio.Media.IS_MUSIC + "!=0";
        try (Cursor cur = cr.query(base, proj.toArray(new String[0]), sel, null, null)) {
            if (cur == null) return "[]";
            int n = 0;
            while (cur.moveToNext()) {
                long id = cur.getLong(0);
                long dur = cur.getLong(5);
                if (dur > 0 && dur < 5000) continue;
                String data = cur.getString(10);
                String folder = "", folderKey = "";
                if (data != null) {
                    int slash = data.lastIndexOf('/');
                    if (slash > 0) {
                        String dir = data.substring(0, slash);
                        folder = dir.substring(dir.lastIndexOf('/') + 1);
                        folderKey = Integer.toHexString(dir.hashCode());
                    }
                }
                String title = cur.getString(1);
                if (title == null || title.trim().isEmpty()) title = stripExt(cur.getString(11));
                String artist = clean(cur.getString(2));
                String album = clean(cur.getString(3));
                int track = cur.getInt(6);
                JSONObject o = new JSONObject();
                o.put("id", "m" + id);
                o.put("u", ContentUris.withAppendedId(base, id).toString());
                o.put("t", title == null ? "" : title);
                o.put("a", artist);
                o.put("al", album);
                o.put("alid", cur.getLong(4));
                o.put("d", dur);
                o.put("tr", track % 1000);
                o.put("dk", track / 1000);
                o.put("y", cur.getInt(7));
                o.put("da", cur.getLong(8));
                o.put("dm", cur.getLong(9));
                o.put("f", folder);
                o.put("fk", folderKey);
                o.put("c", clean(cur.getString(12)));
                o.put("sz", cur.getLong(13));
                if (q30) {
                    o.put("g", clean(cur.getString(14)));
                    o.put("aa", clean(cur.getString(15)));
                }
                out.put(o);
                if (++n % 150 == 0) b.emit("scanp", String.valueOf(n));
            }
        }
        return out.toString();
    }

    static String clean(String s) {
        if (s == null) return "";
        s = s.trim();
        if (s.equalsIgnoreCase("<unknown>") || s.equalsIgnoreCase("unknown")) return "";
        return s;
    }

    static String stripExt(String s) {
        if (s == null) return "";
        int dot = s.lastIndexOf('.');
        return dot > 0 ? s.substring(0, dot) : s;
    }

    static JSONObject describe(Context c, Uri u, String name) throws Exception {
        JSONObject o = new JSONObject();
        o.put("id", "f" + Integer.toHexString(u.toString().hashCode()));
        o.put("u", u.toString());
        String title = stripExt(name), artist = "", album = "", genre = "", year = "";
        long dur = 0;
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        boolean art = false;
        try {
            r.setDataSource(c, u);
            String t = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
            if (t != null && !t.trim().isEmpty()) title = t.trim();
            artist = clean(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST));
            album = clean(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM));
            genre = clean(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE));
            year = clean(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_YEAR));
            String d = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            if (d != null) dur = Long.parseLong(d);
            art = r.getEmbeddedPicture() != null;
        } catch (Exception ignored) {
        } finally {
            try { r.release(); } catch (Exception ignored) {}
        }
        o.put("t", title);
        o.put("a", artist);
        o.put("al", album);
        o.put("g", genre);
        try { o.put("y", year.isEmpty() ? 0 : Integer.parseInt(year.substring(0, Math.min(4, year.length())))); } catch (Exception e) { o.put("y", 0); }
        o.put("d", dur);
        o.put("pic", art);
        o.put("da", System.currentTimeMillis() / 1000);
        return o;
    }

    static String nameOf(Context c, Uri u) {
        try (Cursor cur = c.getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cur != null && cur.moveToFirst()) return cur.getString(0);
        } catch (Exception ignored) {}
        String s = u.getLastPathSegment();
        return s == null ? "" : s.substring(s.lastIndexOf('/') + 1);
    }

    static String readFiles(Context c, List<Uri> uris, String tag, Bridge b) {
        JSONObject res = new JSONObject();
        JSONArray items = new JSONArray();
        int n = 0;
        for (Uri u : uris) {
            try { items.put(describe(c, u, nameOf(c, u))); } catch (Exception ignored) {}
            if (++n % 10 == 0) b.emit("scanp", String.valueOf(n));
        }
        try { res.put("tag", tag); res.put("items", items); } catch (Exception ignored) {}
        return res.toString();
    }

    static String readTree(Context c, Uri tree, Bridge b) {
        JSONObject res = new JSONObject();
        JSONArray items = new JSONArray();
        ContentResolver cr = c.getContentResolver();
        String folderName = "";
        try {
            String rootId = DocumentsContract.getTreeDocumentId(tree);
            folderName = rootId.substring(rootId.lastIndexOf(':') + 1);
            folderName = folderName.substring(folderName.lastIndexOf('/') + 1);
            ArrayDeque<String> stack = new ArrayDeque<>();
            stack.push(rootId);
            int n = 0;
            while (!stack.isEmpty() && n < 3000) {
                String docId = stack.pop();
                Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
                try (Cursor cur = cr.query(children, new String[]{
                        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_MIME_TYPE}, null, null, null)) {
                    if (cur == null) continue;
                    while (cur.moveToNext()) {
                        String id = cur.getString(0), name = cur.getString(1), mime = cur.getString(2);
                        if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) { stack.push(id); continue; }
                        if (mime == null || !mime.startsWith("audio/")) continue;
                        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, id);
                        try {
                            JSONObject o = describe(c, doc, name);
                            o.put("f", folderName);
                            o.put("fk", Integer.toHexString(tree.toString().hashCode()));
                            items.put(o);
                        } catch (Exception ignored) {}
                        if (++n % 10 == 0) b.emit("scanp", String.valueOf(n));
                    }
                }
            }
        } catch (Exception ignored) {}
        try { res.put("tag", "folder"); res.put("name", folderName); res.put("items", items); } catch (Exception ignored) {}
        return res.toString();
    }

    /** Picks an image, shrinks it to 320px and returns it inline so the UI never sees a path. */
    static String readImage(Context c, Uri u, String tag) {
        JSONObject res = new JSONObject();
        try {
            res.put("tag", tag);
            JSONArray items = new JSONArray();
            if (u != null) {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inJustDecodeBounds = true;
                try (InputStream in = c.getContentResolver().openInputStream(u)) { BitmapFactory.decodeStream(in, null, o); }
                int s = 1;
                while (Math.max(o.outWidth, o.outHeight) / (s * 2) >= 320) s *= 2;
                BitmapFactory.Options o2 = new BitmapFactory.Options();
                o2.inSampleSize = s;
                Bitmap bm;
                try (InputStream in = c.getContentResolver().openInputStream(u)) { bm = BitmapFactory.decodeStream(in, null, o2); }
                if (bm != null) {
                    int side = Math.min(bm.getWidth(), bm.getHeight());
                    Bitmap sq = Bitmap.createBitmap(bm, (bm.getWidth() - side) / 2, (bm.getHeight() - side) / 2, side, side);
                    Bitmap sc = Bitmap.createScaledBitmap(sq, 320, 320, true);
                    ByteArrayOutputStream bo = new ByteArrayOutputStream();
                    sc.compress(Bitmap.CompressFormat.JPEG, 82, bo);
                    items.put("data:image/jpeg;base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP));
                }
            }
            res.put("items", items);
        } catch (Exception ignored) {}
        return res.toString();
    }
}
