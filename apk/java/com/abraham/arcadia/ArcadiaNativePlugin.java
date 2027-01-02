package com.abraham.arcadia;

import android.Manifest;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Lo que la página de Arcadia le pide a Android: música, archivos y actualizaciones. */
@CapacitorPlugin(name = "ArcadiaNative")
public class ArcadiaNativePlugin extends Plugin {
    static ArcadiaNativePlugin instance;
    private static final String REPO = "Abrahamx87/Arcadia";

    private final ExecutorService files = Executors.newSingleThreadExecutor();
    private final ExecutorService net = Executors.newCachedThreadPool();
    private final Map<String, File> open = new HashMap<>();

    /** Link "arcadia://recibir?d=…" con el que se abrió la app (desde Abraham CT Music). */
    private String launchUrl;

    @Override public void load() {
        instance = this;
        Intent start = getActivity() != null ? getActivity().getIntent() : null;
        if (start != null && start.getData() != null && "arcadia".equals(start.getData().getScheme())) {
            launchUrl = start.getData().toString();
        }
        // Android 13+: permiso para la tarjeta de música en notificaciones (una sola vez)
        if (Build.VERSION.SDK_INT >= 33 && getActivity() != null
            && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(getActivity(), new String[]{Manifest.permission.POST_NOTIFICATIONS}, 71);
        }
    }

    // ================= Por dónde sale el sonido (bocina, cable o Bluetooth) =================
    // Los audífonos Bluetooth atrasan el sonido 150–300 ms y la página no se entera sola:
    // aquí se le avisa cada vez que conectas o desconectas algo, para usar la sincronía de ESE aparato.
    private AudioDeviceCallback routeCb;

    private JSObject currentRoute() {
        JSObject o = new JSObject();
        String type = "speaker", name = "Bocina del celular";
        int rank = 0;
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (am != null) {
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                int t = d.getType(), r = 0; String k = null;
                if (t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == 26 /*BLE_HEADSET*/ || t == 27 /*BLE_SPEAKER*/
                    || t == 30 /*BLE_BROADCAST*/ || t == 23 /*HEARING_AID*/) { r = 3; k = "bluetooth"; }
                else if (t == AudioDeviceInfo.TYPE_USB_HEADSET || t == AudioDeviceInfo.TYPE_USB_DEVICE) { r = 2; k = "usb"; }
                else if (t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == AudioDeviceInfo.TYPE_WIRED_HEADSET) { r = 2; k = "wired"; }
                if (k != null && r > rank) {
                    rank = r; type = k;
                    CharSequence pn = d.getProductName();
                    name = pn != null && pn.length() > 0 ? pn.toString() : (k.equals("bluetooth") ? "Audífonos Bluetooth" : "Audífonos");
                }
            }
            // Lo que Android sabe de su propio retraso (incluye el del Bluetooth en muchos celulares). Puede no existir.
            try {
                java.lang.reflect.Method m = AudioManager.class.getMethod("getOutputLatency", int.class);
                Object v = m.invoke(am, AudioManager.STREAM_MUSIC);
                if (v instanceof Integer && (Integer) v > 0) o.put("androidMs", (Integer) v);
            } catch (Throwable ignored) {}
        }
        o.put("type", type);
        o.put("name", name);
        return o;
    }

    /**
     * Al abrir el micrófono, Android a veces pasa el sonido a "modo llamada": los audífonos Bluetooth se
     * oyen bajito (usan el volumen de llamada) y peor. Esto lo regresa al modo normal de música.
     */
    @PluginMethod
    public void normalAudio(PluginCall call) {
        JSObject o = new JSObject();
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (am != null) {
            o.put("modeBefore", am.getMode());
            o.put("scoBefore", am.isBluetoothScoOn());
            try {
                if (Build.VERSION.SDK_INT >= 31) am.clearCommunicationDevice();
                if (am.isBluetoothScoOn()) { am.stopBluetoothSco(); am.setBluetoothScoOn(false); }
                am.setMode(AudioManager.MODE_NORMAL);
            } catch (Throwable ignored) {}
            o.put("mode", am.getMode());
        }
        call.resolve(o);
    }

    @PluginMethod
    public void audioRoute(PluginCall call) {
        if (routeCb == null) {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                routeCb = new AudioDeviceCallback() {
                    @Override public void onAudioDevicesAdded(AudioDeviceInfo[] a) { notifyListeners("route", currentRoute()); }
                    @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] a) { notifyListeners("route", currentRoute()); }
                };
                am.registerAudioDeviceCallback(routeCb, new Handler(Looper.getMainLooper()));
            }
        }
        call.resolve(currentRoute());
    }

    // ================= Llegadas desde la web («Mandar a Arcadia») =================

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        Uri d = intent != null ? intent.getData() : null;
        if (d == null || !"arcadia".equals(d.getScheme())) return;
        JSObject o = new JSObject();
        o.put("url", d.toString());
        notifyListeners("incoming", o);
    }

    /** La página pregunta (una sola vez) si la app se abrió con un envío. */
    @PluginMethod
    public void takeLaunchUrl(PluginCall call) {
        JSObject r = new JSObject();
        if (launchUrl != null) r.put("url", launchUrl);
        launchUrl = null;
        call.resolve(r);
    }

    // ================= Música =================

    void emitMedia(String action, double seek) {
        JSObject o = new JSObject();
        o.put("action", action);
        if (seek >= 0) o.put("seekTime", seek);
        notifyListeners("media", o);
    }

    @PluginMethod
    public void media(PluginCall call) {
        MediaService.State s = new MediaService.State();
        s.title = call.getString("title", "Arcadia");
        s.artist = call.getString("artist", "Abraham");
        s.album = call.getString("album", "Arcadia");
        s.playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        s.positionMs = (long) (call.getDouble("position", 0.0) * 1000);
        s.durationMs = (long) (call.getDouble("duration", 0.0) * 1000);
        s.hasNext = Boolean.TRUE.equals(call.getBoolean("hasNext", false));
        String a = call.getString("artwork");
        if (a != null && !a.isEmpty()) {
            try {
                byte[] b = Base64.decode(a, Base64.DEFAULT);
                Bitmap bm = BitmapFactory.decodeByteArray(b, 0, b.length);
                if (bm != null) MediaService.art = bm;
            } catch (Exception ignored) {}
        }
        Context ctx = getContext();
        getActivity().runOnUiThread(() -> {
            try { MediaService.push(ctx, s); } catch (Exception e) { android.util.Log.w("Arcadia", "media", e); }
        });
        call.resolve();
    }

    @PluginMethod
    public void mediaStop(PluginCall call) {
        getActivity().runOnUiThread(() -> MediaService.stopAll(getContext()));
        call.resolve();
    }

    // ================= Subida a la nube: seguir aunque te salgas =================

    @PluginMethod
    public void uploading(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        String title = call.getString("title", "Subiendo tus proyectos"), text = call.getString("text", "");
        int percent = call.getInt("percent", 0);
        getActivity().runOnUiThread(() -> {
            try {
                if (on) UploadService.show(getContext(), title, text, percent);
                else UploadService.hide();
                call.resolve();
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    // ================= Archivos (guardar / compartir) =================

    @PluginMethod
    public void fileBegin(PluginCall call) {
        String id = UUID.randomUUID().toString();
        File dir = new File(getContext().getCacheDir(), "salida");
        dir.mkdirs();
        File f = new File(dir, id);
        f.delete();
        open.put(id, f);
        JSObject r = new JSObject();
        r.put("id", id);
        call.resolve(r);
    }

    @PluginMethod
    public void fileChunk(PluginCall call) {
        String id = call.getString("id");
        String data = call.getString("data", "");
        File f = open.get(id);
        if (f == null) { call.reject("Archivo no abierto"); return; }
        files.execute(() -> {
            try (FileOutputStream out = new FileOutputStream(f, true)) {
                out.write(Base64.decode(data, Base64.DEFAULT));
                call.resolve();
            } catch (Exception e) { call.reject("No se pudo escribir: " + e.getMessage()); }
        });
    }

    @PluginMethod
    public void fileEnd(PluginCall call) {
        String id = call.getString("id");
        String name = clean(call.getString("name", "Arcadia"));
        String mime = call.getString("mime", "application/octet-stream");
        String action = call.getString("action", "save");
        File f = open.remove(id);
        if (f == null) { call.reject("Archivo no abierto"); return; }
        files.execute(() -> {
            try {
                if ("share".equals(action)) {
                    File dir = new File(getContext().getCacheDir(), "compartir");
                    dir.mkdirs();
                    File[] old = dir.listFiles();
                    if (old != null) for (File o : old) o.delete();
                    File named = new File(dir, name);
                    if (!f.renameTo(named)) throw new Exception("no se pudo preparar");
                    Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", named);
                    Intent send = new Intent(Intent.ACTION_SEND).setType(mime)
                        .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    Intent chooser = Intent.createChooser(send, name);
                    getActivity().runOnUiThread(() -> getActivity().startActivity(chooser));
                    call.resolve();
                } else {
                    JSObject r = new JSObject();
                    r.put("uri", saveToDownloads(f, name, mime));
                    f.delete();
                    call.resolve(r);
                }
            } catch (Exception e) {
                f.delete();
                call.reject("No se pudo guardar: " + e.getMessage());
            }
        });
    }

    private static String clean(String n) { return n.replaceAll("[\\\\/:*?\"<>|]", "_"); }

    /** Descargas › Arcadia (se ve en la app Mis Archivos). */
    private String saveToDownloads(File src, String name, String mime) throws Exception {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentResolver cr = getContext().getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Arcadia");
            Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new Exception("Android no dio permiso");
            try (InputStream in = new FileInputStream(src); OutputStream out = cr.openOutputStream(uri)) {
                copy(in, out);
            }
            return uri.toString();
        }
        File dir = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Arcadia");
        dir.mkdirs();
        File dst = new File(dir, name);
        try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dst)) { copy(in, out); }
        return dst.getAbsolutePath();
    }

    private static void copy(InputStream in, OutputStream out) throws Exception {
        byte[] buf = new byte[256 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
    }

    // ================= Actualizaciones (como Opsound) =================

    private JSONObject update;   // la versión nueva encontrada
    private File updateFile;

    private long installedCode() throws Exception {
        PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
        return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
    }
    private String installedName() {
        try { return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0).versionName; }
        catch (Exception e) { return "?"; }
    }

    @PluginMethod
    public void appInfo(PluginCall call) {
        try {
            JSObject r = new JSObject();
            r.put("versionName", installedName());
            r.put("versionCode", installedCode());
            call.resolve(r);
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void checkUpdate(PluginCall call) {
        net.execute(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL("https://api.github.com/repos/" + REPO + "/releases/latest").openConnection();
                c.setConnectTimeout(10000); c.setReadTimeout(10000); c.setUseCaches(false);
                c.setRequestProperty("Accept", "application/vnd.github+json");
                if (c.getResponseCode() != 200) throw new Exception("GitHub respondió " + c.getResponseCode());
                String body = readAll(c.getInputStream());
                JSONObject j = new JSONObject(body);
                String tag = j.optString("tag_name");            // android-123
                long code = Long.parseLong(tag.substring(tag.lastIndexOf('-') + 1));
                String notes = j.optString("body");
                JSObject r = new JSObject();
                r.put("installedName", installedName());
                r.put("available", false);
                JSONArray assets = j.optJSONArray("assets");
                if (assets != null && code > installedCode()) {
                    for (int i = 0; i < assets.length(); i++) {
                        JSONObject a = assets.getJSONObject(i);
                        if (!a.optString("name").endsWith(".apk")) continue;
                        Matcher sha = Pattern.compile("<!--\\s*sha256:([0-9a-f]{64})\\s*-->").matcher(notes);
                        Matcher ver = Pattern.compile("<!--\\s*version:([^\\s]+)\\s*-->").matcher(notes);
                        JSONObject u = new JSONObject();
                        u.put("code", code);
                        u.put("url", a.getString("browser_download_url"));
                        u.put("size", a.optLong("size"));
                        u.put("sha256", sha.find() ? sha.group(1) : "");
                        update = u;
                        r.put("available", true);
                        r.put("versionCode", code);
                        r.put("versionName", ver.find() ? ver.group(1) : String.valueOf(code));
                        r.put("size", a.optLong("size"));
                        r.put("notes", cleanNotes(notes));
                        break;
                    }
                }
                call.resolve(r);
            } catch (Exception e) {
                call.reject("No se pudo revisar: " + e.getMessage());
            } finally { if (c != null) c.disconnect(); }
        });
    }

    private static String cleanNotes(String b) {
        StringBuilder out = new StringBuilder();
        for (String line : b.replaceAll("(?s)<!--.*?-->", "").split("\n")) {
            if (line.startsWith("Co-Authored-By:") || line.startsWith("Claude-Session:")) continue;
            out.append(line).append('\n');
        }
        return out.toString().trim();
    }

    private static String readAll(InputStream in) throws Exception {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
        copy(in, b);
        in.close();
        return b.toString("UTF-8");
    }

    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        JSONObject u = update;
        if (u == null) { call.reject("Primero revisa si hay actualización"); return; }
        net.execute(() -> {
            HttpURLConnection c = null;
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                dir.mkdirs();
                File[] old = dir.listFiles();
                if (old != null) for (File o : old) o.delete();
                File apk = new File(dir, "arcadia-" + u.getLong("code") + ".apk");
                c = (HttpURLConnection) new URL(u.getString("url")).openConnection();
                c.setConnectTimeout(10000); c.setReadTimeout(20000); c.setInstanceFollowRedirects(true);
                c.setRequestProperty("User-Agent", "Arcadia");
                if (c.getResponseCode() / 100 != 2) throw new Exception("El servidor respondió " + c.getResponseCode());
                long total = u.optLong("size") > 0 ? u.optLong("size") : c.getContentLengthLong();
                long done = 0, last = 0, t0 = System.nanoTime();
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[128 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        md.update(buf, 0, n);
                        done += n;
                        long now = System.nanoTime();
                        if (now - last > 100_000_000L) {
                            last = now;
                            double secs = (now - t0) / 1e9;
                            JSObject p = new JSObject();
                            p.put("done", done); p.put("total", total);
                            p.put("speed", secs > 0.2 ? (long) (done / secs) : 0);
                            notifyListeners("updateProgress", p);
                        }
                    }
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format("%02x", b));
                String expected = u.optString("sha256");
                if (!expected.isEmpty() && !expected.equalsIgnoreCase(hex.toString())) {
                    apk.delete();
                    throw new Exception("El archivo llegó dañado y se descartó por seguridad. Intenta de nuevo.");
                }
                JSObject p = new JSObject();
                p.put("done", done); p.put("total", total); p.put("speed", 0);
                notifyListeners("updateProgress", p);
                updateFile = apk;
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "No se pudo descargar");
            } finally { if (c != null) c.disconnect(); }
        });
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        File apk = updateFile;
        if (apk == null || !apk.exists()) { call.reject("Primero descarga la actualización"); return; }
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) {
            // Una sola vez: Android pide permitir que Arcadia instale sus propias actualizaciones
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
            getActivity().startActivity(i);
            JSObject r = new JSObject();
            r.put("needsPermission", true);
            call.resolve(r);
            return;
        }
        net.execute(() -> {
            try {
                PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(ctx.getPackageName());
                if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                int sid = pi.createSession(params);
                try (PackageInstaller.Session s = pi.openSession(sid)) {
                    try (OutputStream out = s.openWrite("arcadia.apk", 0, apk.length()); InputStream in = new FileInputStream(apk)) {
                        copy(in, out);
                        s.fsync(out);
                    }
                    Intent intent = new Intent(ctx, InstallResultReceiver.class);
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                    PendingIntent pending = PendingIntent.getBroadcast(ctx, sid, intent, flags);
                    s.commit(pending.getIntentSender());
                }
                JSObject r = new JSObject();
                r.put("ok", true);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("No se pudo instalar: " + e.getMessage());
            }
        });
    }
}
