package com.aroga.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

@CapacitorPlugin(name = "ArogaUpdates")
public class UpdatePlugin extends Plugin {
    private static final String RELEASES = "https://github.com/" + BuildConfig.UPDATE_REPOSITORY + "/releases";
    private static final int MAX_APK = 100 * 1024 * 1024;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Release checked;

    private static class Release {
        final String version, url, digest;
        final long build, bytes;

        Release(JSONObject manifest) throws Exception {
            version = manifest.getString("version");
            JSONObject android = manifest.getJSONObject("android");
            build = android.getLong("build");
            bytes = android.getLong("bytes");
            url = android.getString("url");
            digest = android.getString("sha256");
            if (!version.matches("[0-9]{1,6}(\\.[0-9]{1,6}){2}") || build < 1 || bytes < 1 || bytes > MAX_APK
                || !digest.matches("[a-f0-9]{64}")
                || !url.equals(RELEASES + "/download/v" + version + "/Aroga-v" + version + ".apk")) {
                throw new IOException("Invalid Android release.");
            }
        }
    }

    @Override
    protected void handleOnDestroy() { worker.shutdownNow(); }

    @PluginMethod
    public void checkUpdate(PluginCall call) {
        worker.execute(() -> {
            checked = null;
            try {
                HttpsURLConnection connection = connect(RELEASES + "/latest/download/latest.json");
                JSONObject manifest;
                try (InputStream in = connection.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[4096];
                    for (int count; (count = in.read(buffer)) != -1;) {
                        if (out.size() + count > 65536) throw new IOException("Update information is too large.");
                        out.write(buffer,0,count);
                    }
                    manifest = new JSONObject(out.toString(StandardCharsets.UTF_8.name()));
                } finally { connection.disconnect(); }
                Release release = new Release(manifest);
                if (release.build <= BuildConfig.VERSION_CODE) {
                    call.resolve(new JSObject().put("value",JSONObject.NULL));
                    return;
                }
                checked = release;
                call.resolve(new JSObject().put("value",new JSObject()
                    .put("version",release.version).put("notes",manifest.optString("notes",""))));
            } catch (Exception e) {
                call.reject("Could not check for updates. Check your connection and try again.");
            }
        });
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        if (!canInstall()) {
            call.resolve(new JSObject().put("permission",true));
            return;
        }
        worker.execute(() -> {
            Release release = checked;
            if (release == null || !release.version.equals(call.getString("version"))) {
                call.reject("Check for updates again before installing.");
                return;
            }
            File file = new File(getContext().getCacheDir(),"aroga-update.apk");
            try {
                download(release,file);
                verifyPackage(release,file);
                getActivity().runOnUiThread(() -> {
                    try {
                        Uri uri = FileProvider.getUriForFile(getContext(),getContext().getPackageName()+".fileprovider",file);
                        Intent intent = new Intent(Intent.ACTION_VIEW)
                            .setDataAndType(uri,"application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        getActivity().startActivity(intent);
                        call.resolve(new JSObject().put("installerOpened",true));
                    } catch (Exception e) { call.reject("Android could not open the package installer."); }
                });
            } catch (Exception e) {
                if (file.exists()) file.delete();
                call.reject("The update could not be downloaded or verified. Try again.");
            }
        });
    }

    @PluginMethod
    public void allowInstall(PluginCall call) {
        if (canInstall()) {
            call.resolve(new JSObject().put("allowed",true));
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.fromParts("package",getContext().getPackageName(),null));
            startActivityForResult(call,intent,"installationPermission");
        } catch (Exception e) { call.reject("Android could not open installation settings."); }
    }

    @ActivityCallback
    private void installationPermission(PluginCall call, ActivityResult result) {
        if (call != null) call.resolve(new JSObject().put("allowed",canInstall()));
    }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
    }

    private HttpsURLConnection connect(String target) throws IOException {
        URL url = new URL(target);
        for (int redirect = 0; redirect <= 4; redirect++) {
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null || url.getPort() != -1
                || !("github.com".equals(host) || "release-assets.githubusercontent.com".equals(host)
                  || "objects.githubusercontent.com".equals(host) || "github-releases.githubusercontent.com".equals(host))) {
                throw new IOException("Unapproved release host.");
            }
            HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(15000);
            connection.setRequestProperty("User-Agent","Aroga Android Updates");
            int status;
            try { status = connection.getResponseCode(); }
            catch (IOException e) { connection.disconnect(); throw e; }
            if (status == 200) return connection;
            String location = connection.getHeaderField("Location");
            connection.disconnect();
            if (status < 300 || status > 399 || location == null) throw new IOException("Release unavailable.");
            url = new URL(url,location);
        }
        throw new IOException("Too many redirects.");
    }

    private void download(Release release, File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long received = 0, last = 0, deadline = SystemClock.elapsedRealtime() + 180000;
        HttpsURLConnection connection = connect(release.url);
        try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(file)) {
            byte[] buffer = new byte[65536];
            for (int count; (count = in.read(buffer)) != -1;) {
                received += count;
                long now = SystemClock.elapsedRealtime();
                if (Thread.currentThread().isInterrupted() || received > release.bytes || now >= deadline)
                    throw new IOException("Android download exceeded its limit.");
                out.write(buffer,0,count);
                digest.update(buffer,0,count);
                if (now - last >= 160) {
                    notifyListeners("updateProgress",new JSObject().put("downloaded",received).put("total",release.bytes));
                    last = now;
                }
            }
        } finally { connection.disconnect(); }
        StringBuilder hash = new StringBuilder(64);
        for (byte value : digest.digest()) {
            hash.append(Character.forDigit((value & 255) >>> 4,16));
            hash.append(Character.forDigit(value & 15,16));
        }
        if (received != release.bytes || !release.digest.contentEquals(hash)) throw new IOException("APK checksum mismatch.");
    }

    @SuppressWarnings("deprecation")
    private void verifyPackage(Release release, File file) throws Exception {
        PackageManager manager = getContext().getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo archive = manager.getPackageArchiveInfo(file.getAbsolutePath(),flags);
        PackageInfo installed = manager.getPackageInfo(getContext().getPackageName(),flags);
        if (archive == null || !installed.packageName.equals(archive.packageName)
            || !release.version.equals(archive.versionName)
            || release.build != (Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode)) {
            throw new IOException("Unexpected APK version or app.");
        }
        Signature[] original = certificates(installed);
        Signature[] candidate = certificates(archive);
        if (original == null || candidate == null || original.length == 0
            || !new HashSet<>(Arrays.asList(original)).equals(new HashSet<>(Arrays.asList(candidate)))) {
            throw new IOException("APK signer does not match this installation.");
        }
    }

    @SuppressWarnings("deprecation")
    private Signature[] certificates(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28) {
            return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
        }
        return info.signatures;
    }
}
