package com.m7mdov.musicy;

import android.content.Context;
import android.database.Cursor;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;

/** Library discovery: MediaStore (fast, incremental) + user-picked files/folders (SAF). */
final class Meta {
    interface Progress { void on(String json); }

    static final HashSet<String> EXT = new HashSet<>(Arrays.asList(
            "mp3", "m4a", "aac", "flac", "wav", "ogg", "oga", "opus", "wma", "amr", "mka", "mp4", "m4v", "mkv", "webm", "3gp", "alac", "aiff", "aif"));

    static String str(Cursor c, int i) { return i < 0 || c.isNull(i) ? "" : c.getString(i); }
    static long num(Cursor c, int i) { try { return i < 0 || c.isNull(i) ? 0 : c.getLong(i); } catch (Exception e) { return 0; } }

    static JSONObject scanMediaStore(Context ctx, long since) {
        JSONObject res = new JSONObject();
        JSONArray items = new JSONArray();
        JSONArray ids = new JSONArray();
        try {
            Uri uri = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
            ArrayList<String> p = new ArrayList<>(Arrays.asList("_id", "title", "artist", "album", "album_id", "duration", "year",
                    "track", "date_added", "date_modified", "composer", "_data", "_size", "_display_name"));
            if (Build.VERSION.SDK_INT >= 30) { p.add("genre"); p.add("album_artist"); }
            String sel = "is_music != 0" + (since > 0 ? " AND date_modified > " + since : "");
            try (Cursor c = ctx.getContentResolver().query(uri, p.toArray(new String[0]), sel, null, null)) {
                if (c != null) {
                    int iId = c.getColumnIndex("_id"), iT = c.getColumnIndex("title"), iAr = c.getColumnIndex("artist"), iAl = c.getColumnIndex("album"),
                            iAlId = c.getColumnIndex("album_id"), iD = c.getColumnIndex("duration"), iY = c.getColumnIndex("year"), iTr = c.getColumnIndex("track"),
                            iAdd = c.getColumnIndex("date_added"), iMod = c.getColumnIndex("date_modified"), iC = c.getColumnIndex("composer"),
                            iData = c.getColumnIndex("_data"), iSize = c.getColumnIndex("_size"), iName = c.getColumnIndex("_display_name"),
                            iG = c.getColumnIndex("genre"), iAA = c.getColumnIndex("album_artist");
                    while (c.moveToNext()) {
                        long id = c.getLong(iId);
                        JSONObject o = new JSONObject();
                        o.put("id", "ms:" + id);
                        o.put("uri", "content://media/external/audio/media/" + id);
                        o.put("title", str(c, iT));
                        o.put("file", str(c, iName));
                        o.put("artist", str(c, iAr));
                        o.put("album", str(c, iAl));
                        o.put("albumId", num(c, iAlId));
                        o.put("dur", num(c, iD));
                        o.put("year", num(c, iY));
                        long tr = num(c, iTr);
                        o.put("track", tr % 1000);
                        o.put("disc", tr >= 1000 ? tr / 1000 : 1);
                        o.put("added", num(c, iAdd) * 1000);
                        o.put("mod", num(c, iMod));
                        o.put("composer", str(c, iC));
                        o.put("genre", str(c, iG));
                        o.put("albumArtist", str(c, iAA));
                        o.put("size", num(c, iSize));
                        String data = str(c, iData);
                        int slash = data.lastIndexOf('/');
                        o.put("folder", slash > 0 ? data.substring(0, slash) : "");
                        items.put(o);
                    }
                }
            }
            try (Cursor c = ctx.getContentResolver().query(uri, new String[]{"_id"}, "is_music != 0", null, null)) {
                if (c != null) while (c.moveToNext()) ids.put(c.getLong(0));
            }
            res.put("t", "library");
            res.put("since", since);
            res.put("items", items);
            res.put("ids", ids);
            res.put("now", System.currentTimeMillis() / 1000);
            res.put("ok", true);
        } catch (Exception e) {
            try { res.put("t", "library"); res.put("ok", false); res.put("items", items); } catch (Exception ignored) { }
        }
        return res;
    }

    static JSONObject scanVideos(Context ctx) {
        JSONObject res = new JSONObject();
        JSONArray items = new JSONArray();
        try {
            try (Cursor c = ctx.getContentResolver().query(MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                    new String[]{"_id", "title", "duration", "artist", "date_added", "_data"}, null, null, "date_added DESC")) {
                if (c != null) while (c.moveToNext()) {
                    JSONObject o = new JSONObject();
                    long id = c.getLong(0);
                    o.put("id", "vid:" + id);
                    o.put("uri", "content://media/external/video/media/" + id);
                    o.put("title", str(c, 1));
                    o.put("dur", num(c, 2));
                    o.put("artist", str(c, 3));
                    o.put("added", num(c, 4) * 1000);
                    String data = str(c, 5);
                    int slash = data.lastIndexOf('/');
                    o.put("folder", slash > 0 ? data.substring(0, slash) : "");
                    items.put(o);
                }
            }
            res.put("t", "videos");
            res.put("items", items);
        } catch (Exception e) {
            try { res.put("t", "videos"); res.put("items", items); } catch (Exception ignored) { }
        }
        return res;
    }

    static String displayName(Context c, Uri u) {
        try (Cursor cur = c.getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cur != null && cur.moveToFirst()) return str(cur, 0);
        } catch (Exception ignored) { }
        String s = u.getLastPathSegment();
        return s == null ? "" : s;
    }

    static long size(Context c, Uri u) {
        try (Cursor cur = c.getContentResolver().query(u, new String[]{OpenableColumns.SIZE}, null, null, null)) {
            if (cur != null && cur.moveToFirst()) return num(cur, 0);
        } catch (Exception ignored) { }
        return 0;
    }

    static long parseNum(String s) {
        if (s == null) return 0;
        try {
            int slash = s.indexOf('/');
            if (slash >= 0) s = s.substring(0, slash);
            String d = s.replaceAll("[^0-9]", "");
            if (d.length() > 9) d = d.substring(0, 9);
            return d.isEmpty() ? 0 : Long.parseLong(d);
        } catch (Exception e) { return 0; }
    }

    static String nz(String s) { return s == null ? "" : s; }

    static JSONObject read(Context c, Uri u) {
        JSONObject o = new JSONObject();
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        try {
            o.put("id", "saf:" + ArtCache.md5(u.toString()));
            o.put("uri", u.toString());
            o.put("file", displayName(c, u));
            o.put("size", size(c, u));
            o.put("added", System.currentTimeMillis());
            r.setDataSource(c, u);
            o.put("title", nz(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)));
            o.put("artist", nz(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)));
            o.put("album", nz(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM)));
            o.put("albumArtist", nz(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST)));
            o.put("composer", nz(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_COMPOSER)));
            o.put("genre", nz(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE)));
            o.put("year", parseNum(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_YEAR)));
            o.put("dur", parseNum(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)));
            o.put("track", parseNum(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CD_TRACK_NUMBER)));
            long disc = parseNum(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DISC_NUMBER));
            o.put("disc", disc == 0 ? 1 : disc);
            o.put("video", "yes".equals(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO)));
            o.put("ok", true);
        } catch (Exception e) {
            try { o.put("ok", false); } catch (Exception ignored) { }
        } finally {
            try { r.release(); } catch (Exception ignored) { }
        }
        return o;
    }

    static boolean isMediaName(String name, String mime) {
        if (mime != null && (mime.startsWith("audio/") || mime.startsWith("video/"))) return true;
        int dot = name.lastIndexOf('.');
        return dot > 0 && EXT.contains(name.substring(dot + 1).toLowerCase());
    }

    /** Walks a user-picked folder. Metadata is read only for documents not already known. */
    static JSONObject scanTree(Context c, Uri tree, HashSet<String> known, Progress prog) {
        JSONObject res = new JSONObject();
        JSONArray items = new JSONArray();
        JSONArray all = new JSONArray();
        String rootName = "";
        try {
            String rootId = DocumentsContract.getTreeDocumentId(tree);
            rootName = displayName(c, DocumentsContract.buildDocumentUriUsingTree(tree, rootId));
            ArrayList<String[]> stack = new ArrayList<>();
            stack.add(new String[]{rootId, rootName});
            int n = 0;
            while (!stack.isEmpty()) {
                String[] cur = stack.remove(stack.size() - 1);
                Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, cur[0]);
                try (Cursor q = c.getContentResolver().query(kids, new String[]{
                        DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_MIME_TYPE}, null, null, null)) {
                    if (q == null) continue;
                    while (q.moveToNext()) {
                        String id = q.getString(0), name = str(q, 1), mime = str(q, 2);
                        if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                            if (!name.startsWith(".")) stack.add(new String[]{id, cur[1] + "/" + name});
                            continue;
                        }
                        if (!isMediaName(name, mime)) continue;
                        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, id);
                        String us = doc.toString();
                        all.put(us);
                        if (known.contains(us)) continue;
                        JSONObject o = read(c, doc);
                        o.put("folder", "saf:" + cur[1]);
                        items.put(o);
                        if (prog != null && ++n % 5 == 0) prog.on("{\"t\":\"scanprog\",\"n\":" + n + "}");
                    }
                } catch (Exception ignored) { }
            }
            res.put("ok", true);
        } catch (Exception e) {
            try { res.put("ok", false); } catch (Exception ignored) { }
        }
        try {
            res.put("t", "tree");
            res.put("tree", tree.toString());
            res.put("name", rootName);
            res.put("items", items);
            res.put("all", all);
        } catch (Exception ignored) { }
        return res;
    }
}
