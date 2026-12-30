package com.zynova.studio;

import android.content.Context;
import android.content.Intent;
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

    @Override
    public void load() {
        super.load();
        instance = this;
    }

    public static void emitMediaAction(String action) {
        if (instance != null) {
            JSObject data = new JSObject();
            data.put("action", action);
            instance.notifyListeners("action", data, true);
        }
    }

    private boolean hasOverlayPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        return Settings.canDrawOverlays(getContext());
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(ctx)) {
            Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + ctx.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
        }
        JSObject ret = new JSObject();
        ret.put("granted", hasOverlayPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void updateState(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        Context ctx = getContext();

        if (!enabled || !hasOverlayPermission()) {
            try {
                Intent stopIntent = new Intent(ctx, DynamicIslandOverlayService.class);
                stopIntent.setAction(DynamicIslandOverlayService.ACTION_HIDE);
                ctx.startService(stopIntent);
            } catch (Exception ignored) { }
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("reason", !enabled ? "disabled" : "permission_required");
            call.resolve(ret);
            return;
        }

        Intent intent = new Intent(ctx, DynamicIslandOverlayService.class);
        intent.setAction(DynamicIslandOverlayService.ACTION_UPDATE);
        intent.putExtra(DynamicIslandOverlayService.EXTRA_TITLE, call.getString("title", "Zynova"));
        intent.putExtra(DynamicIslandOverlayService.EXTRA_ARTIST, call.getString("artist", ""));
        intent.putExtra(DynamicIslandOverlayService.EXTRA_PLAYING, Boolean.TRUE.equals(call.getBoolean("isPlaying", false)));
        intent.putExtra(DynamicIslandOverlayService.EXTRA_SIZE, call.getString("size", "Sedang"));
        intent.putExtra(DynamicIslandOverlayService.EXTRA_STYLE, call.getString("style", "senja"));

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(intent);
            } else {
                ctx.startService(intent);
            }
        } catch (Exception ignored) { }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void hide(PluginCall call) {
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
