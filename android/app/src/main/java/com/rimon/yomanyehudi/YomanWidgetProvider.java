package com.rimon.yomanyehudi;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Home-screen widget. The app publishes an 8-day pre-rendered summary into SharedPreferences
 * ("CapacitorStorage" / key "widget"); the widget shows the entry for today's date, so it stays correct
 * even when the app has not been opened for several days. Resizable: small (dates + times) and large (+ agenda).
 */
public class YomanWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) render(context, mgr, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager mgr, int id, Bundle newOptions) {
        render(context, mgr, id);
    }

    public static void updateAll(Context context) {
        WidgetUtil.updateAll(context);
    }

    private static void render(Context context, AppWidgetManager mgr, int id) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.yoman_widget);
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.widget_root, pi);

        Bundle opts = mgr.getAppWidgetOptions(id);
        int minH = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110) : 110;
        boolean large = minH >= 150;

        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        JSONObject day = null;
        try {
            SharedPreferences prefs = context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
            String raw = prefs.getString("widget", null);
            if (raw != null) {
                JSONArray days = new JSONObject(raw).getJSONArray("days");
                for (int i = 0; i < days.length(); i++) {
                    JSONObject d = days.getJSONObject(i);
                    if (today.equals(d.optString("date"))) { day = d; break; }
                }
            }
        } catch (Exception ignored) { }

        if (day == null) {
            v.setTextViewText(R.id.widget_heb, context.getString(R.string.widget_open_app));
            v.setTextViewText(R.id.widget_greg, "");
            v.setTextViewText(R.id.widget_line, "");
            v.setViewVisibility(R.id.widget_holiday, View.GONE);
            v.setViewVisibility(R.id.widget_items, View.GONE);
        } else {
            v.setTextViewText(R.id.widget_heb, day.optString("heb"));
            v.setTextViewText(R.id.widget_greg, day.optString("weekday") + " · " + day.optString("greg"));
            v.setTextViewText(R.id.widget_line, day.optString("line") + " · " + day.optString("place"));
            String hol = day.optString("holiday");
            v.setTextViewText(R.id.widget_holiday, hol);
            v.setViewVisibility(R.id.widget_holiday, hol.isEmpty() ? View.GONE : View.VISIBLE);
            StringBuilder sb = new StringBuilder();
            JSONArray items = day.optJSONArray("items");
            if (items != null) for (int i = 0; i < items.length(); i++) {
                if (sb.length() > 0) sb.append('\n');
                sb.append("• ").append(items.optString(i));
            }
            int overdue = day.optInt("overdue", 0);
            if (overdue > 0) { if (sb.length() > 0) sb.append('\n'); sb.append(context.getString(R.string.widget_overdue, overdue)); }
            if (sb.length() == 0) sb.append(context.getString(R.string.widget_nothing));
            v.setTextViewText(R.id.widget_items, sb.toString());
            v.setViewVisibility(R.id.widget_items, large ? View.VISIBLE : View.GONE);
        }
        mgr.updateAppWidget(id, v);
    }
}
