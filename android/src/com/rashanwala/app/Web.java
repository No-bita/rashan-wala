package com.rashanwala.app;

import static android.Manifest.permission.ACCESS_COARSE_LOCATION;
import static android.Manifest.permission.ACCESS_FINE_LOCATION;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import com.google.androidbrowserhelper.trusted.WebViewFallbackActivity;

/** The library's built-in page view, plus location, which it leaves out. Order alerts do not work here. */
public class Web extends WebViewFallbackActivity {
  GeolocationPermissions.Callback waiting; String site;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    ((WebView) ((ViewGroup) findViewById(android.R.id.content)).getChildAt(0)).setWebChromeClient(new WebChromeClient() {
      @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback answer) {
        if (allowed()) { answer.invoke(origin, true, false); return; }
        waiting = answer; site = origin; requestPermissions(new String[]{ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION}, 1);
      }
    });
  }
  // Approximate is enough: Android lets people allow only that.
  boolean allowed() { return checkSelfPermission(ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED; }
  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) { if (waiting != null) { waiting.invoke(site, allowed(), false); waiting = null; } }
}
