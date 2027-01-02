package com.abraham.arcadia;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * Mientras Arcadia sube tus proyectos a la nube, este servicio evita que Android congele la app al salirte o apagar la pantalla,
 * y enseña el avance en una notificación silenciosa. La subida la hace la página (js/nube.js); aquí solo se le da permiso de seguir.
 */
public class UploadService extends Service {
    static final String CHANNEL = "arcadia_subida";
    static final int NOTIF_ID = 8;
    /** Tope por si la página nunca avisa que terminó: no gastar pila para siempre. */
    private static final long MAX_MS = 2 * 60 * 60 * 1000L;

    static UploadService instance;
    private static volatile boolean wanted;
    private static String title = "Subiendo tus proyectos", text = "";
    private static int percent;
    private PowerManager.WakeLock awake;

    static void show(Context ctx, String t, String x, int p) {
        title = t; text = x; percent = p;
        if (instance != null) { instance.paint(); return; }
        if (wanted) return;                       // ya se pidió y está por arrancar
        wanted = true;
        try { ContextCompat.startForegroundService(ctx, new Intent(ctx, UploadService.class)); }
        catch (RuntimeException e) { wanted = false; throw e; }   // Android no deja arrancarlo si la app no está a la vista
    }

    static void hide() {
        wanted = false;
        if (instance != null) instance.finish();
    }

    @Override public void onCreate() {
        super.onCreate();
        instance = this;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Subida de proyectos", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification n = build();                 // aunque ya no haga falta, Android exige mostrarla antes de cerrar
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        else startForeground(NOTIF_ID, n);
        if (!wanted) { finish(); return START_NOT_STICKY; }
        if (awake == null) {
            awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "arcadia:subida");
            awake.setReferenceCounted(false);
        }
        awake.acquire(MAX_MS);
        return START_NOT_STICKY;
    }

    private Notification build() {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_arcadia)
            .setContentTitle(title)
            .setContentText(text)
            .setProgress(100, percent, percent <= 0)
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (open != null) b.setContentIntent(PendingIntent.getActivity(this, 2, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        return b.build();
    }

    private void paint() {
        try { getSystemService(NotificationManager.class).notify(NOTIF_ID, build()); } catch (Exception ignored) {}
    }

    private void finish() {
        if (awake != null && awake.isHeld()) awake.release();
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        stopSelf();
    }

    /** Android 15 deja 6 horas al día para subir; al acabarse hay que cerrar. La página sigue cuando abras la app. */
    @Override public void onTimeout(int startId, int fgsType) { wanted = false; finish(); }

    @Override public void onTaskRemoved(Intent rootIntent) { wanted = false; finish(); }

    @Override public void onDestroy() {
        if (awake != null && awake.isHeld()) awake.release();
        instance = null;
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
