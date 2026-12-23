package com.rimon.yomanyehudi;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.view.View;
import android.widget.RemoteViews;

import java.io.File;

/**
 * Month widget: the app renders the current month (with coloured event titles) to files/widget_month.png
 * every time the data changes; this provider shows that image. Decoded as RGB_565 to stay well under the
 * RemoteViews/binder size limits. Tapping opens the calendar.
 */
public class MonthWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_month);
        v.setOnClickPendingIntent(R.id.mw_root, WidgetUtil.openApp(ctx, "/calendar", 31));
        Bitmap bmp = null;
        try {
            File f = new File(ctx.getFilesDir(), "widget_month.png");
            if (f.exists()) {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inPreferredConfig = Bitmap.Config.RGB_565;
                bmp = BitmapFactory.decodeFile(f.getAbsolutePath(), o);
            }
        } catch (Exception ignored) { }
        if (bmp != null) {
            v.setImageViewBitmap(R.id.mw_img, bmp);
            v.setViewVisibility(R.id.mw_img, View.VISIBLE);
            v.setViewVisibility(R.id.mw_empty, View.GONE);
        } else {
            v.setViewVisibility(R.id.mw_img, View.GONE);
            v.setViewVisibility(R.id.mw_empty, View.VISIBLE);
        }
        for (int id : ids) mgr.updateAppWidget(id, v);
    }
}
