package com.musicy.app;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewFeature;

import com.google.common.util.concurrent.ListenableFuture;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    static final int REQ_PERM = 11, REQ_PICK = 12, REQ_TREE = 13;

    WebView web;
    Bridge bridge;
    WebViewAssetLoader loader;
    ListenableFuture<MediaController> controllerFuture;
    String pickTag = "";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Window w = getWindow();
        WindowCompat.setDecorFitsSystemWindows(w, false);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) {
            w.setNavigationBarContrastEnforced(false);
            w.setStatusBarContrastEnforced(false);
        }
        SharedPreferences p = getSharedPreferences("ui", MODE_PRIVATE);
        int bg = p.getInt("bg", 0xFF121214);
        applyBars(bg, p.getBoolean("light", false));

        web = new WebView(this);
        web.setBackgroundColor(bg);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(s, false);
        }

        loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .addPathHandler("/art/", new ArtHandler(this, false))
                .addPathHandler("/pic/", new ArtHandler(this, true))
                .build();

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });

        bridge = new Bridge(this, web);
        web.addJavascriptInterface(bridge, "MB");

        ViewCompat.setOnApplyWindowInsetsListener(web, (v, insets) -> {
            Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float d = getResources().getDisplayMetrics().density;
            bridge.insets = Math.round(i.top / d) + "," + Math.round(i.bottom / d) + "," + Math.round(i.left / d) + "," + Math.round(i.right / d);
            bridge.emit("insets", bridge.insets);
            return WindowInsetsCompat.CONSUMED;
        });

        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html");
        handleIntent(getIntent());
        connect();
    }

    void applyBars(int bg, boolean light) {
        Window w = getWindow();
        w.getDecorView().setBackgroundColor(bg);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
        c.setAppearanceLightStatusBars(light);
        c.setAppearanceLightNavigationBars(light);
    }

    void connect() {
        SessionToken token = new SessionToken(this, new ComponentName(this, PlaybackService.class));
        controllerFuture = new MediaController.Builder(this, token).buildAsync();
        controllerFuture.addListener(() -> bridge.onServiceReady(), ContextCompat.getMainExecutor(this));
    }

    void handleIntent(Intent i) {
        if (i != null && "resume".equals(i.getStringExtra("cmd"))) {
            bridge.emit("resume", "1");
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent);
    }

    boolean hasAudioPerm() {
        String perm = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
    }

    void askPerms() {
        List<String> l = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 33) {
            l.add(Manifest.permission.READ_MEDIA_AUDIO);
            l.add(Manifest.permission.POST_NOTIFICATIONS);
        } else {
            l.add(Manifest.permission.READ_EXTERNAL_STORAGE);
        }
        requestPermissions(l.toArray(new String[0]), REQ_PERM);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_PERM) bridge.emit("perm", hasAudioPerm() ? "1" : "0");
    }

    void pickFiles(boolean multi, String tag) {
        pickTag = tag;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(tag.startsWith("img") ? "image/*" : "audio/*");
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multi);
        try {
            startActivityForResult(i, REQ_PICK);
        } catch (Exception e) {
            bridge.emit("picked", "{\"tag\":\"" + tag + "\",\"items\":[]}");
        }
    }

    void pickFolder() {
        pickTag = "folder";
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        try {
            startActivityForResult(i, REQ_TREE);
        } catch (Exception e) {
            bridge.emit("picked", "{\"tag\":\"folder\",\"items\":[]}");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        final String tag = pickTag;
        if (resultCode != RESULT_OK || data == null) {
            bridge.emit("picked", "{\"tag\":\"" + tag + "\",\"items\":[]}");
            return;
        }
        final int flags = Intent.FLAG_GRANT_READ_URI_PERMISSION;
        if (requestCode == REQ_TREE) {
            Uri tree = data.getData();
            if (tree == null) return;
            try { getContentResolver().takePersistableUriPermission(tree, flags); } catch (Exception ignored) {}
            bridge.io.execute(() -> bridge.emit("picked", Library.readTree(this, tree, bridge)));
            return;
        }
        final List<Uri> uris = new ArrayList<>();
        if (data.getClipData() != null) {
            for (int k = 0; k < data.getClipData().getItemCount(); k++) uris.add(data.getClipData().getItemAt(k).getUri());
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        for (Uri u : uris) {
            try { getContentResolver().takePersistableUriPermission(u, flags); } catch (Exception ignored) {}
        }
        if (tag.startsWith("img")) {
            bridge.io.execute(() -> bridge.emit("picked", Library.readImage(this, uris.isEmpty() ? null : uris.get(0), tag)));
        } else {
            bridge.io.execute(() -> bridge.emit("picked", Library.readFiles(this, uris, tag, bridge)));
        }
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        bridge.emit("sysdark", isSystemDark() ? "1" : "0");
    }

    boolean isSystemDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("(window.App&&App.back())?'1':'0'", v -> {
            if (v == null || !v.contains("1")) moveTaskToBack(true);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (bridge != null) bridge.emit("vis", "1");
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (bridge != null) bridge.emit("vis", "0");
    }

    @Override
    protected void onDestroy() {
        if (PlaybackService.bridge == bridge) PlaybackService.bridge = null;
        if (controllerFuture != null) MediaController.releaseFuture(controllerFuture);
        if (web != null) {
            web.removeJavascriptInterface("MB");
            web.destroy();
        }
        super.onDestroy();
    }
}
