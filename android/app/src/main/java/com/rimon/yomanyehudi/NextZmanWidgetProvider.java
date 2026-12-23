package com.rimon.yomanyehudi;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/** Shows the next halachic time (large) and the one after it; re-schedules itself for the moment the zman passes. */
public class NextZmanWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        long nextChange = 0;
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_nextzman);
        v.setOnClickPendingIntent(R.id.nz_root, WidgetUtil.openApp(ctx, "/zmanim", 12));
        JSONObject data = WidgetUtil.data(ctx);
        JSONArray z = data != null ? data.optJSONArray("zmanim") : null;
        long now = System.currentTimeMillis();
        JSONObject a = null, b = null;
        if (z != null) for (int i = 0; i < z.length(); i++) {
            JSONObject t = z.optJSONObject(i);
            if (t == null || t.optLong("t") <= now) continue;
            if (a == null) a = t; else { b = t; break; }
        }
        if (a == null) {
            v.setTextViewText(R.id.nz_label, ctx.getString(R.string.widget_open_app));
            v.setTextViewText(R.id.nz_time, "");
            v.setTextViewText(R.id.nz_next, "");
        } else {
            v.setTextViewText(R.id.nz_label, a.optString("l"));
            v.setTextViewText(R.id.nz_time, WidgetUtil.hm(a.optLong("t")));
            v.setTextViewText(R.id.nz_next, b != null ? "אחר כך: " + b.optString("l") + " " + WidgetUtil.hm(b.optLong("t")) : "");
            nextChange = a.optLong("t") + 5000;
        }
        for (int id : ids) mgr.updateAppWidget(id, v);
        if (nextChange > 0) schedule(ctx, nextChange);
    }

    private void schedule(Context ctx, long at) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, NextZmanWidgetProvider.class);
        i.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        int[] ids = AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, NextZmanWidgetProvider.class));
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 4711, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        // inexact but allowed while idle; good enough for a glanceable widget (no exact-alarm permission needed here)
        am.setAndAllowWhileIdle(AlarmManager.RTC, at, pi);
    }
}
