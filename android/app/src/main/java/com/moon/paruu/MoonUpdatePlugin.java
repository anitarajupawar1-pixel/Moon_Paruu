package com.moon.paruu;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.JSObject;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "MoonUpdate")
public class MoonUpdatePlugin extends Plugin {
    private static final ExecutorService executor =
        Executors.newSingleThreadExecutor();

    private static final String METADATA_URL =
        "https://github.com/anitarajupawar1-pixel/Moon_Paruu/releases/latest/download/moon-update.json";

    private static final String APK_URL =
        "https://github.com/anitarajupawar1-pixel/Moon_Paruu/releases/latest/download/MOON.apk";

    private static final String PREFS = "moon_update";
    private static final String KEY_VERSION = "downloaded_version";
    private static final String KEY_SHA = "downloaded_sha";

    private long getInstalledVersionCode(Context context) throws Exception {
        PackageInfo info = context.getPackageManager()
            .getPackageInfo(context.getPackageName(), 0);

        if (Build.VERSION.SDK_INT >= 28) {
            return info.getLongVersionCode();
        }
        return info.versionCode;
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new java.io.FileInputStream(file)) {
            byte[] buffer = new byte[16384];
            int count;
            while ((count = in.read(buffer)) != -1) {
                digest.update(buffer, 0, count);
            }
        }

        StringBuilder result = new StringBuilder();
        for (byte b : digest.digest()) {
            result.append(String.format("%02x", b & 0xff));
        }
        return result.toString();
    }

    private JSONObject fetchJson(String address) throws Exception {
        HttpURLConnection connection =
            (HttpURLConnection) new URL(address).openConnection();

        try {
            connection.setInstanceFollowRedirects(true);
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(30000);
            connection.setRequestProperty("User-Agent", "MOON-Android-Updater");
            connection.setRequestProperty("Accept", "application/json");
            connection.connect();

            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new Exception("GitHub metadata HTTP " +
                    connection.getResponseCode());
            }

            try (InputStream in = connection.getInputStream()) {
                java.io.ByteArrayOutputStream output =
                    new java.io.ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int count;

                while ((count = in.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                }

                return new JSONObject(output.toString("UTF-8"));
            }
        } finally {
            connection.disconnect();
        }
    }

    @PluginMethod
    public void checkAndDownload(PluginCall call) {
        Context context = getContext();

        executor.execute(() -> {
            HttpURLConnection connection = null;
            File temporary = null;

            try {
                long installedCode = getInstalledVersionCode(context);
                JSONObject metadata = fetchJson(METADATA_URL);

                long latestCode = metadata.getLong("versionCode");
                String latestName = metadata.getString("versionName");
                String expectedSha = metadata.getString("sha256")
                    .toLowerCase();

                if (latestCode <= installedCode) {
                    JSObject result = new JSObject();
                    result.put("status", "up_to_date");
                    result.put("installedVersionCode", installedCode);
                    result.put("latestVersionCode", latestCode);
                    result.put("versionName", latestName);
                    call.resolve(result);
                    return;
                }

                if (!expectedSha.matches("^[a-f0-9]{64}$")) {
                    throw new Exception("Invalid APK SHA-256 metadata");
                }

                File apk = new File(context.getCacheDir(),
                    "MOON-" + latestCode + ".apk");

                String cachedVersion = context.getSharedPreferences(
                    PREFS, Context.MODE_PRIVATE).getString(KEY_VERSION, "");

                String cachedSha = context.getSharedPreferences(
                    PREFS, Context.MODE_PRIVATE).getString(KEY_SHA, "");

                if (apk.isFile() &&
                    cachedVersion.equals(String.valueOf(latestCode)) &&
                    cachedSha.equals(expectedSha) &&
                    sha256(apk).equals(expectedSha)) {

                    JSObject result = new JSObject();
                    result.put("status", "downloaded");
                    result.put("versionCode", latestCode);
                    result.put("versionName", latestName);
                    result.put("cached", true);
                    call.resolve(result);
                    return;
                }

                temporary = new File(context.getCacheDir(),
                    "MOON-" + latestCode + ".download");

                connection = (HttpURLConnection)
                    new URL(APK_URL).openConnection();

                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(120000);
                connection.setRequestProperty("User-Agent",
                    "MOON-Android-Updater");
                connection.connect();

                if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    throw new Exception("APK download HTTP " +
                        connection.getResponseCode());
                }

                try (InputStream in = connection.getInputStream();
                     FileOutputStream out = new FileOutputStream(temporary)) {
                    byte[] buffer = new byte[16384];
                    int count;

                    while ((count = in.read(buffer)) != -1) {
                        out.write(buffer, 0, count);
                    }
                    out.flush();
                }

                if (!temporary.isFile() || temporary.length() < 1024) {
                    throw new Exception("Downloaded APK is incomplete");
                }

                if (!sha256(temporary).equals(expectedSha)) {
                    throw new Exception("APK SHA-256 verification failed");
                }

                if (apk.exists() && !apk.delete()) {
                    throw new Exception("Old cached APK could not be replaced");
                }

                if (!temporary.renameTo(apk)) {
                    throw new Exception("Downloaded APK could not be cached");
                }

                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_VERSION, String.valueOf(latestCode))
                    .putString(KEY_SHA, expectedSha)
                    .apply();

                JSObject result = new JSObject();
                result.put("status", "downloaded");
                result.put("versionCode", latestCode);
                result.put("versionName", latestName);
                result.put("cached", false);
                call.resolve(result);

            } catch (Exception e) {
                if (temporary != null && temporary.exists()) {
                    temporary.delete();
                }
                call.reject("MOON update check failed: " +
                    e.getMessage(), e);
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    @PluginMethod
    public void installDownloaded(PluginCall call) {
        Context context = getContext();

        String version = call.getString("versionCode");
        if (version == null || !version.matches("^\\d+$")) {
            call.reject("Invalid update version");
            return;
        }

        File apk = new File(context.getCacheDir(), "MOON-" + version + ".apk");

        if (!apk.isFile() || apk.length() < 1024) {
            call.reject("Downloaded update APK not found");
            return;
        }

        try {
            android.content.SharedPreferences prefs =
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);

            String cachedVersion = prefs.getString(KEY_VERSION, "");
            String expectedSha = prefs.getString(KEY_SHA, "");

            if (!cachedVersion.equals(version) ||
                !expectedSha.matches("^[a-f0-9]{64}$") ||
                !sha256(apk).equals(expectedSha)) {
                call.reject("Cached APK verification failed. Check for update again.");
                return;
            }
        } catch (Exception e) {
            call.reject("Could not verify cached update APK", e);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.getPackageManager().canRequestPackageInstalls()) {
            try {
                Intent settings = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + context.getPackageName()));
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(settings);

                JSObject result = new JSObject();
                result.put("status", "permission_required");
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Install permission settings could not be opened", e);
            }
            return;
        }

        try {
            Uri uri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                apk
            );

            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(
                uri, "application/vnd.android.package-archive");
            install.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK |
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            );

            context.startActivity(install);

            JSObject result = new JSObject();
            result.put("status", "installer_opened");
            call.resolve(result);

        } catch (Exception e) {
            call.reject("MOON installer could not be opened: " +
                e.getMessage(), e);
        }
    }

    @PluginMethod
    public void getInstalledVersion(PluginCall call) {
        try {
            Context context = getContext();
            PackageInfo info = context.getPackageManager()
                .getPackageInfo(context.getPackageName(), 0);

            JSObject result = new JSObject();
            result.put("versionCode", getInstalledVersionCode(context));
            result.put("versionName", info.versionName);
            call.resolve(result);

        } catch (Exception e) {
            call.reject("Could not read installed MOON version", e);
        }
    }
}
