package com.m7mdov.musicy;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Serves the bundled UI, artwork and local media to the WebView from a private https origin. */
final class AssetServer {
    static final String HOST = "musicy.app";

    static String mime(String p) {
        p = p.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    static Map<String, String> headers(boolean cache) {
        HashMap<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Cache-Control", cache ? "max-age=604800" : "no-cache");
        return h;
    }

    static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers(false), new ByteArrayInputStream(new byte[0]));
    }

    static byte[] readAll(InputStream in, int max) throws IOException {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        int r, total = 0;
        while ((r = in.read(b)) > 0) {
            bo.write(b, 0, r);
            total += r;
            if (total > max) break;
        }
        return bo.toByteArray();
    }

    static WebResourceResponse handle(Context c, WebResourceRequest req) {
        Uri u = req.getUrl();
        if (!HOST.equals(u.getHost())) return null;
        String path = u.getPath();
        if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
        try {
            if (path.startsWith("/art")) {
                String key = u.getQueryParameter("u");
                int size = 160;
                try { size = Integer.parseInt(u.getQueryParameter("s")); } catch (Exception ignored) { }
                size = size > 200 ? 640 : 160;
                byte[] b = key == null ? null : ArtCache.get(c, key, size);
                if (b == null) return notFound();
                return new WebResourceResponse("image/jpeg", null, 200, "OK", headers(true), new ByteArrayInputStream(b));
            }
            if (path.startsWith("/img/")) {
                File f = new File(new File(c.getFilesDir(), "img"), new File(path).getName());
                if (!f.exists()) return notFound();
                return new WebResourceResponse("image/jpeg", null, 200, "OK", headers(true), new FileInputStream(f));
            }
            if (path.startsWith("/media")) return media(c, req, Uri.parse(u.getQueryParameter("u")));
            String asset = path.startsWith("/assets/") ? path.substring(8) : "www" + path;
            InputStream in = c.getAssets().open(asset);
            return new WebResourceResponse(mime(asset), mime(asset).startsWith("text") || asset.endsWith(".js") || asset.endsWith(".json") ? "utf-8" : null,
                    200, "OK", headers(false), in);
        } catch (Exception e) {
            return notFound();
        }
    }

    /** Local video/audio with HTTP Range support so seeking works inside the WebView. */
    static WebResourceResponse media(Context c, WebResourceRequest req, Uri src) throws IOException {
        long len = -1;
        try (AssetFileDescriptor afd = c.getContentResolver().openAssetFileDescriptor(src, "r")) {
            if (afd != null) len = afd.getLength();
        } catch (Exception ignored) { }
        String type = c.getContentResolver().getType(src);
        if (type == null) type = "video/mp4";
        InputStream in = c.getContentResolver().openInputStream(src);
        if (in == null) return notFound();
        String range = null;
        for (Map.Entry<String, String> e : req.getRequestHeaders().entrySet())
            if ("range".equalsIgnoreCase(e.getKey())) range = e.getValue();
        Map<String, String> h = headers(false);
        h.put("Accept-Ranges", "bytes");
        if (range != null && len > 0 && range.startsWith("bytes=")) {
            String[] p = range.substring(6).split("-");
            long start = Long.parseLong(p[0].trim());
            long end = (p.length > 1 && !p[1].trim().isEmpty()) ? Long.parseLong(p[1].trim()) : len - 1;
            if (end >= len) end = len - 1;
            long skip = start;
            while (skip > 0) {
                long s = in.skip(skip);
                if (s <= 0) break;
                skip -= s;
            }
            long count = end - start + 1;
            h.put("Content-Range", "bytes " + start + "-" + end + "/" + len);
            h.put("Content-Length", String.valueOf(count));
            return new WebResourceResponse(type, null, 206, "Partial Content", h, new Limited(in, count));
        }
        if (len > 0) h.put("Content-Length", String.valueOf(len));
        return new WebResourceResponse(type, null, 200, "OK", h, in);
    }

    static final class Limited extends FilterInputStream {
        long left;
        Limited(InputStream in, long n) { super(in); left = n; }
        @Override public int read() throws IOException {
            if (left <= 0) return -1;
            int r = super.read();
            if (r >= 0) left--;
            return r;
        }
        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int r = super.read(b, off, (int) Math.min(len, left));
            if (r > 0) left -= r;
            return r;
        }
    }
}
