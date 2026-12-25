package com.moon.paruu;

import android.Manifest;
import android.content.Intent;
import android.content.Context;
import android.content.BroadcastReceiver;
import android.content.IntentFilter;
import android.os.Build;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "MoonWake",
    permissions = {
        @Permission(
            alias = "microphone",
            strings = { Manifest.permission.RECORD_AUDIO }
        )
    }
)
public class MoonWakePlugin extends Plugin {
    private BroadcastReceiver wakeReceiver;
    private boolean receiverRegistered = false;

    @Override
    public void load() {
        wakeReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (MoonWakeService.ACTION_DETECTED.equals(intent.getAction())) {
                    JSObject data = new JSObject();
                    data.put("keyword", intent.getStringExtra("keyword"));
                    notifyListeners("wakeDetected", data);
                }
            }
        };

        IntentFilter filter = new IntentFilter(MoonWakeService.ACTION_DETECTED);
        if (Build.VERSION.SDK_INT >= 33) {
            getContext().registerReceiver(
                wakeReceiver, filter, Context.RECEIVER_NOT_EXPORTED
            );
        } else {
            getContext().registerReceiver(wakeReceiver, filter);
        }
        receiverRegistered = true;
    }

    @Override
    protected void handleOnDestroy() {
        if (receiverRegistered && wakeReceiver != null) {
            try {
                getContext().unregisterReceiver(wakeReceiver);
            } catch (Exception ignored) {}
            receiverRegistered = false;
        }
        super.handleOnDestroy();
    }


    @PluginMethod
    public void startListening(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermissionCallback");
            return;
        }
        startWakeService(call);
    }

    @PermissionCallback
    private void microphonePermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("MOON ko microphone permission chahiye.");
            return;
        }
        startWakeService(call);
    }

    private void startWakeService(PluginCall call) {
        try {
            Intent intent = new Intent(getContext(), MoonWakeService.class);
            intent.setAction(MoonWakeService.ACTION_START);

            if (Build.VERSION.SDK_INT >= 26) {
                getContext().startForegroundService(intent);
            } else {
                getContext().startService(intent);
            }

            JSObject result = new JSObject();
            result.put("status", "starting");
            result.put("message", "MOON wake listener starting");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("MOON wake service start nahi hua: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        try {
            Intent intent = new Intent(getContext(), MoonWakeService.class);
            intent.setAction(MoonWakeService.ACTION_STOP);
            getContext().startService(intent);

            JSObject result = new JSObject();
            result.put("status", "stopping");
            call.resolve(result);
        } catch (Exception e) {
            call.reject("MOON wake service stop nahi hua: " + e.getMessage(), e);
        }
    }
}
