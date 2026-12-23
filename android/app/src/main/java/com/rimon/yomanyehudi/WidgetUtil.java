package com.rimon.yomanyehudi;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Shared helpers for all home-screen widgets. Data is published by the web layer into "CapacitorStorage". */
public final class WidgetUtil {
    public static final String PREFS = "CapacitorStorage";
    public static final String KEY_DATA = "widget";
    public static final String KEY_DONE = "widgetDone";
    private WidgetUtil() { }

    public static JSONObject data(Context ctx) {
        try {
            String raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_DATA, null);
            return raw == null ? null : new JSONObject(raw);
        } catch (Exception e) { return null; }
    }

    public static JSONObject today(JSONObject data) {
        if (data == null) return null;
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        JSONArray days = data.optJSONArray("days");
        if (days == null) return null;
        for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.optJSONObject(i);
            if (d != null && today.equals(d.optString("date"))) return d;
        }
        return null;
    }

    public static String hm(long ms) {
        return new SimpleDateFormat("HH:mm", Locale.US).format(new Date(ms));
    }

    /** Opens the app at a route, e.g. "/task/abc" (handled by the web layer through the app URL scheme). */
    public static PendingIntent openApp(Context ctx, String route, int requestCode) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("com.rimon.yomanyehudi:/" + route), ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    public static boolean isDoneLocally(Context ctx, String id) {
        try {
            JSONArray a = new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_DONE, "[]"));
            for (int i = 0; i < a.length(); i++) if (id.equals(a.optString(i))) return true;
        } catch (Exception ignored) { }
        return false;
    }

    public static void markDone(Context ctx, String id) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            JSONArray a = new JSONArray(p.getString(KEY_DONE, "[]"));
            a.put(id);
            p.edit().putString(KEY_DONE, a.toString()).apply();
        } catch (Exception ignored) { }
    }

    public static void updateAll(Context ctx) {
        try { StatusReceiver.update(ctx); } catch (Exception ignored) { }
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        Class<?>[] providers = { YomanWidgetProvider.class, CountdownWidgetProvider.class, NextZmanWidgetProvider.class, TasksWidgetProvider.class, MonthWidgetProvider.class };
        for (Class<?> c : providers) {
            int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, c));
            if (ids.length == 0) continue;
            Intent u = new Intent(ctx, c);
            u.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
            u.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
            ctx.sendBroadcast(u);
        }
    }
}
