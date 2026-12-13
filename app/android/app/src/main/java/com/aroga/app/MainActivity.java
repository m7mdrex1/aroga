package com.aroga.app;

import android.os.Bundle;
import android.view.*;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(TaskAlertsPlugin.class);
        registerPlugin(InboxPlugin.class);
        registerPlugin(UpdatePlugin.class);
        super.onCreate(state);
    }
    @Override protected void load() {
        int id = getResources().getIdentifier("webview","id",getPackageName());
        android.webkit.WebView original = findViewById(id);
        ViewGroup parent = (ViewGroup) original.getParent();
        int index = parent.indexOfChild(original);
        ViewGroup.LayoutParams layout = original.getLayoutParams();
        parent.removeView(original);
        original.destroy();
        ImagePasteWebView editor = new ImagePasteWebView(this);
        String pref = getSharedPreferences("appearance",MODE_PRIVATE).getString("theme","system");
        boolean night = (getResources().getConfiguration().uiMode & 48) == 32;
        int background = ("dark".equals(pref) || ("system".equals(pref) && night)) ? 0xff191919 : 0xffffffff;
        editor.setBackgroundColor(background);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(background));
        editor.setId(id);
        parent.addView(editor,index,layout);
        super.load();
    }
}
