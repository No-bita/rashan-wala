package com.rashanwala.app;

import android.util.Log;
import androidx.browser.customtabs.CustomTabsCallback;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.LauncherActivityMetadata;
import com.google.androidbrowserhelper.trusted.TwaLauncher;

/** Opens the live site full screen in Chrome. Without Chrome: another browser's tab, and without any browser: Web. */
public class Main extends LauncherActivity {
  @Override protected TwaLauncher.FallbackStrategy getFallbackStrategy() {
    return (context, page, browser, done) -> {
      if (browser != null) try { TwaLauncher.CCT_FALLBACK_STRATEGY.launch(context, page, browser, done); return; } catch (RuntimeException e) { Log.w("RashanWala", "Browser did not open", e); }
      context.startActivity(Web.createLaunchIntent(context, page.getUri(), LauncherActivityMetadata.parse(context)).setClass(context, Web.class));
      if (done != null) done.run();
    };
  }
  // The library's own callback closes the app on purpose when a page is missing or the site cannot be checked.
  @Override protected CustomTabsCallback getCustomTabsCallback() { return new CustomTabsCallback(); }
}
