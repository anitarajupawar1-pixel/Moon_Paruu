package com.moon.paruu;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.JSObject;

@CapacitorPlugin(name = "MoonControl")
public class MoonControlPlugin extends Plugin {

    @PluginMethod
    public void openApp(PluginCall call) {
        String packageName = call.getString("packageName", "").trim();

        if (!packageName.matches("[a-zA-Z0-9_]+(\\.[a-zA-Z0-9_]+)+")) {
            call.reject("Invalid app package name");
            return;
        }

        try {
            PackageManager pm = getContext().getPackageManager();
            Intent intent = pm.getLaunchIntentForPackage(packageName);

            if (intent == null) {
                call.reject("App installed nahi hai ya launch nahi ho sakta");
                return;
            }

            getActivity().startActivity(intent);
            JSObject result = new JSObject();
            result.put("status", "opened");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("App open nahi ho paaya: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String setting = call.getString("setting", "").trim();
        Intent intent;

        switch (setting) {
            case "wifi":
                intent = new Intent(Settings.ACTION_WIFI_SETTINGS);
                break;
            case "bluetooth":
                intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
                break;
            case "sound":
                intent = new Intent(Settings.ACTION_SOUND_SETTINGS);
                break;
            case "display":
                intent = new Intent(Settings.ACTION_DISPLAY_SETTINGS);
                break;
            default:
                call.reject("Unsupported settings option");
                return;
        }

        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("status", "opened");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Settings open nahi hui: " + e.getMessage(), e);
        }
    }
}
