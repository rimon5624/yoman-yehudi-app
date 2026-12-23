package com.rimon.yomanyehudi;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import android.provider.CalendarContract.Events;
import android.provider.CalendarContract.Reminders;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Writes one event (single or repeating, with its cancelled and changed occurrences) to the phone's calendar provider,
 * from where Google and other accounts sync it. All values are computed and tested on the JavaScript side
 * (src/services/deviceEvent.ts): whole-day times are UTC midnights and the end is exclusive.
 */
final class CalendarWriter {
    private CalendarWriter() { }

    static final class Result { long id; int failedExceptions; boolean pending; }

    private static final class Row { long calendarId; long dtStart; int allDay; String rrule; }

    static Result save(ContentResolver cr, JSONObject o) throws JSONException {
        long calendarId = Long.parseLong(o.getString("calendarId"));
        String rrule = o.isNull("rrule") ? null : o.optString("rrule", null);
        long id = o.isNull("eventId") ? -1 : parseId(o.optString("eventId", ""));
        JSONArray exceptions = o.optJSONArray("exceptions");
        if (exceptions == null) exceptions = new JSONArray();

        Row cur = id < 0 ? null : read(cr, id);           // null: deleted in the calendar meanwhile – our change wins
        if (cur != null) {
            boolean moved = cur.calendarId != calendarId;
            boolean timing = cur.dtStart != o.getLong("start") || (cur.allDay == 1) != o.getBoolean("allDay") || !sameRule(cur.rrule, rrule);
            // Changed occurrences are tied to the original times. When those times change they would stay behind as
            // stray events, so the series is written again from scratch.
            if (moved || (timing && hasExceptions(cr, id))) {
                deleteWithExceptions(cr, id);
                cur = null;
            }
        }

        ContentValues v = new ContentValues();
        v.put(Events.TITLE, o.optString("title"));
        v.put(Events.DESCRIPTION, o.optString("notes"));
        v.put(Events.EVENT_LOCATION, o.optString("location"));
        v.put(Events.ALL_DAY, o.getBoolean("allDay") ? 1 : 0);
        v.put(Events.DTSTART, o.getLong("start"));
        v.put(Events.EVENT_TIMEZONE, o.getString("timezone"));
        if (rrule != null) {
            v.put(Events.RRULE, rrule);
            v.put(Events.DURATION, o.getString("duration"));
            if (cur != null) v.putNull(Events.DTEND);
        } else {
            v.put(Events.DTEND, o.getLong("end"));
            if (cur != null) { v.putNull(Events.RRULE); v.putNull(Events.DURATION); }
        }

        Result r = new Result();
        if (cur == null) {
            v.put(Events.CALENDAR_ID, calendarId);
            Uri uri = cr.insert(Events.CONTENT_URI, v);
            if (uri == null) throw new IllegalStateException("insert failed");
            r.id = ContentUris.parseId(uri);
        } else {
            cr.update(ContentUris.withAppendedId(Events.CONTENT_URI, id), v, null, null);
            r.id = id;
        }
        writeReminders(cr, r.id, o.optJSONArray("alerts"));
        if (rrule != null && exceptions.length() > 0) {
            // The provider links a changed occurrence to its series by the series' server id. Before the account has
            // synced there is none, and the whole series would vanish from the calendar – so the changes wait.
            if (hasServerId(cr, r.id, calendarId)) r.failedExceptions = writeExceptions(cr, r.id, o, exceptions);
            else r.pending = true;
        }
        return r;
    }

    /** Deletes the event; for a series – all of it. Already gone counts as done. */
    static void delete(ContentResolver cr, String eventId) {
        long id = parseId(eventId);
        if (id >= 0) deleteWithExceptions(cr, id);
    }

    /** Changed occurrences are rows of their own and stay visible until the next server sync unless deleted too. */
    private static void deleteWithExceptions(ContentResolver cr, long id) {
        for (long[] row : exceptionRows(cr, id).values()) cr.delete(ContentUris.withAppendedId(Events.CONTENT_URI, row[0]), null, null);
        cr.delete(ContentUris.withAppendedId(Events.CONTENT_URI, id), null, null);
    }

    /** True when the event already has a server id. A calendar that lives only on this phone never gets one from a
     *  server, so it is given a local one (apps manage such calendars as their own sync adapter). */
    private static boolean hasServerId(ContentResolver cr, long id, long calendarId) {
        try (Cursor c = cr.query(ContentUris.withAppendedId(Events.CONTENT_URI, id), new String[]{ Events._SYNC_ID }, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return true;
        }
        String account = null, type = null;
        String[] p = { CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.ACCOUNT_TYPE };
        try (Cursor c = cr.query(ContentUris.withAppendedId(CalendarContract.Calendars.CONTENT_URI, calendarId), p, null, null, null)) {
            if (c != null && c.moveToFirst()) { account = c.getString(0); type = c.getString(1); }
        }
        if (!CalendarContract.ACCOUNT_TYPE_LOCAL.equals(type)) return false;
        Uri uri = ContentUris.withAppendedId(Events.CONTENT_URI, id).buildUpon()
            .appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_NAME, account)
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_TYPE, type).build();
        ContentValues v = new ContentValues();
        v.put(Events._SYNC_ID, "yoman-" + id);
        return cr.update(uri, v, null, null) > 0;
    }

    private static long parseId(String s) {
        try { return Long.parseLong(s); } catch (NumberFormatException e) { return -1; }
    }

    private static Row read(ContentResolver cr, long id) {
        String[] p = { Events.CALENDAR_ID, Events.DTSTART, Events.ALL_DAY, Events.RRULE, Events.DELETED };
        try (Cursor c = cr.query(ContentUris.withAppendedId(Events.CONTENT_URI, id), p, null, null, null)) {
            if (c == null || !c.moveToFirst() || c.getInt(4) == 1) return null;
            Row r = new Row();
            r.calendarId = c.getLong(0); r.dtStart = c.getLong(1); r.allDay = c.getInt(2); r.rrule = c.getString(3);
            return r;
        }
    }

    /** Same rule, whatever the order of its parts (servers may re-order them). */
    static boolean sameRule(String a, String b) { return normal(a).equals(normal(b)); }

    private static List<String> normal(String rule) {
        List<String> parts = new ArrayList<>();
        if (rule != null) for (String p : rule.trim().split(";")) if (!p.isEmpty() && !p.startsWith("WKST=") && !p.equals("INTERVAL=1")) parts.add(p);
        Collections.sort(parts);
        return parts;
    }

    private static Map<Long, long[]> exceptionRows(ContentResolver cr, long masterId) {
        Map<Long, long[]> out = new HashMap<>();     // original time → { row id, status }
        String[] p = { Events._ID, Events.ORIGINAL_INSTANCE_TIME, Events.STATUS };
        try (Cursor c = cr.query(Events.CONTENT_URI, p, Events.ORIGINAL_ID + "=? AND " + Events.DELETED + "=0", new String[]{ String.valueOf(masterId) }, null)) {
            if (c != null) while (c.moveToNext()) out.put(c.getLong(1), new long[]{ c.getLong(0), c.isNull(2) ? -1 : c.getInt(2) });
        }
        return out;
    }

    private static boolean hasExceptions(ContentResolver cr, long masterId) { return !exceptionRows(cr, masterId).isEmpty(); }

    private static int writeExceptions(ContentResolver cr, long masterId, JSONObject o, JSONArray list) throws JSONException {
        if (list.length() == 0) return 0;
        Map<Long, long[]> have = exceptionRows(cr, masterId);
        int failed = 0;
        for (int i = 0; i < list.length(); i++) {
            JSONObject x = list.getJSONObject(i);
            long instance = x.getLong("instance");
            long[] row = have.get(instance);
            ContentValues v = new ContentValues();
            if (x.getBoolean("deleted")) {
                if (row != null && row[1] == Events.STATUS_CANCELED) continue;
                v.put(Events.STATUS, Events.STATUS_CANCELED);
            } else {
                long start = x.getLong("start"), end = x.getLong("end");
                v.put(Events.TITLE, x.optString("title"));
                v.put(Events.DESCRIPTION, x.optString("notes"));
                v.put(Events.EVENT_LOCATION, x.optString("location"));
                v.put(Events.DTSTART, start);
                v.put(Events.EVENT_TIMEZONE, o.getString("timezone"));
                v.put(Events.STATUS, Events.STATUS_CONFIRMED);
                if (row != null) v.put(Events.DTEND, end);
                else v.put(Events.DURATION, o.getBoolean("allDay") ? "P" + Math.max(1, (end - start) / 86400000L) + "D" : "PT" + (end - start) / 1000 + "S");
            }
            try {
                if (row != null) cr.update(ContentUris.withAppendedId(Events.CONTENT_URI, row[0]), v, null, null);
                else {
                    v.put(Events.ORIGINAL_INSTANCE_TIME, instance);
                    if (cr.insert(ContentUris.withAppendedId(Events.CONTENT_EXCEPTION_URI, masterId), v) == null) failed++;
                }
            } catch (IllegalArgumentException | IllegalStateException e) {
                android.util.Log.w("CalendarWriter", "occurrence change was not written", e);
                failed++;
            }
        }
        return failed;
    }

    private static void writeReminders(ContentResolver cr, long id, JSONArray alerts) throws JSONException {
        cr.delete(Reminders.CONTENT_URI, Reminders.EVENT_ID + "=?", new String[]{ String.valueOf(id) });
        for (int i = 0; alerts != null && i < alerts.length(); i++) {
            ContentValues v = new ContentValues();
            v.put(Reminders.EVENT_ID, id);
            v.put(Reminders.MINUTES, alerts.getInt(i));
            v.put(Reminders.METHOD, Reminders.METHOD_ALERT);
            cr.insert(Reminders.CONTENT_URI, v);
        }
    }
}
