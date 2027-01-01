package com.zynova.studio;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DynamicIsland")
public class DynamicIslandPlugin extends Plugin {
    private static DynamicIslandPlugin instance;
    private static boolean appInForeground = true;
    private boolean lastServiceActive = false;
    private boolean notificationRequestedOnce = false;

    @Override
    public void load() {
        super.load();
        instance = this;
        appInForeground = true;
    }

    public static void emitMediaAction(String action) {
        if (instance != null) {
            JSObject data = new JSObject();
            data.put("action", action);
            instance.notifyListeners("action", data, true);
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        appInForeground = true;
        JSObject permData = new JSObject();
        permData.put("granted", hasOverlayPermission());
        notifyListeners("overlayPermissionChanged", permData, true);

        if (lastServiceActive) {
            sendForegroundState(true);
        }
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        appInForeground = false;
        if (lastServiceActive) {
            sendForegroundState(false);
        }
    }

    private void sendForegroundState(boolean inForeground) {
        try {
            Context ctx = getContext();
            Intent intent = new Intent(ctx, DynamicIslandOverlayService.class);
            intent.setAction(DynamicIslandOverlayService.ACTION_FOREGROUND);
            intent.putExtra(DynamicIslandOverlayService.EXTRA_IN_FOREGROUND, inForeground);
            ctx.startService(intent);
        } catch (Exception ignored) { }
    }

    private boolean hasOverlayPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        return Settings.canDrawOverlays(getContext());
    }

    private void ensurePostNotificationPermission() {
        if (notificationRequestedOnce || Build.VERSION.SDK_INT < 33) return;
        Activity act = getActivity();
        if (act == null) return;
        if (act.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                != PackageManager.PERMISSION_GRANTED) {
            notificationRequestedOnce = true;
            try {
                act.requestPermissions(
                        new String[] { "android.permission.POST_NOTIFICATIONS" },
                        4209);
            } catch (Exception ignored) { }
        }
    }

    @PluginMethod
    public void canDrawOverlays(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasOverlayPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        Context ctx = getContext();
        Activity act = getActivity();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(ctx)) {
            Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + ctx.getPackageName()));
            if (act != null) {
                act.startActivity(intent);
            } else {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
        }
        JSObject ret = new JSObject();
        ret.put("granted", hasOverlayPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void updateState(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        boolean hasTrack = Boolean.TRUE.equals(call.getBoolean("hasTrack", true));
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
        Context ctx = getContext();

        if (!hasTrack && !isPlaying) {
            lastServiceActive = false;
            try {
                Intent stopIntent = new Intent(ctx, DynamicIslandOverlayService.class);
                stopIntent.setAction(DynamicIslandOverlayService.ACTION_HIDE);
                ctx.startService(stopIntent);
            } catch (Exception ignored) { }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("overlayGranted", hasOverlayPermission());
            call.resolve(ret);
            return;
        }

        ensurePostNotificationPermission();
        lastServiceActive = true;

        boolean overlayPerm = hasOverlayPermission();
        Intent intent = new Intent(ctx, DynamicIslandOverlayService.class);
        intent.setAction(DynamicIslandOverlayService.ACTION_UPDATE);
        intent.putExtra(DynamicIslandOverlayService.EXTRA_TITLE, call.getString("title", "Zynova"));
        intent.putExtra(DynamicIslandOverlayService.EXTRA_ARTIST, call.getString("artist", ""));
        intent.putExtra(DynamicIslandOverlayService.EXTRA_ALBUM, call.getString("album", "Zynova"));
        intent.putExtra(DynamicIslandOverlayService.EXTRA_PLAYING, isPlaying);
        intent.putExtra(DynamicIslandOverlayService.EXTRA_HAS_TRACK, hasTrack);
        intent.putExtra(DynamicIslandOverlayService.EXTRA_OVERLAY_ENABLED, enabled);
        intent.putExtra(DynamicIslandOverlayService.EXTRA_IN_FOREGROUND, appInForeground);
        intent.putExtra(DynamicIslandOverlayService.EXTRA_SIZE, call.getString("size", "Sedang"));
        intent.putExtra(DynamicIslandOverlayService.EXTRA_STYLE, call.getString("style", "senja"));
        intent.putExtra(DynamicIslandOverlayService.EXTRA_ARTWORK_URL, call.getString("artworkUrl", ""));

        Integer durInt = call.getInt("durationMs", 180000);
        Integer posInt = call.getInt("positionMs", 0);
        Float spd = call.getFloat("playbackRate", 1.0f);
        intent.putExtra(DynamicIslandOverlayService.EXTRA_DURATION_MS, durInt != null ? durInt.longValue() : 180000L);
        intent.putExtra(DynamicIslandOverlayService.EXTRA_POSITION_MS, posInt != null ? posInt.longValue() : 0L);
        intent.putExtra(DynamicIslandOverlayService.EXTRA_SPEED, spd != null ? spd : 1.0f);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(intent);
            } else {
                ctx.startService(intent);
            }
        } catch (Exception ignored) { }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("overlayGranted", overlayPerm);
        if (enabled && !overlayPerm) {
            ret.put("reason", "permission_required");
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void hide(PluginCall call) {
        lastServiceActive = false;
        try {
            Context ctx = getContext();
            Intent stopIntent = new Intent(ctx, DynamicIslandOverlayService.class);
            stopIntent.setAction(DynamicIslandOverlayService.ACTION_HIDE);
            ctx.startService(stopIntent);
        } catch (Exception ignored) { }
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}
