package com.moon.paruu;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.media.*;
import android.os.*;
import java.io.*;
import com.k2fsa.sherpa.onnx.*;

public class MoonWakeService extends Service {
    public static final String ACTION_START = "com.moon.paruu.WAKE_START";
    public static final String ACTION_STOP = "com.moon.paruu.WAKE_STOP";
    public static final String ACTION_DETECTED = "com.moon.paruu.WAKE_DETECTED";

    private static final String CHANNEL = "moon_wake_channel";
    private static final int NOTIFICATION_ID = 7311;
    private volatile boolean running = false;
    private volatile String detectedKeyword;
    private Thread worker;
    private AudioRecord recorder;
    private KeywordSpotter spotter;
    private OnlineStream stream;
    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_START : intent.getAction();

        if (ACTION_STOP.equals(action)) {
            stopListening();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }

        if (running) return START_NOT_STICKY;

        if (Build.VERSION.SDK_INT >= 23 &&
            checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            stopSelf();
            return START_NOT_STICKY;
        }

        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= 30) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        detectedKeyword = null;
        running = true;
        worker = new Thread(this::listenLoop, "MoonWakeListener");
        worker.start();
        return START_NOT_STICKY;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL, "MOON Wake Word", NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Hey MOON wake listening status");
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    private Notification buildNotification() {
        Intent stop = new Intent(this, MoonWakeService.class);
        stop.setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(
            this, 7312, stop,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL)
            : new Notification.Builder(this);

        return builder
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("MOON Wake Word active")
            .setContentText("Hey MOON wake listening is on")
            .setOngoing(true)
            .addAction(android.R.drawable.ic_media_pause, "Stop", stopPending)
            .build();
    }

    private File copyAsset(String assetName, File folder) throws IOException {
        if (!folder.exists() && !folder.mkdirs()) {
            throw new IOException("Cannot create model folder");
        }

        File output = new File(folder, assetName);
        if (output.exists() && output.length() > 0) return output;

        try (InputStream input = getAssets().open("moon-kws/" + assetName);
             FileOutputStream out = new FileOutputStream(output)) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                out.write(buffer, 0, count);
            }
            out.getFD().sync();
        }
        return output;
    }

    private void listenLoop() {
        try {
            File folder = new File(getFilesDir(), "moon-kws");
            File encoder = copyAsset(
                "encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx", folder);
            File decoder = copyAsset(
                "decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx", folder);
            File joiner = copyAsset(
                "joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx", folder);
            File tokens = copyAsset("tokens.txt", folder);
            File keywords = copyAsset("keywords.txt", folder);

            FeatureConfig feature = new FeatureConfig();
            feature.setSampleRate(16000);
            feature.setFeatureDim(80);
            feature.setDither(0.0f);

            OnlineTransducerModelConfig transducer =
                new OnlineTransducerModelConfig();
            transducer.setEncoder(encoder.getAbsolutePath());
            transducer.setDecoder(decoder.getAbsolutePath());
            transducer.setJoiner(joiner.getAbsolutePath());

            OnlineModelConfig model = new OnlineModelConfig();
            model.setTransducer(transducer);
            model.setTokens(tokens.getAbsolutePath());
            model.setNumThreads(2);
            model.setDebug(false);
            model.setProvider("cpu");
            model.setModelType("zipformer2");

            KeywordSpotterConfig config = new KeywordSpotterConfig();
            config.setFeatConfig(feature);
            config.setModelConfig(model);
            config.setMaxActivePaths(4);
            config.setKeywordsFile(keywords.getAbsolutePath());
            config.setKeywordsScore(1.5f);
            config.setKeywordsThreshold(0.25f);
            config.setNumTrailingBlanks(2);

            spotter = new KeywordSpotter(getAssets(), config);
            stream = spotter.createStream("");

            int minBuffer = AudioRecord.getMinBufferSize(
                16000,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            );
            if (minBuffer <= 0) throw new IOException("Invalid microphone buffer");

            recorder = new AudioRecord(
                MediaRecorder.AudioSource.MIC,
                16000,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                Math.max(minBuffer * 2, 6400)
            );

            if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
                throw new IOException("Microphone initialization failed");
            }

            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            wakeLock = pm.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK, "MOON:WakeWord"
            );
            wakeLock.acquire();

            recorder.startRecording();
            short[] pcm = new short[1600];
            float[] samples = new float[1600];

            while (running && !Thread.currentThread().isInterrupted()) {
                int count = recorder.read(pcm, 0, pcm.length);
                if (count <= 0) continue;

                for (int i = 0; i < count; i++) {
                    samples[i] = pcm[i] / 32768.0f;
                }

                float[] chunk = new float[count];
                System.arraycopy(samples, 0, chunk, 0, count);
                stream.acceptWaveform(chunk, 16000);

                while (spotter.isReady(stream)) {
                    spotter.decode(stream);
                    String keyword = spotter.getResult(stream).getKeyword();

                    if (keyword != null && !keyword.trim().isEmpty()) {
                        detectedKeyword = keyword;
                        running = false;
                        break;
                    }
                }
            }
        } catch (Exception e) {
            android.util.Log.e("MoonWake", "Wake listener failed", e);
        } finally {
            running = false;
            releaseAudio();
            releaseModels();

            if (detectedKeyword != null && !detectedKeyword.trim().isEmpty()) {
                Intent detected = new Intent(ACTION_DETECTED);
                detected.setPackage(getPackageName());
                detected.putExtra("keyword", detectedKeyword);
                sendBroadcast(detected);
            }

            stopForeground(true);
            stopSelf();
        }
    }

    private void stopListening() {
        running = false;
        if (recorder != null) {
            try { recorder.stop(); } catch (Exception ignored) {}
        }
        if (worker != null) worker.interrupt();
    }

    private void releaseAudio() {
        if (recorder != null) {
            try { recorder.stop(); } catch (Exception ignored) {}
            try { recorder.release(); } catch (Exception ignored) {}
            recorder = null;
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
            wakeLock = null;
        }
    }

    private void releaseModels() {
        if (stream != null) {
            try { stream.release(); } catch (Exception ignored) {}
            stream = null;
        }
        if (spotter != null) {
            try { spotter.release(); } catch (Exception ignored) {}
            spotter = null;
        }
    }

    @Override
    public void onDestroy() {
        stopListening();
        releaseAudio();
        releaseModels();
        super.onDestroy();
    }

    @Override
    public android.os.IBinder onBind(Intent intent) {
        return null;
    }
}
