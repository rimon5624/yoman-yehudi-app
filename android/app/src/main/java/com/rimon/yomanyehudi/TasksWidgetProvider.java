package com.rimon.yomanyehudi;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/** Today's and overdue tasks; tapping the box marks a task done (applied in the app on next open). */
public class TasksWidgetProvider extends AppWidgetProvider {
    static final String ACTION_DONE = "com.rimon.yomanyehudi.TASK_DONE";
    private static final int[] ROWS = { R.id.tw_row1, R.id.tw_row2, R.id.tw_row3, R.id.tw_row4, R.id.tw_row5 };
    private static final int[] CHECKS = { R.id.tw_chk1, R.id.tw_chk2, R.id.tw_chk3, R.id.tw_chk4, R.id.tw_chk5 };
    private static final int[] TITLES = { R.id.tw_t1, R.id.tw_t2, R.id.tw_t3, R.id.tw_t4, R.id.tw_t5 };

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (ACTION_DONE.equals(intent.getAction())) {
            String id = intent.getStringExtra("id");
            if (id != null) WidgetUtil.markDone(ctx, id);
            WidgetUtil.updateAll(ctx);
            return;
        }
        super.onReceive(ctx, intent);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_tasks);
        v.setOnClickPendingIntent(R.id.tw_header, WidgetUtil.openApp(ctx, "/tasks", 13));
        JSONObject data = WidgetUtil.data(ctx);
        JSONArray tasks = data != null ? data.optJSONArray("tasks") : null;
        int shown = 0;
        if (tasks != null) for (int i = 0; i < tasks.length() && shown < ROWS.length; i++) {
            JSONObject t = tasks.optJSONObject(i);
            if (t == null) continue;
            String id = t.optString("id");
            if (WidgetUtil.isDoneLocally(ctx, id)) continue;
            v.setViewVisibility(ROWS[shown], View.VISIBLE);
            v.setTextViewText(TITLES[shown], t.optString("title") + (t.optBoolean("overdue") ? "  ⚠" : ""));
            Intent done = new Intent(ctx, TasksWidgetProvider.class);
            done.setAction(ACTION_DONE);
            done.putExtra("id", id);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, 100 + shown + Math.abs(id.hashCode() % 1000) * 10, done, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            v.setOnClickPendingIntent(CHECKS[shown], pi);
            v.setOnClickPendingIntent(TITLES[shown], WidgetUtil.openApp(ctx, "/task/" + id, 200 + shown));
            shown++;
        }
        for (int i = shown; i < ROWS.length; i++) v.setViewVisibility(ROWS[i], View.GONE);
        v.setViewVisibility(R.id.tw_empty, shown == 0 ? View.VISIBLE : View.GONE);
        for (int id : ids) mgr.updateAppWidget(id, v);
    }
}
