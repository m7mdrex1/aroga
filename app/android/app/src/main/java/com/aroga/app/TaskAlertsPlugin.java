package com.aroga.app;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name="TaskAlerts")
public class TaskAlertsPlugin extends Plugin {
    @PluginMethod public void saveTheme(PluginCall call) {
        getContext().getSharedPreferences("appearance",0).edit().putString("theme",call.getString("theme","system")).apply();
        call.resolve();
    }
    @PluginMethod public void sync(PluginCall call) {
        try { TaskAlerts.sync(getContext(),call.getArray("tasks")); call.resolve(); }
        catch (Exception e) { call.reject(e.getMessage(),e); }
    }
    @Override protected void handleOnNewIntent(Intent i) {
        if (!TaskAlerts.OPEN.equals(i.getAction()) || i.getData() == null) return;
        String id = i.getData().getLastPathSegment();
        TaskRinger.stopIfActive(getContext(), id);
        notifyListeners("openTask",new JSObject().put("pageId",i.getStringExtra("page")).put("blockId",id),true);
        i.setAction(Intent.ACTION_MAIN); i.setData(null);
    }
    @PluginMethod public void pickSound(PluginCall call) {
        String selected = call.getString("uri","");
        android.net.Uri defaultSound = android.provider.Settings.System.DEFAULT_ALARM_ALERT_URI;
        Intent i = new Intent(android.media.RingtoneManager.ACTION_RINGTONE_PICKER)
            .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_TYPE,android.media.RingtoneManager.TYPE_ALARM)
            .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT,true)
            .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT,false)
            .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI,defaultSound)
            .putExtra(android.media.RingtoneManager.EXTRA_RINGTONE_EXISTING_URI,selected.isEmpty() ? defaultSound : android.net.Uri.parse(selected));
        startActivityForResult(call,i,"finishSound");
    }
    @ActivityCallback private void finishSound(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) { call.resolve(new JSObject().put("chosen",false)); return; }
        android.net.Uri sound = result.getData().getParcelableExtra(android.media.RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
        JSObject reply = new JSObject().put("chosen",true);
        if (sound != null && "content".equals(sound.getScheme()) && !android.media.RingtoneManager.isDefault(sound)) {
            android.media.Ringtone tone = android.media.RingtoneManager.getRingtone(getContext(),sound);
            reply.put("uri",sound.toString()).put("name",tone == null ? "Alarm sound" : tone.getTitle(getContext()));
        }
        call.resolve(reply);
    }
    @PluginMethod public void exportFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json").putExtra(Intent.EXTRA_TITLE,call.getString("name"));
        startActivityForResult(call,i,"finishExport");
    }
    @ActivityCallback private void finishExport(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) { call.resolve(new JSObject().put("saved",false)); return; }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(result.getData().getData(),"wt")) {
            out.write(call.getString("data").getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) { call.reject("Could not write backup",e); return; }
        call.resolve(new JSObject().put("saved",true));
    }
}