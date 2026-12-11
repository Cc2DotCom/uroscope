package com.uroscope.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/** UroScope: Claude'daki UroScope'u açar (Claude uygulaması varsa onda, yoksa tarayıcıda). */
public class MainActivity extends Activity {
  static final String URL = "https://claude.ai/artifact/RsVKA3koNMJsBrSzxatYBT";
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(URL));
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    try { startActivity(i); } catch (ActivityNotFoundException e) { /* tarayıcı yok */ }
    finish();
  }
}
