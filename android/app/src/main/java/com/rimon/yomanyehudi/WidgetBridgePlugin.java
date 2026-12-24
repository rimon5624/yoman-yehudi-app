package com.rimon.yomanyehudi;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.provider.CalendarContract;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;
import android.Manifest;
import android.provider.ContactsContract;

import org.json.JSONArray;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

/** Small native bridge: widget refresh, widget actions hand-off, and calendar account types. */
@CapacitorPlugin(name = "WidgetBridge", permissions = { @Permission(strings = { Manifest.permission.READ_CONTACTS }, alias = "contacts") })
public class WidgetBridgePlugin extends Plugin {

    @PluginMethod
    public void refresh(PluginCall call) {
        WidgetUtil.updateAll(getContext());
        call.resolve();
    }

    /** Task ids completed from the home-screen widget since the last call (cleared after reading). */
    @PluginMethod
    public void consumeWidgetActions(PluginCall call) {
        SharedPreferences p = getContext().getSharedPreferences(WidgetUtil.PREFS, Context.MODE_PRIVATE);
        String raw = p.getString(WidgetUtil.KEY_DONE, "[]");
        p.edit().putString(WidgetUtil.KEY_DONE, "[]").apply();
        JSObject ret = new JSObject();
        try { ret.put("done", new JSArray(new JSONArray(raw).toString())); } catch (Exception e) { ret.put("done", new JSArray()); }
        call.resolve(ret);
    }

    /**
     * Opens the user's e-mail app with recipients, subject and body filled in and the event attached as an .ics file.
     * Nothing is sent automatically – the user reviews and sends. Falls back to any e-mail-capable app, then to any app
     * that can receive the file.
     */
    @PluginMethod
    public void sendInvite(PluginCall call) {
        try {
            JSArray toArr = call.getArray("to", new JSArray());
            String[] to = new String[toArr.length()];
            for (int i = 0; i < toArr.length(); i++) to[i] = toArr.getString(i);
            String fileName = call.getString("fileName", "invite.ics").replaceAll("[\\\\/:*?\"<>|]", "_");
            File dir = new File(getContext().getCacheDir(), "invites");
            if (!dir.exists()) dir.mkdirs();
            File f = new File(dir, fileName);
            try (FileOutputStream out = new FileOutputStream(f)) { out.write(call.getString("ics", "").getBytes(StandardCharsets.UTF_8)); }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            String subject = call.getString("subject", ""), body = call.getString("body", "");
            // 1) e-mail apps only (Android docs pattern: ACTION_SEND + mailto selector, started directly – a chooser
            //    around a selector intent resolves to "No apps can perform this action" on many devices)
            Intent mail = buildSend(to, subject, body, uri, "text/calendar");
            mail.setSelector(new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")));
            if (tryStart(mail)) { call.resolve(); return; }
            // 2) apps that accept e-mail messages
            Intent rfc = buildSend(to, subject, body, uri, "message/rfc822");
            if (!getContext().getPackageManager().queryIntentActivities(rfc, 0).isEmpty() && tryStart(Intent.createChooser(rfc, "שליחת הזמנה"))) { call.resolve(); return; }
            // 3) anything that can receive the file (WhatsApp, Drive…) – recipients are in the text
            if (tryStart(Intent.createChooser(buildSend(to, subject, body, uri, "*/*"), "שליחת הזמנה"))) { call.resolve(); return; }
            call.reject("no-email-app");
            return;
        } catch (android.content.ActivityNotFoundException e) {
            call.reject("no-email-app");
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    private Intent buildSend(String[] to, String subject, String body, Uri uri, String type) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(type);
        send.putExtra(Intent.EXTRA_EMAIL, to);
        send.putExtra(Intent.EXTRA_SUBJECT, subject);
        send.putExtra(Intent.EXTRA_TEXT, body);
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.setClipData(ClipData.newRawUri("", uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return send;
    }

    private boolean tryStart(Intent i) {
        try {
            if (getActivity() != null) getActivity().startActivity(i);
            else { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(i); }
            return true;
        } catch (android.content.ActivityNotFoundException e) {
            return false;
        }
    }

    /** Calendar id → account type / name (e.g. com.google, com.microsoft.office.outlook). Requires READ_CALENDAR. */
    @PluginMethod
    public void calendarAccounts(PluginCall call) {
        JSArray arr = new JSArray();
        String[] proj = new String[]{ CalendarContract.Calendars._ID, CalendarContract.Calendars.ACCOUNT_TYPE, CalendarContract.Calendars.ACCOUNT_NAME };
        try (Cursor c = getContext().getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, proj, null, null, null)) {
            if (c != null) while (c.moveToNext()) {
                JSObject o = new JSObject();
                o.put("id", String.valueOf(c.getLong(0)));
                o.put("accountType", c.getString(1));
                o.put("accountName", c.getString(2));
                arr.put(o);
            }
        } catch (SecurityException se) {
            call.reject("no-permission");
            return;
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("result", arr);
        call.resolve(ret);
    }

    /** The user picks where the outside copy of the backup is kept (cloud drive, memory card…). */
    @PluginMethod
    public void pickBackupFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "yoman-backup.json"));
        try { startActivityForResult(call, i, "backupFilePicked"); }
        catch (Exception e) { call.reject("אין במכשיר אפליקציה לבחירת קבצים"); }
    }

    @ActivityCallback
    private void backupFilePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        Uri uri = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (uri != null) {
            try {
                // keep the permission after the app is closed; without it the weekly backup could not write there
                getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (SecurityException e) { call.reject("המקום הזה לא מאפשר עדכון קבוע – בחר מקום אחר"); return; }
            ret.put("uri", uri.toString());
            try (Cursor c = getContext().getContentResolver().query(uri, new String[]{ OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) ret.put("name", c.getString(0));
            } catch (Exception ignored) { }
        }
        call.resolve(ret);
    }

    /** Replaces the content of the chosen file. */
    @PluginMethod
    public void writeBackupFile(PluginCall call) {
        String uri = call.getString("uri"), content = call.getString("content");
        if (uri == null || content == null || content.isEmpty()) { call.reject("חסרים נתונים"); return; }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(Uri.parse(uri), "wt")) {
            if (out == null) throw new java.io.IOException("הקובץ לא נפתח");
            out.write(content.getBytes(StandardCharsets.UTF_8));
            out.flush();
            call.resolve();
        } catch (SecurityException e) { call.reject("אין יותר הרשאה למקום הזה");
        } catch (Exception e) { call.reject(e.getMessage() == null ? e.toString() : e.getMessage()); }
    }

    /** Whether this copy was built and signed as a release. */
    @PluginMethod
    public void buildInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("release", (getContext().getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) == 0);
        call.resolve(ret);
    }

    /** Colour behind the clock and navigation bars (and behind the page while it redraws) – the app's own theme. */
    @PluginMethod
    public void setBarsColor(PluginCall call) {
        try {
            int color = android.graphics.Color.parseColor(call.getString("color", "#f6f4ef"));
            getActivity().runOnUiThread(() -> { ((MainActivity) getActivity()).setBarsColor(color); call.resolve(); });
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    /** Writes an event (with its repeat rule and changed occurrences) to a phone calendar. Requires WRITE_CALENDAR. */
    @PluginMethod
    public void saveCalendarEvent(PluginCall call) {
        try {
            CalendarWriter.Result r = CalendarWriter.save(getContext().getContentResolver(), call.getData());
            JSObject ret = new JSObject();
            ret.put("id", String.valueOf(r.id));
            ret.put("failedExceptions", r.failedExceptions);
            ret.put("pending", r.pending);
            call.resolve(ret);
        } catch (SecurityException e) {
            call.reject("אין הרשאת כתיבה ליומן");
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? e.toString() : e.getMessage());
        }
    }

    /** Deletes an event – for a repeating one, the whole series. */
    @PluginMethod
    public void deleteCalendarEvent(PluginCall call) {
        try {
            CalendarWriter.delete(getContext().getContentResolver(), call.getString("id", ""));
            call.resolve();
        } catch (SecurityException e) {
            call.reject("אין הרשאת כתיבה ליומן");
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? e.toString() : e.getMessage());
        }
    }

    /** Birthdays and anniversaries stored in the phone's contacts (asks for the contacts permission once). */
    @PluginMethod
    public void contactBirthdays(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) { requestPermissionForAlias("contacts", call, "contactsPermCallback"); return; }
        readBirthdays(call);
    }

    @PermissionCallback
    private void contactsPermCallback(PluginCall call) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) readBirthdays(call);
        else call.reject("denied");
    }

    private void readBirthdays(PluginCall call) {
        JSArray out = new JSArray();
        String[] proj = { ContactsContract.Data.DISPLAY_NAME, ContactsContract.CommonDataKinds.Event.START_DATE, ContactsContract.CommonDataKinds.Event.TYPE };
        String sel = ContactsContract.Data.MIMETYPE + "=? AND (" + ContactsContract.CommonDataKinds.Event.TYPE + "=? OR " + ContactsContract.CommonDataKinds.Event.TYPE + "=?)";
        String[] args = { ContactsContract.CommonDataKinds.Event.CONTENT_ITEM_TYPE,
            String.valueOf(ContactsContract.CommonDataKinds.Event.TYPE_BIRTHDAY), String.valueOf(ContactsContract.CommonDataKinds.Event.TYPE_ANNIVERSARY) };
        try (Cursor c = getContext().getContentResolver().query(ContactsContract.Data.CONTENT_URI, proj, sel, args, ContactsContract.Data.DISPLAY_NAME)) {
            if (c != null) while (c.moveToNext()) {
                JSObject o = new JSObject();
                o.put("name", c.getString(0));
                o.put("date", c.getString(1));
                o.put("type", c.getInt(2) == ContactsContract.CommonDataKinds.Event.TYPE_BIRTHDAY ? "birthday" : "anniversary");
                out.put(o);
            }
        } catch (Exception e) { call.reject(e.getMessage()); return; }
        JSObject ret = new JSObject(); ret.put("result", out); call.resolve(ret);
    }

    private static final int AUTH = BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    /** Whether the device can confirm the user (fingerprint / face / screen lock PIN, pattern or password). */
    @PluginMethod
    public void lockStatus(PluginCall call) {
        int r = BiometricManager.from(getContext()).canAuthenticate(AUTH);
        JSObject ret = new JSObject();
        ret.put("available", r == BiometricManager.BIOMETRIC_SUCCESS);
        ret.put("code", r);
        call.resolve(ret);
    }

    /** System prompt: fingerprint / face, or the device screen lock. Resolves { ok } – never rejects. */
    @PluginMethod
    public void authenticate(PluginCall call) {
        final String title = call.getString("title", "אימות");
        final String subtitle = call.getString("subtitle", "");
        getActivity().runOnUiThread(() -> {
            try {
                BiometricPrompt bp = new BiometricPrompt((FragmentActivity) getActivity(), ContextCompat.getMainExecutor(getContext()),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            JSObject ret = new JSObject(); ret.put("ok", true); call.resolve(ret);
                        }
                        @Override public void onAuthenticationError(int code, CharSequence msg) {
                            JSObject ret = new JSObject(); ret.put("ok", false); ret.put("code", code); ret.put("error", String.valueOf(msg)); call.resolve(ret);
                        }
                    });
                BiometricPrompt.PromptInfo.Builder b = new BiometricPrompt.PromptInfo.Builder().setTitle(title).setAllowedAuthenticators(AUTH);
                if (!subtitle.isEmpty()) b.setSubtitle(subtitle);
                bp.authenticate(b.build());
            } catch (Exception e) {
                JSObject ret = new JSObject(); ret.put("ok", false); ret.put("error", String.valueOf(e.getMessage())); call.resolve(ret);
            }
        });
    }

    /** Opens an attached file (base64) with the phone's viewer; falls back to "open with…" for any app. */
    @PluginMethod
    public void openFile(PluginCall call) {
        try {
            String name = call.getString("name", "file").replaceAll("[\\\\/:*?\"<>|]", "_");
            String mime = call.getString("mime", "application/octet-stream");
            byte[] bytes = android.util.Base64.decode(call.getString("data", ""), android.util.Base64.DEFAULT);
            File dir = new File(getContext().getCacheDir(), "attachments");
            if (!dir.exists()) dir.mkdirs();
            File f = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(f)) { out.write(bytes); }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent view = new Intent(Intent.ACTION_VIEW);
            view.setDataAndType(uri, mime);
            view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            if (tryStart(view)) { call.resolve(); return; }
            Intent any = new Intent(Intent.ACTION_VIEW);
            any.setDataAndType(uri, "*/*");
            any.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            if (tryStart(Intent.createChooser(any, "פתיחה באמצעות"))) { call.resolve(); return; }
            call.reject("אין במכשיר אפליקציה שפותחת קובץ מהסוג הזה");
        } catch (Exception e) {
            call.reject("פתיחת הקובץ נכשלה: " + e.getMessage());
        }
    }
}
