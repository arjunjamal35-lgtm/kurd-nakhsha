package com.barzan.kurdnakhsha;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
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
 * Routes that are decided at the moment of speaking:
 *   "auto"      -> Bluetooth connected: "call", otherwise "media"
 *   "smart"     -> v74: Bluetooth connected and music playing from the phone (the car is on Bluetooth):
 *                  "media"; Bluetooth connected and nothing playing (the car may be on the radio): "call";
 *                  no Bluetooth: "media"
 *   "phoneauto" -> v74: Bluetooth connected: "phone", otherwise "media"
 * v46: play() also takes "items": [{url}|{b64,ext}|{text}] so recordings made in the app and
 *      spoken text (Android's own voice) go through the same path, and it never takes over the
 *      audio while the phone is in a real call.
 * v78 (first written as v74): waits until the car has really opened the call audio (instead of a fixed 1.6 s), falls back to the
 *      phone's loudspeaker when the car does not take it, keeps the call audio open for 2.5 s so the next
 *      prompt is not cut, and starts Bluetooth navigation sound with a short silence so the car does not
 *      swallow the first word. play() answers { route } with the way the prompt really went.
 */
@CapacitorPlugin(name = "KnAudio")
public class KnAudio extends Plugin {
    private MediaPlayer player;
    private final Handler main = new Handler(Looper.getMainLooper());
    // v78: timers live on their own handler, so ending a prompt never throws away a prompt that is waiting to start
    // (that left KnNav waiting forever: the locked-screen voice went silent for the rest of the trip)
    private final Handler timers = new Handler(Looper.getMainLooper());
    private static final long LINGER_CALL = 2500;  // keep the car's call audio open this long after a prompt
    private static final long LINGER_PHONE = 400;
    private static final long SCO_MAX_WAIT = 4000;  // how long the car may take to open the call audio

    private AudioManager am() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        final AudioManager a = am();
        r.put("bluetooth", bluetoothConnected(a));
        r.put("items", true);
        // v78: understands the routes "smart" and "phoneauto" and answers { route, toCar }, but "smart" is not offered
        // yet (the page then keeps choosing: Bluetooth -> as a call), until it has been tried in a real car
        r.put("smart", false);
        r.put("inCall", realCall(a));
        r.put("sco", scoAvailable(a));
        r.put("music", otherMusic(a));
        String name = bluetoothName(a);
        if (name != null) r.put("btName", name);
        r.put("tts", ttsLang);
        call.resolve(r);
    }

    // one "session" at a time: the phone's original audio settings are saved once and always put back
    private boolean active = false;     // the phone's audio mode is ours ("call" or "phone")
    private String activeRoute = null;  // which of the two
    private boolean activeToCar = false;
    private boolean activeReady = false; // v79: the call audio is set up (car open, or loudspeaker); false while waiting
    private long activeSince = 0;
    private int baseMode = AudioManager.MODE_NORMAL;
    private boolean baseSpeaker = false;
    private long ownEndAt = 0;          // when our own last prompt ended (elapsed ms)
    private String lastSmart = null;    // the last "smart" choice, reused right after our own prompt
    private int seq = 0;                // bumps on every new prompt: old timers check it
    // what the prompt now playing belongs to: a PluginCall from the web page, or a NativeJob from KnNav (v54)
    private Object current;
    private String currentRoute = "media";
    /** v54: a prompt that KnNav plays while the app is in the background; done runs when it ends or is cut off. */
    static final class NativeJob { final Runnable done; NativeJob(Runnable done) { this.done = done; } }
    private AudioFocusRequest focus;
    private BroadcastReceiver scoReceiver;

    // ---- Android's own voice, used for text there is no recording for ----
    private TextToSpeech tts;
    private String ttsLang = "";
    @Override
    public void load() {
        try {
            tts = new TextToSpeech(getContext(), status -> {
                if (status != TextToSpeech.SUCCESS) return;
                // v90: Arabic before Persian (the user asked for it); the Kurdish letters are turned into Arabic ones for it (arText)
                for (String tag : new String[] { "ckb-IQ", "ckb", "ku", "ar-IQ", "ar-SA", "ar", "fa-IR" }) {
                    try {
                        int ok = tts.isLanguageAvailable(Locale.forLanguageTag(tag));
                        if (ok >= TextToSpeech.LANG_AVAILABLE) { tts.setLanguage(Locale.forLanguageTag(tag)); ttsLang = tag; return; }
                    } catch (Exception ignored) { }
                }
            });
        } catch (Exception ignored) { }
    }
    /** v90: Kurdish text for an Arabic voice: the Kurdish-only letters become the nearest Arabic ones, so they are read, not skipped. */
    static String arText(String t) {
        if (t == null) return "";
        StringBuilder b = new StringBuilder(t.length());
        for (int i = 0; i < t.length(); i++) {
            char c = t.charAt(i);
            switch (c) {
                case '\u06A9': b.append('\u0643'); break; // ک -> ك
                case '\u06CC': b.append('\u064A'); break; // ی -> ي
                case '\u06CE': b.append('\u064A'); break; // ێ -> ي
                case '\u06D5': b.append('\u0647'); break; // ە -> ه
                case '\u06C6': b.append('\u0648'); break; // ۆ -> و
                case '\u06B5': b.append('\u0644'); break; // ڵ -> ل
                case '\u0695': b.append('\u0631'); break; // ڕ -> ر
                case '\u06A4': b.append('\u0641'); break; // ڤ -> ف
                default: b.append(c);
            }
        }
        return b.toString();
    }
    @Override
    protected void handleOnDestroy() {
        try { stopPrompt(); restore(); } catch (Exception ignored) { }
        try { if (tts != null) tts.shutdown(); } catch (Exception ignored) { }
    }

    private static boolean isBt(int t) {
        return t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
                || (Build.VERSION.SDK_INT >= 31 && (t == AudioDeviceInfo.TYPE_BLE_HEADSET || t == AudioDeviceInfo.TYPE_BLE_SPEAKER));
    }

    private boolean bluetoothConnected(AudioManager a) {
        try {
            for (AudioDeviceInfo d : a.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) if (isBt(d.getType())) return true;
        } catch (Exception ignored) { }
        return false;
    }

    private String bluetoothName(AudioManager a) {
        try {
            for (AudioDeviceInfo d : a.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                if (isBt(d.getType()) && d.getProductName() != null) {
                    String n = d.getProductName().toString().trim();
                    if (!n.isEmpty()) return n.length() > 60 ? n.substring(0, 60) : n;
                }
            }
        } catch (Exception ignored) { }
        return null;
    }

    /** the car can take phone-call audio (Bluetooth hands-free) */
    private boolean scoAvailable(AudioManager a) {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                for (AudioDeviceInfo d : a.getAvailableCommunicationDevices()) if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) return true;
                return false;
            }
            for (AudioDeviceInfo d : a.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) return true;
            // older phones often list only A2DP while no call is open: assume hands-free is there
            return bluetoothConnected(a);
        } catch (Exception ignored) { }
        return false;
    }

    /** a real phone call (not our own call-style prompt) */
    private boolean realCall(AudioManager a) {
        int m = active ? baseMode : a.getMode();
        return m != AudioManager.MODE_NORMAL;
    }

    /** music or another sound is playing from the phone, not ours (our prompt has stopped before this is asked) */
    private boolean otherMusic(AudioManager a) {
        try { return a.isMusicActive(); } catch (Exception ignored) { }
        return false;
    }

    /** v74: turns "auto", "smart" and "phoneauto" into the way this prompt goes */
    private String resolve(String asked, AudioManager a) {
        if (asked == null) return "media";
        switch (asked) {
            case "auto": // v79: a car or adapter without hands-free keeps the voice as music (not on the phone's speaker)
                return bluetoothConnected(a) && scoAvailable(a) ? "call" : "media";
            case "phoneauto":
                return bluetoothConnected(a) ? "phone" : "media";
            case "smart": {
                if (!bluetoothConnected(a)) { lastSmart = null; return "media"; }
                // right after our own prompt, the phone may still count our sound as "music playing": keep the last choice
                if (lastSmart != null && (active || SystemClock.elapsedRealtime() - ownEndAt < 3000)) return lastSmart;
                String r = otherMusic(a) || !scoAvailable(a) ? "media" : "call";
                lastSmart = r;
                return r;
            }
            case "call": case "phone": case "media":
                return asked;
            default:
                return "phone"; // what older pages sent for "the phone itself"
        }
    }

    private void useSpeaker(AudioManager a) {
        if (Build.VERSION.SDK_INT >= 31) {
            for (AudioDeviceInfo d : a.getAvailableCommunicationDevices()) {
                if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { a.setCommunicationDevice(d); return; }
            }
        } else {
            try { a.setBluetoothScoOn(false); a.stopBluetoothSco(); } catch (Exception ignored) { }
            a.setSpeakerphoneOn(true);
        }
    }

    private boolean scoOpen(AudioManager a) {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                AudioDeviceInfo d = a.getCommunicationDevice();
                return d != null && d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO;
            }
            return scoConnected;
        } catch (Exception ignored) { }
        return false;
    }
    private volatile boolean scoConnected = false;

    private void listenSco() {
        if (Build.VERSION.SDK_INT >= 31 || scoReceiver != null) return;
        scoReceiver = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                int s = i.getIntExtra(AudioManager.EXTRA_SCO_AUDIO_STATE, AudioManager.SCO_AUDIO_STATE_ERROR);
                scoConnected = s == AudioManager.SCO_AUDIO_STATE_CONNECTED;
            }
        };
        try { getContext().registerReceiver(scoReceiver, new IntentFilter(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED)); } catch (Exception ignored) { scoReceiver = null; }
    }
    private void unlistenSco() {
        if (scoReceiver == null) return;
        try { getContext().unregisterReceiver(scoReceiver); } catch (Exception ignored) { }
        scoReceiver = null;
        scoConnected = false;
    }

    /** puts the phone's audio back as it was (call mode off, loudspeaker as before) */
    private void restore() {
        if (!active) return;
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
        unlistenSco();
        active = false;
        activeRoute = null;
        activeToCar = false;
        activeReady = false;
    }

    /** stops the prompt now playing and answers whoever was waiting for it; the audio mode stays as it is */
    private void stopPrompt() {
        timers.removeCallbacksAndMessages(null);
        if (player != null) { try { player.release(); } catch (Exception ignored) { } player = null; }
        try { if (tts != null) tts.stop(); } catch (Exception ignored) { }
        if (focus != null && Build.VERSION.SDK_INT >= 26) { try { am().abandonAudioFocusRequest(focus); } catch (Exception ignored) { } focus = null; }
        if (current != null) {
            ownEndAt = SystemClock.elapsedRealtime();
            Object c = current; current = null;
            if (c instanceof PluginCall) {
                JSObject r = new JSObject();
                r.put("route", currentRoute);
                if ("call".equals(currentRoute)) r.put("toCar", activeToCar);
                ((PluginCall) c).resolve(r);
            } else if (c instanceof NativeJob && ((NativeJob) c).done != null) { try { ((NativeJob) c).done.run(); } catch (Exception ignored) { } }
        }
    }

    // the prompt has ended: answer, and put the audio back a moment later (a following prompt can still use it)
    private void finish() {
        stopPrompt();
        if (active) {
            final int s = seq;
            timers.postDelayed(() -> { if (s == seq && current == null) restore(); }, "call".equals(activeRoute) ? LINGER_CALL : LINGER_PHONE);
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
        start(list, asked, new NativeJob(done));
    }

    // v74: about 0.7 s of silence, played first on Bluetooth navigation sound: many cars open their
    // Bluetooth audio only when sound arrives, and the first word would be lost
    private String silence() {
        File f = new File(getContext().getCacheDir(), "kn-silence-700.wav");
        if (f.exists() && f.length() > 44) return f.getAbsolutePath();
        int rate = 16000, n = rate * 7 / 10, data = n * 2;
        byte[] b = new byte[44 + data];
        java.nio.ByteBuffer h = java.nio.ByteBuffer.wrap(b).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        h.put("RIFF".getBytes()).putInt(36 + data).put("WAVE".getBytes()).put("fmt ".getBytes()).putInt(16)
                .putShort((short) 1).putShort((short) 1).putInt(rate).putInt(rate * 2).putShort((short) 2).putShort((short) 16)
                .put("data".getBytes()).putInt(data);
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(b); } catch (Exception e) { return null; }
        return f.getAbsolutePath();
    }

    private void start(final List<Object[]> list0, final String asked, final Object call) {
        main.post(() -> {
            stopPrompt(); // a previous prompt still going: end it cleanly first (the audio mode stays for now)
            final int s = ++seq;
            current = call;
            final AudioManager a = am();
            // a real phone call is going on: don't touch the call audio, just speak as navigation sound
            final String route = realCall(a) ? "media" : resolve(asked, a);
            currentRoute = route;
            final List<Object[]> list = new ArrayList<>(list0);
            try {
                // the mode we hold from a moment ago is not the one this prompt needs: put it back first
                if (active && !route.equals(activeRoute)) restore();
                if ("media".equals(route)) {
                    if (Build.VERSION.SDK_INT >= 26) { // lower the music while speaking
                        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                                .build();
                        try { a.requestAudioFocus(focus); } catch (Exception ignored) { }
                    }
                    if (bluetoothConnected(a)) { String sil = silence(); if (sil != null) list.add(0, new Object[] { "url", sil }); }
                    go(list, route, call, s, 0);
                    return;
                }
                if (active) { // still open from the prompt before: no need to wait for the car again
                    // v79: unless the prompt before was still waiting for the car: go on waiting for it
                    if ("call".equals(route) && !activeReady) { waitForCar(list, route, call, s, activeSince); return; }
                    go(list, route, call, s, 150);
                    return;
                }
                baseMode = a.getMode();
                baseSpeaker = a.isSpeakerphoneOn();
                active = true;
                activeRoute = route;
                activeToCar = false;
                activeReady = false;
                activeSince = SystemClock.elapsedRealtime();
                a.setMode(AudioManager.MODE_IN_COMMUNICATION);
                if ("call".equals(route) && bluetoothConnected(a)) {
                    boolean asked2 = false;
                    if (Build.VERSION.SDK_INT >= 31) {
                        for (AudioDeviceInfo d : a.getAvailableCommunicationDevices()) {
                            if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) { asked2 = a.setCommunicationDevice(d); break; }
                        }
                    } else {
                        listenSco();
                        scoConnected = false;
                        a.startBluetoothSco();
                        a.setBluetoothScoOn(true);
                        asked2 = true;
                    }
                    if (asked2) { waitForCar(list, route, call, s, SystemClock.elapsedRealtime()); return; }
                }
                useSpeaker(a); // no car (or it refused): loudspeaker, never the quiet earpiece
                activeReady = true;
                go(list, route, call, s, 200);
            } catch (Exception e) {
                finish();
            }
        });
    }

    // v74: wait until the car has really opened the call audio (it then cuts the radio), then speak.
    // If it never does, speak on the phone's loudspeaker instead of into nothing.
    private void waitForCar(final List<Object[]> list, final String route, final Object call, final int s, final long since) {
        if (s != seq || call != current) return;
        final AudioManager a = am();
        long waited = SystemClock.elapsedRealtime() - since;
        if (scoOpen(a) && waited >= 900) { activeToCar = true; activeReady = true; go(list, route, call, s, 700); return; } // the car switches from the radio
        if (waited >= SCO_MAX_WAIT) {
            try {
                if (Build.VERSION.SDK_INT >= 31) a.clearCommunicationDevice();
                useSpeaker(a);
            } catch (Exception ignored) { }
            activeReady = true;
            go(list, route, call, s, 200);
            return;
        }
        timers.postDelayed(() -> waitForCar(list, route, call, s, since), 100);
    }

    private void go(final List<Object[]> list, final String route, final Object call, final int s, long wait) {
        // never leave the phone stuck in "call" mode, whatever happens
        long total = wait + 15000L * list.size();
        timers.postDelayed(() -> { if (s == seq && current == call) finish(); }, total);
        timers.postDelayed(() -> playNext(list, 0, route, call), wait);
    }

    private void playNext(final List<Object[]> list, final int i, final String route, final Object call) {
        if (call != current) return; // replaced by a newer prompt
        if (i >= list.size()) { timers.postDelayed(() -> { if (current == call) finish(); }, 300); return; }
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
                String said = (String) list.get(i)[1];
                if (ttsLang.startsWith("ar")) said = arText(said);
                tts.speak(said, TextToSpeech.QUEUE_FLUSH, null, id);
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
