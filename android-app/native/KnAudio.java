package com.barzan.kurdnakhsha;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Plays the voice prompts outside the normal "media" channel, so they are heard even when a car is
 * connected by Bluetooth but its stereo is on the radio:
 *   route "call"  -> sent to the car as a phone call (Bluetooth hands-free); the car cuts the radio
 *   route "phone" -> the phone's own loudspeaker, even while Bluetooth is connected
 *   route "media" -> navigation-guidance audio (music is lowered while it speaks, works with the screen off)
 * v46: play() also takes "items": [{url}|{b64,ext}|{text}] so recordings made in the app and
 *      spoken text (Android's own voice) go through the same path, and it never takes over the
 *      audio while the phone is in a real call.
 */
@CapacitorPlugin(name = "KnAudio")
public class KnAudio extends Plugin {
    private MediaPlayer player;
    private final Handler main = new Handler(Looper.getMainLooper());

    private AudioManager am() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        boolean bt = false;
        try {
            for (AudioDeviceInfo d : am().getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                int t = d.getType();
                if (t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) bt = true;
            }
        } catch (Exception ignored) { }
        r.put("bluetooth", bt);
        r.put("items", true);
        r.put("inCall", am().getMode() != AudioManager.MODE_NORMAL);
        r.put("tts", ttsLang);
        call.resolve(r);
    }

    // one "session" at a time: the phone's original audio settings are saved once and always put back
    private boolean active = false;
    private int baseMode = AudioManager.MODE_NORMAL;
    private boolean baseSpeaker = false;
    // what the prompt now playing belongs to: a PluginCall from the web page, or a NativeJob from KnNav (v54)
    private Object current;
    /** v54: a prompt that KnNav plays while the app is in the background; done runs when it ends or is cut off. */
    static final class NativeJob { final Runnable done; NativeJob(Runnable done) { this.done = done; } }
    private AudioFocusRequest focus;

    // ---- Android's own voice, used for text there is no recording for ----
    private TextToSpeech tts;
    private String ttsLang = "";
    @Override
    public void load() {
        try {
            tts = new TextToSpeech(getContext(), status -> {
                if (status != TextToSpeech.SUCCESS) return;
                for (String tag : new String[] { "ckb-IQ", "ckb", "ku", "fa-IR", "ar-IQ", "ar" }) {
                    try {
                        int ok = tts.isLanguageAvailable(Locale.forLanguageTag(tag));
                        if (ok >= TextToSpeech.LANG_AVAILABLE) { tts.setLanguage(Locale.forLanguageTag(tag)); ttsLang = tag; return; }
                    } catch (Exception ignored) { }
                }
            });
        } catch (Exception ignored) { }
    }
    @Override
    protected void handleOnDestroy() {
        try { if (tts != null) tts.shutdown(); } catch (Exception ignored) { }
    }

    private boolean bluetoothConnected(AudioManager a) {
        try {
            for (AudioDeviceInfo d : a.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                int t = d.getType();
                if (t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) return true;
            }
        } catch (Exception ignored) { }
        return false;
    }

    private void useSpeaker(AudioManager a) {
        if (Build.VERSION.SDK_INT >= 31) {
            for (AudioDeviceInfo d : a.getAvailableCommunicationDevices()) {
                if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { a.setCommunicationDevice(d); return; }
            }
        } else {
            a.setSpeakerphoneOn(true);
        }
    }

    // stop playing, put the phone's audio back as it was, and answer the waiting call
    private void finish() {
        main.removeCallbacksAndMessages(null);
        if (player != null) { try { player.release(); } catch (Exception ignored) { } player = null; }
        try { if (tts != null) tts.stop(); } catch (Exception ignored) { }
        if (focus != null && Build.VERSION.SDK_INT >= 26) { try { am().abandonAudioFocusRequest(focus); } catch (Exception ignored) { } focus = null; }
        if (active) {
            final AudioManager a = am();
            try {
                if (Build.VERSION.SDK_INT >= 31) {
                    a.clearCommunicationDevice();
                } else {
                    a.setBluetoothScoOn(false);
                    a.stopBluetoothSco();
                    a.setSpeakerphoneOn(baseSpeaker);
                }
                a.setMode(baseMode);
            } catch (Exception ignored) { }
            active = false;
        }
        if (current != null) {
            Object c = current; current = null;
            if (c instanceof PluginCall) ((PluginCall) c).resolve();
            else if (c instanceof NativeJob && ((NativeJob) c).done != null) { try { ((NativeJob) c).done.run(); } catch (Exception ignored) { } }
        }
    }

    @PluginMethod
    public void play(PluginCall call) {
        final JSArray urls = call.getArray("urls");
        final JSArray items = call.getArray("items");
        final String asked = call.getString("route", "phone");
        final List<Object[]> list = new ArrayList<>(); // {kind, value}: "url" / "text"
        try {
            if (items != null) {
                for (int i = 0; i < items.length(); i++) {
                    JSONObject o = items.getJSONObject(i);
                    if (o.has("url")) list.add(new Object[] { "url", o.getString("url") });
                    else if (o.has("text")) list.add(new Object[] { "text", o.getString("text") });
                    else if (o.has("b64")) { // a recording made inside the app: write it to a temporary file
                        String ext = o.optString("ext", "webm").replaceAll("[^a-z0-9]", "");
                        File f = new File(getContext().getCacheDir(), "kn-voice-" + i + "." + (ext.isEmpty() ? "webm" : ext));
                        try (FileOutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(o.getString("b64"), Base64.DEFAULT)); }
                        list.add(new Object[] { "url", f.getAbsolutePath() });
                    }
                }
            } else if (urls != null) {
                for (int i = 0; i < urls.length(); i++) list.add(new Object[] { "url", urls.getString(i) });
            }
        } catch (Exception e) {
            call.reject("bad items");
            return;
        }
        if (list.isEmpty()) { call.resolve(); return; }
        start(list, asked, call);
    }

    /** v54: true while a prompt is playing (KnNav waits for it before the next one). */
    boolean busy() { return current != null; }

    /**
     * v54: play a prompt from the Android side (KnNav), without the web page. Each item is
     * {"url", file path or address} or {"text", words for Android's own voice}. done runs once at the end.
     */
    void playNative(final List<Object[]> list, final String asked, final Runnable done) {
        if (list == null || list.isEmpty()) { if (done != null) main.post(done); return; }
        String r = asked;
        if ("auto".equals(r)) r = bluetoothConnected(am()) ? "call" : "media";
        start(list, r, new NativeJob(done));
    }

    private void start(final List<Object[]> list, final String asked, final Object call) {
        main.post(() -> {
            finish(); // a previous prompt still going: end it cleanly first
            current = call;
            final AudioManager a = am();
            // a real phone call is going on: don't touch the call audio, just speak as navigation sound
            final String route = a.getMode() != AudioManager.MODE_NORMAL ? "media" : asked;
            try {
                long wait = 0;
                if ("media".equals(route) && Build.VERSION.SDK_INT >= 26) { // lower the music while speaking
                    focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                            .build();
                    try { a.requestAudioFocus(focus); } catch (Exception ignored) { }
                }
                if (!"media".equals(route)) {
                    baseMode = a.getMode();
                    baseSpeaker = a.isSpeakerphoneOn();
                    active = true;
                    a.setMode(AudioManager.MODE_IN_COMMUNICATION);
                    boolean toCar = false;
                    if ("call".equals(route) && bluetoothConnected(a)) {
                        if (Build.VERSION.SDK_INT >= 31) {
                            for (AudioDeviceInfo d : a.getAvailableCommunicationDevices()) {
                                if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) { toCar = a.setCommunicationDevice(d); break; }
                            }
                        } else {
                            a.startBluetoothSco();
                            a.setBluetoothScoOn(true);
                            toCar = true;
                        }
                    }
                    if (!toCar) useSpeaker(a); // no car (or it refused): loudspeaker, never the quiet earpiece
                    wait = toCar ? 1600 : 200;  // the car needs a moment to switch from the radio to phone audio
                }
                // never leave the phone stuck in "call" mode, whatever happens
                long total = wait + 15000L * list.size();
                main.postDelayed(() -> { if (current == call) finish(); }, total);
                main.postDelayed(() -> playNext(list, 0, route, call), wait);
            } catch (Exception e) {
                finish();
            }
        });
    }

    private void playNext(final List<Object[]> list, final int i, final String route, final Object call) {
        if (call != current) return; // replaced by a newer prompt
        if (i >= list.size()) { main.postDelayed(() -> { if (current == call) finish(); }, 300); return; }
        final int usage = "media".equals(route) ? AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE : AudioAttributes.USAGE_VOICE_COMMUNICATION;
        if ("text".equals(list.get(i)[0])) {
            if (tts == null || ttsLang.isEmpty()) { playNext(list, i + 1, route, call); return; }
            try {
                tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                final String id = "kn" + System.nanoTime();
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String u) { }
                    @Override public void onDone(String u) { if (id.equals(u)) main.post(() -> playNext(list, i + 1, route, call)); }
                    @Override public void onError(String u) { if (id.equals(u)) main.post(() -> playNext(list, i + 1, route, call)); }
                });
                tts.speak((String) list.get(i)[1], TextToSpeech.QUEUE_FLUSH, null, id);
            } catch (Exception e) {
                playNext(list, i + 1, route, call);
            }
            return;
        }
        try {
            if (player != null) { try { player.release(); } catch (Exception ignored) { } }
            player = new MediaPlayer();
            // v66: keep the phone's processor awake until the clip has finished (screen off, phone locked)
            try { player.setWakeMode(getContext(), android.os.PowerManager.PARTIAL_WAKE_LOCK); } catch (Exception ignored) { }
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(usage)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build());
            player.setDataSource((String) list.get(i)[1]);
            player.setOnPreparedListener(MediaPlayer::start);
            player.setOnCompletionListener(mp -> playNext(list, i + 1, route, call));
            player.setOnErrorListener((mp, what, extra) -> { playNext(list, i + 1, route, call); return true; });
            player.prepareAsync();
        } catch (Exception e) {
            playNext(list, i + 1, route, call);
        }
    }
}
