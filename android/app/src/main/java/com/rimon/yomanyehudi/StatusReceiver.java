package com.rimon.yomanyehudi;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/**
 * Persistent, silent status notification (opt-in in the app's notification settings): the Hebrew date, the next zman
 * and the next event. Re-posts itself when the shown item passes (inexact alarm), after boot and on every widget
 * refresh from the app. Data comes from the same JSON the home-screen widgets use.
 */
public class StatusReceiver extends BroadcastReceiver {
    static final int NOTIF_ID = 7700;
    static final String CHANNEL = "status";

    @Override
    public void onReceive(Context ctx, Intent intent) { update(ctx); }

    public static void update(Context ctx) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        JSONObject data = WidgetUtil.data(ctx);
        if (data == null || !data.optBoolean("status", false)) { nm.cancel(NOTIF_ID); return; }
        long now = System.currentTimeMillis();
        JSONObject today = WidgetUtil.today(data);
        String heb = today != null ? today.optString("heb") : "";
        JSONObject z = first(data.optJSONArray("zmanim"), now);
        JSONObject ev = first(data.optJSONArray("next"), now);
        StringBuilder line = new StringBuilder();
        if (z != null) line.append(z.optString("l")).append(" ").append(WidgetUtil.hm(z.optLong("t")));
        if (ev != null) { if (line.length() > 0) line.append(" · "); line.append(ev.optString("l")).append(" ").append(WidgetUtil.hm(ev.optLong("t"))); }
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager m = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (m != null && m.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel c = new NotificationChannel(CHANNEL, "שורת מצב (תאריך וזמנים)", NotificationManager.IMPORTANCE_LOW);
                c.setDescription("התראה קבועה ושקטה עם התאריך העברי, הזמן הקרוב והאירוע הבא");
                c.setShowBadge(false); c.setSound(null, null); c.enableVibration(false);
                m.createNotificationChannel(c);
            }
        }
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setContentTitle(heb.isEmpty() ? "יומן יהודי" : heb)
            .setContentText(line.length() > 0 ? line.toString() : "פתח את האפליקציה לעדכון")
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true).setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW).setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(WidgetUtil.openApp(ctx, "/", 13));
        try { nm.notify(NOTIF_ID, b.build()); } catch (SecurityException e) { return; } // notification permission not granted
        // next refresh: when the shown zman / event passes, or at midnight (new Hebrew-date line), whichever is first
        Calendar mid = Calendar.getInstance(); mid.add(Calendar.DAY_OF_YEAR, 1); mid.set(Calendar.HOUR_OF_DAY, 0); mid.set(Calendar.MINUTE, 1);
        long next = mid.getTimeInMillis();
        if (z != null) next = Math.min(next, z.optLong("t") + 30000);
        if (ev != null) next = Math.min(next, ev.optLong("t") + 30000);
        schedule(ctx, next);
    }

    private static JSONObject first(JSONArray a, long now) {
        if (a == null) return null;
        for (int i = 0; i < a.length(); i++) { JSONObject o = a.optJSONObject(i); if (o != null && o.optLong("t") > now) return o; }
        return null;
    }

    private static void schedule(Context ctx, long at) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, StatusReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 7701, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.setAndAllowWhileIdle(AlarmManager.RTC, at, pi);
    }
}
