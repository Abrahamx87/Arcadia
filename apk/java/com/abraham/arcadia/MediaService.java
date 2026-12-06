package com.abraham.arcadia;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.os.SystemClock;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * La "sesión de música" de Arcadia en Android (como la de Opsound o YT Music):
 *  · tarjeta en notificaciones y pantalla de bloqueo con portada y botones
 *  · aparece en el panel de bocinas de Samsung (JBL, Bose, tele…)
 *  · foco de audio: si otra app empieza a sonar, avisa para que Arcadia se pause
 *  · mantiene viva la app mientras suena con la pantalla apagada
 * El sonido en sí lo sigue haciendo la página (Web Audio); este servicio solo lo "representa".
 */
public class MediaService extends Service {
    static final String CHANNEL = "arcadia_musica";
    static final int NOTIF_ID = 7;
    static final String ACT_PLAY = "arcadia.PLAY", ACT_PAUSE = "arcadia.PAUSE", ACT_NEXT = "arcadia.NEXT", ACT_PREV = "arcadia.PREV";

    /** Lo que está sonando, tal como lo manda la página. */
    static class State {
        String title = "Arcadia", artist = "Abraham", album = "Arcadia";
        boolean playing;
        long positionMs, durationMs;
        boolean hasNext;
    }

    static MediaService instance;
    static State pending = new State();
    static Bitmap art;

    private MediaSessionCompat session;
    private AudioManager audio;
    private AudioFocusRequest focusRequest;
    private boolean hasFocus;
    private boolean foreground;
    private State st = new State();

    /** La página avisa un cambio (play, pausa, adelantar, otra canción). */
    static void push(Context ctx, State s) {
        pending = s;
        if (instance != null) { instance.apply(s); return; }
        if (!s.playing) return; // en pausa y sin servicio: no hace falta arrancarlo
        ContextCompat.startForegroundService(ctx, new Intent(ctx, MediaService.class));
    }

    static void stopAll(Context ctx) {
        if (instance != null) instance.shutdown();
    }

    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            // Se desconectaron los audífonos o la bocina: pausar, como cualquier app de música
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(i.getAction()) && st.playing) emit("pause", -1);
        }
    };

    private final AudioManager.OnAudioFocusChangeListener focusListener = change -> {
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            hasFocus = false;
            if (st.playing) emit("focusLost", -1);
        }
    };

    @Override public void onCreate() {
        super.onCreate();
        instance = this;
        audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Música de Arcadia", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        session = new MediaSessionCompat(this, "Arcadia");
        session.setCallback(new MediaSessionCompat.Callback() {
            @Override public void onPlay() { emit("play", -1); }
            @Override public void onPause() { emit("pause", -1); }
            @Override public void onStop() { emit("pause", -1); }
            @Override public void onSkipToNext() { emit("next", -1); }
            @Override public void onSkipToPrevious() { emit("prev", -1); }
            @Override public void onSeekTo(long pos) { emit("seek", pos / 1000.0); }
        });
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open != null) session.setSessionActivity(PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        session.setActive(true);
        ContextCompat.registerReceiver(this, noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null ? intent.getAction() : null;
        if (ACT_PLAY.equals(a)) emit("play", -1);
        else if (ACT_PAUSE.equals(a)) emit("pause", -1);
        else if (ACT_NEXT.equals(a)) emit("next", -1);
        else if (ACT_PREV.equals(a)) emit("prev", -1);
        apply(pending);
        return START_NOT_STICKY;
    }

    private void emit(String action, double seek) {
        ArcadiaNativePlugin p = ArcadiaNativePlugin.instance;
        if (p != null) p.emitMedia(action, seek);
    }

    void apply(State s) {
        st = s;
        MediaMetadataCompat.Builder md = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, s.title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, s.artist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, s.album)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, s.durationMs);
        if (art != null) md.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, art);
        session.setMetadata(md.build());

        long actions = PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE | PlaybackStateCompat.ACTION_PLAY_PAUSE
            | PlaybackStateCompat.ACTION_SEEK_TO | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS | PlaybackStateCompat.ACTION_STOP;
        if (s.hasNext) actions |= PlaybackStateCompat.ACTION_SKIP_TO_NEXT;
        session.setPlaybackState(new PlaybackStateCompat.Builder()
            .setActions(actions)
            .setState(s.playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED,
                s.positionMs, s.playing ? 1f : 0f, SystemClock.elapsedRealtime())
            .build());
        session.setActive(true);

        if (s.playing) requestFocus();
        else abandonFocus();

        Notification n = buildNotification(s);
        if (s.playing) {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTIF_ID, n);
            foreground = true;
        } else {
            if (foreground) {
                if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_DETACH);
                else stopForeground(false);
                foreground = false;
            }
            notifySafe(n);
        }
    }

    @SuppressLint("MissingPermission")
    private void notifySafe(Notification n) {
        try { getSystemService(NotificationManager.class).notify(NOTIF_ID, n); } catch (Exception ignored) {}
    }

    private PendingIntent action(String a, int code) {
        Intent i = new Intent(this, MediaService.class).setAction(a);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification buildNotification(State s) {
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_arcadia)
            .setContentTitle(s.title)
            .setContentText(s.artist)
            .setSubText(s.album)
            .setLargeIcon(art)
            .setContentIntent(session.getController().getSessionActivity())
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setOngoing(s.playing)
            .addAction(android.R.drawable.ic_media_previous, "Anterior", action(ACT_PREV, 11))
            .addAction(s.playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                s.playing ? "Pausar" : "Reproducir", action(s.playing ? ACT_PAUSE : ACT_PLAY, 12))
            .addAction(android.R.drawable.ic_media_next, "Siguiente", action(ACT_NEXT, 13))
            .setStyle(new androidx.media.app.NotificationCompat.MediaStyle()
                .setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2));
        return b.build();
    }

    private void requestFocus() {
        if (hasFocus) return;
        int r;
        if (Build.VERSION.SDK_INT >= 26) {
            if (focusRequest == null) {
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setOnAudioFocusChangeListener(focusListener)
                    .build();
            }
            r = audio.requestAudioFocus(focusRequest);
        } else {
            r = audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
        hasFocus = r == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    private void abandonFocus() {
        if (!hasFocus) return;
        if (Build.VERSION.SDK_INT >= 26 && focusRequest != null) audio.abandonAudioFocusRequest(focusRequest);
        else audio.abandonAudioFocus(focusListener);
        hasFocus = false;
    }

    void shutdown() {
        abandonFocus();
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        stopSelf();
    }

    @Override public void onTaskRemoved(Intent rootIntent) {
        // Cerraste la app desde recientes: se apaga la música y se quita la tarjeta
        shutdown();
        super.onTaskRemoved(rootIntent);
    }

    @Override public void onDestroy() {
        try { unregisterReceiver(noisy); } catch (Exception ignored) {}
        abandonFocus();
        session.setActive(false);
        session.release();
        instance = null;
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
