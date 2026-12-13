package com.aroga.app;

import android.app.*;
import android.content.*;
import android.media.*;
import android.net.Uri;
import android.os.*;
import org.json.*;

public class TaskRinger extends Service {
    private MediaPlayer player;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private static volatile String active;
    static void stopIfActive(Context c, String id) { if (id != null && id.equals(active)) c.stopService(new Intent(c, TaskRinger.class)); }
    @Override public int onStartCommand(Intent i, int flags, int startId) {
        if (i == null || "stop".equals(i.getAction())) { stopSelf(); return START_NOT_STICKY; }
        try {
            JSONObject t = new JSONObject(i.getStringExtra("task")); active = t.getString("id");
            PendingIntent stop = PendingIntent.getService(this, 0, new Intent(this, TaskRinger.class).setAction("stop"), TaskAlerts.FLAGS);
            Notification n = TaskAlerts.builder(this,true).setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setCategory(Notification.CATEGORY_ALARM).setPriority(Notification.PRIORITY_HIGH).setOngoing(true)
                .setContentTitle(t.getString("text")).setContentText(t.getString("title")).setContentIntent(TaskAlerts.open(this,t))
                .addAction(android.R.drawable.ic_media_pause, "Stop alarm", stop).build();
            startForeground(2401,n);
            if (player != null) player.release();
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            Uri sound = RingtoneManager.getActualDefaultRingtoneUri(this,RingtoneManager.TYPE_ALARM);
            if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            String chosen = t.optString("sound");
            if (chosen.startsWith("content://")) {
                try { player.setDataSource(this,Uri.parse(chosen)); }
                catch (Exception unavailable) { player.reset(); player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()); player.setDataSource(this,sound); }
            } else player.setDataSource(this,sound);
            player.setLooping(true); player.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
            player.prepare(); player.start();
            handler.removeCallbacksAndMessages(null); handler.postDelayed(this::stopSelf, 10 * 60_000L);
        } catch (Exception e) { android.util.Log.e("Aroga","Alarm playback failed",e); stopSelf(); }
        return START_NOT_STICKY;
    }
    @Override public void onDestroy() { active = null; handler.removeCallbacksAndMessages(null); if (player != null) player.release(); stopForeground(true); super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
}