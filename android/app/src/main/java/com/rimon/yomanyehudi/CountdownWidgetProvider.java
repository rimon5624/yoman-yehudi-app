package com.rimon.yomanyehudi;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/** Countdown to the next candle lighting (or to havdalah while inside Shabbat / Yom Tov). Live ticking via Chronometer. */
public class CountdownWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) mgr.updateAppWidget(id, build(ctx));
    }

    static RemoteViews build(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_countdown);
        v.setOnClickPendingIntent(R.id.cd_root, WidgetUtil.openApp(ctx, "/zmanim", 11));
        JSONObject data = WidgetUtil.data(ctx);
        JSONArray times = data != null ? data.optJSONArray("shabbat") : null;
        long now = System.currentTimeMillis();
        JSONObject next = null;
        if (times != null) for (int i = 0; i < times.length(); i++) {
            JSONObject t = times.optJSONObject(i);
            if (t != null && t.optLong("t") > now) { next = t; break; }
        }
        if (next == null) {
            v.setTextViewText(R.id.cd_label, ctx.getString(R.string.widget_open_app));
            v.setViewVisibility(R.id.cd_chrono, View.GONE);
            v.setTextViewText(R.id.cd_days, "");
            v.setTextViewText(R.id.cd_time, "");
            return v;
        }
        long target = next.optLong("t");
        boolean havdalah = "havdalah".equals(next.optString("k"));
        v.setTextViewText(R.id.cd_label, havdalah ? "עד צאת השבת / החג" : "עד הדלקת הנרות");
        v.setTextViewText(R.id.cd_time, next.optString("l") + " " + WidgetUtil.hm(target));
        long diff = target - now;
        if (diff > 24L * 3600 * 1000) {
            long days = diff / (24L * 3600 * 1000);
            long hours = (diff / (3600L * 1000)) % 24;
            v.setTextViewText(R.id.cd_days, days + " ימים ו-" + hours + " שעות");
            v.setViewVisibility(R.id.cd_days, View.VISIBLE);
            v.setViewVisibility(R.id.cd_chrono, View.GONE);
        } else {
            v.setViewVisibility(R.id.cd_days, View.GONE);
            v.setViewVisibility(R.id.cd_chrono, View.VISIBLE);
            v.setChronometer(R.id.cd_chrono, SystemClock.elapsedRealtime() + diff, null, true);
            v.setChronometerCountDown(R.id.cd_chrono, true);
        }
        return v;
    }
}
