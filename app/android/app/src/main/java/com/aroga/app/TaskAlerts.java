package com.aroga.app;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import org.json.*;
import java.util.*;

public class TaskAlerts extends BroadcastReceiver {
    static final String FIRE = "com.aroga.app.DUE", OPEN = "com.aroga.app.OPEN_TASK";
    static final String NORMAL = "aroga-tasks-v2", RING = "aroga-alarms-v1";
    static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("task-alerts", Context.MODE_PRIVATE); }
    static Uri uri(String id) { return new Uri.Builder().scheme("aroga").authority("task").appendPath(id).build(); }
    static PendingIntent timer(Context c, String id, long due) {
        Intent i = new Intent(c, TaskAlerts.class).setAction(FIRE).setData(uri(id)).putExtra("due", due);
        return PendingIntent.getBroadcast(c, 0, i, FLAGS);
    }
    static PendingIntent open(Context c, JSONObject t) throws JSONException {
        Intent i = new Intent(c, MainActivity.class).setAction(OPEN).setData(uri(t.getString("id")))
            .putExtra("page", t.getString("page")).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 0, i, FLAGS);
    }
    static long next(JSONObject task, long now) throws JSONException {
        long start = task.getLong("at");
        if (start > now) return start;
        String repeat = task.optString("repeat");
        if (!repeat.equals("daily") && !repeat.equals("weekly")) return 0;
        Calendar base = Calendar.getInstance(), day = Calendar.getInstance();
        base.setTimeInMillis(start); day.setTimeInMillis(now);
        day.set(Calendar.HOUR_OF_DAY, base.get(Calendar.HOUR_OF_DAY)); day.set(Calendar.MINUTE, base.get(Calendar.MINUTE));
        day.set(Calendar.SECOND, base.get(Calendar.SECOND)); day.set(Calendar.MILLISECOND, base.get(Calendar.MILLISECOND));
        if (repeat.equals("weekly")) day.add(Calendar.DATE, (base.get(Calendar.DAY_OF_WEEK) - day.get(Calendar.DAY_OF_WEEK) + 7) % 7);
        if (day.getTimeInMillis() <= now) day.add(Calendar.DATE, repeat.equals("weekly") ? 7 : 1);
        return day.getTimeInMillis();
    }
    static void arm(Context c, JSONObject task, long due) throws JSONException {
        AlarmManager a = c.getSystemService(AlarmManager.class);
        PendingIntent pi = timer(c, task.getString("id"), due);
        if (due == 0) { a.cancel(pi); return; }
        if (Build.VERSION.SDK_INT >= 31 && !a.canScheduleExactAlarms()) {
            if (task.optBoolean("alarm")) throw new SecurityException("Allow Alarms & reminders in Android Settings");
            a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, pi);
        } else if (task.optBoolean("alarm")) a.setAlarmClock(new AlarmManager.AlarmClockInfo(due, open(c, task)), pi);
        else a.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, pi);
    }
    static synchronized void sync(Context c, JSONArray tasks) throws JSONException {
        SharedPreferences p = prefs(c);
        Set<String> removed = new HashSet<>(p.getAll().keySet());
        SecurityException withheld = null;
        for (int n = 0; n < tasks.length(); n++) {
            JSONObject t = tasks.getJSONObject(n);
            String id = t.getString("id");
            removed.remove(id);
            String old = p.getString(id, null);
            if (old != null) {
                JSONObject previous = new JSONObject(old);
                if (!previous.optBoolean("blocked") && previous.getJSONObject("task").toString().equals(t.toString())) continue;
            }
            c.getSystemService(NotificationManager.class).cancel(id, 1);
            try { store(c, t, next(t, System.currentTimeMillis())); }
            catch (SecurityException e) { withheld = e; }
        }
        for (String id : removed) {
            c.getSystemService(AlarmManager.class).cancel(timer(c, id, 0));
            c.getSystemService(NotificationManager.class).cancel(id, 1);
            TaskRinger.stopIfActive(c, id);
            p.edit().remove(id).apply();
        }
        if (withheld != null) throw withheld;
    }
    static void store(Context c, JSONObject t, long due) throws JSONException {
        try { arm(c, t, due); } catch (SecurityException denied) {
            c.getSystemService(AlarmManager.class).cancel(timer(c,t.getString("id"),0));
            prefs(c).edit().putString(t.getString("id"),new JSONObject().put("task",t).put("due",0).put("blocked",true).toString()).apply();
            throw denied;
        }
        prefs(c).edit().putString(t.getString("id"), new JSONObject().put("task", t).put("due", due).toString()).apply();
    }
    static Notification.Builder builder(Context c, boolean alarm) {
        String channel = alarm ? RING : NORMAL;
        if (Build.VERSION.SDK_INT < 26) return new Notification.Builder(c);
        NotificationChannel ch = new NotificationChannel(channel, alarm ? "Alarm clock" : "Task reminders", NotificationManager.IMPORTANCE_HIGH);
        if (alarm) ch.setSound(null, null);
        c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        return new Notification.Builder(c, channel);
    }
    @Override public void onReceive(Context c, Intent i) {
        synchronized (TaskAlerts.class) {
            try {
                if (!FIRE.equals(i.getAction())) {
                    for (Object entry : prefs(c).getAll().values()) {
                        JSONObject t = new JSONObject((String)entry).getJSONObject("task");
                        try { store(c, t, next(t, System.currentTimeMillis())); } catch (SecurityException denied) { android.util.Log.w("Aroga","Exact alarm permission required",denied); }
                    }
                    return;
                }
                String id = i.getData().getLastPathSegment();
                String saved = prefs(c).getString(id, null);
                if (saved == null) return;
                JSONObject record = new JSONObject(saved), t = record.getJSONObject("task");
                long due = record.getLong("due"), now = System.currentTimeMillis();
                if (due == 0 || due != i.getLongExtra("due", -1)) return;
                if (now < due) { arm(c, t, due); return; }
                store(c, t, next(t, now));
                if (t.optBoolean("alarm")) {
                    Intent ring = new Intent(c, TaskRinger.class).putExtra("task", t.toString());
                    if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(ring); else c.startService(ring);
                } else {
                    Notification.Builder b = builder(c,false).setSmallIcon(android.R.drawable.ic_popup_reminder)
                        .setContentTitle(t.getString("text")).setContentText(t.getString("title")).setContentIntent(open(c,t)).setAutoCancel(true);
                    if (Build.VERSION.SDK_INT < 26) b.setDefaults(Notification.DEFAULT_ALL);
                    c.getSystemService(NotificationManager.class).notify(id, 1, b.build());
                }
            } catch (Exception e) { android.util.Log.e("Aroga", "Task alert failed", e); }
        }
    }
}