package com.barzan.kurdnakhsha;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.List;

/**
 * Plays the voice prompts outside the normal "media" channel, so they are heard even when a car is
 * connected by Bluetooth but its stereo is on the radio:
 *   route "call"  -> sent to the car as a phone call (Bluetooth hands-free); the car cuts the radio
 *   route "phone" -> the phone's own loudspeaker, even while Bluetooth is connected
 *   route "media" -> normal media audio (same as the web player)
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
        call.resolve(r);
    }

    // one "session" at a time: the phone's original audio settings are saved once and always put back
    private boolean active = false;
    private int baseMode = AudioManager.MODE_NORMAL;
    private boolean baseSpeaker = false;
    private PluginCall current;
    private Runnable safety;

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
        if (current != null) { PluginCall c = current; current = null; c.resolve(); }
    }

    @PluginMethod
    public void play(PluginCall call) {
        final JSArray urls = call.getArray("urls");
        final String route = call.getString("route", "phone");
        final List<String> list = new ArrayList<>();
        try {
            for (int i = 0; i < urls.length(); i++) list.add(urls.getString(i));
        } catch (Exception e) {
            call.reject("bad urls");
            return;
        }
        if (list.isEmpty()) { call.resolve(); return; }

        main.post(() -> {
            finish(); // a previous prompt still going: end it cleanly first
            current = call;
            final AudioManager a = am();
            try {
                long wait = 0;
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
                main.postDelayed(this::finish, total);
                main.postDelayed(() -> playNext(list, 0, route, call), wait);
            } catch (Exception e) {
                finish();
            }
        });
    }

    private void playNext(final List<String> list, final int i, final String route, final PluginCall call) {
        if (call != current) return; // replaced by a newer prompt
        if (i >= list.size()) { main.postDelayed(this::finish, 300); return; }
        try {
            if (player != null) { try { player.release(); } catch (Exception ignored) { } }
            player = new MediaPlayer();
            int usage = "media".equals(route) ? AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE : AudioAttributes.USAGE_VOICE_COMMUNICATION;
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(usage)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build());
            player.setDataSource(list.get(i));
            player.setOnPreparedListener(MediaPlayer::start);
            player.setOnCompletionListener(mp -> playNext(list, i + 1, route, call));
            player.setOnErrorListener((mp, what, extra) -> { playNext(list, i + 1, route, call); return true; });
            player.prepareAsync();
        } catch (Exception e) {
            playNext(list, i + 1, route, call);
        }
    }
}
