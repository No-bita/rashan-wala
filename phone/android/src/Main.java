package com.rashanwala.test;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.*;
import java.io.*;
import java.util.*;

/** Shows the app's screens, which are packed inside the APK. Nothing is loaded from the internet. */
public class Main extends Activity {
  static final String HOST = "rashanwala.test", HOME = "https://" + HOST + "/";
  static final Map<String, String> TYPES = new HashMap<>();
  static {
    TYPES.put("html", "text/html"); TYPES.put("js", "text/javascript"); TYPES.put("css", "text/css"); TYPES.put("wasm", "application/wasm");
    TYPES.put("woff2", "font/woff2"); TYPES.put("woff", "font/woff"); TYPES.put("svg", "image/svg+xml"); TYPES.put("png", "image/png"); TYPES.put("webp", "image/webp"); TYPES.put("jpg", "image/jpeg");
  }
  WebView web;
  GeolocationPermissions.Callback waiting; String waitingFor;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    web = new WebView(this);
    setContentView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setGeolocationEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false);
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!HOST.equals(u.getHost())) return null;
        String p = u.getPath(); if (p == null || p.isEmpty()) p = "/"; if (p.endsWith("/")) p += "index.html";
        String type = TYPES.get(p.substring(p.lastIndexOf('.') + 1));
        try { return new WebResourceResponse(type == null ? "application/octet-stream" : type, "utf-8", getAssets().open("site" + p)); }
        catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
      }
      // Calls, WhatsApp and maps open in their own apps.
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl(); String kind = u.getScheme();
        if (HOST.equals(u.getHost())) return false;
        if ("https".equals(kind) || "tel".equals(kind)) try { startActivity(new Intent("tel".equals(kind) ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, u)); } catch (Exception e) { android.widget.Toast.makeText(Main.this, "इसे खोलने वाला ऐप नहीं मिला", android.widget.Toast.LENGTH_LONG).show(); }
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
        if (allowed()) { cb.invoke(origin, true, false); return; }
        waiting = cb; waitingFor = origin;
        requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
      }
    });
    if (saved == null || web.restoreState(saved) == null) web.loadUrl(HOME);
  }
  boolean allowed() { return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED; }
  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) { if (waiting != null) { waiting.invoke(waitingFor, allowed(), false); waiting = null; } }
  @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
