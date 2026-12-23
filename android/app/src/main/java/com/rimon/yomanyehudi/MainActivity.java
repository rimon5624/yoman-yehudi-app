package com.rimon.yomanyehudi;

import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        // The app draws edge to edge (Android 15+), so the system may no longer shrink the screen for the keyboard.
        // Shrink the web view by the part of it the keyboard actually covers – nothing if the system already resized
        // the window – and hide the keyboard insets from the web view, so it does not shrink its own viewport a
        // second time (that double shrink left only the header visible while typing).
        View root = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            int pad = 0;
            if (insets.isVisible(WindowInsetsCompat.Type.ime())) {
                int imeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
                int[] loc = new int[2];
                v.getLocationInWindow(loc);
                int keyboardTop = v.getRootView().getHeight() - imeBottom;
                pad = Math.max(0, loc[1] + v.getHeight() - keyboardTop);
            }
            if (v.getPaddingBottom() != pad) v.setPadding(v.getPaddingLeft(), v.getPaddingTop(), v.getPaddingRight(), pad);
            return new WindowInsetsCompat.Builder(insets).setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE).build();
        });
    }

    private Integer barsColor;

    @SuppressWarnings("deprecation")
    void setBarsColor(int color) {
        barsColor = color;
        getWindow().getDecorView().setBackgroundColor(color);
        if (android.os.Build.VERSION.SDK_INT < 35) {      // newer versions always draw transparent bars
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
        }
    }

    /** Capacitor resets the background to the phone's theme on every rotation or theme change. */
    @Override
    public void onConfigurationChanged(android.content.res.Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (barsColor != null) getWindow().getDecorView().post(() -> setBarsColor(barsColor));
    }
}
