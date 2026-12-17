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

        final AudioManager a = am();
        final int oldMode = a.getMode();
        final boolean oldSpeaker = a.isSpeakerphoneOn();
        final Runnable restore = () -> main.postDelayed(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 31) {
                    a.clearCommunicationDevice();
                } else {
                    if ("call".equals(route)) { a.setBluetoothScoOn(false); a.stopBluetoothSco(); }
                    a.setSpeakerphoneOn(oldSpeaker);
                }
                a.setMode(oldMode);
            } catch (Exception ignored) { }
        }, 400);
        final Runnable start = () -> playNext(list, 0, route, call, restore);

        try {
            if ("call".equals(route)) {
                a.setMode(AudioManager.MODE_IN_COMMUNICATION);
                boolean ok = false;
                if (Build.VERSION.SDK_INT >= 31) {
                    for (AudioDeviceInfo d : a.getAvailableCommunicationDevices()) {
                        if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) { ok = a.setCommunicationDevice(d); break; }
                    }
                } else {
                    a.startBluetoothSco();
                    a.setBluetoothScoOn(true);
                    ok = true;
                }
                // the car needs a moment to switch from the radio to phone audio
                main.postDelayed(start, ok ? 1600 : 100);
            } else if ("phone".equals(route)) {
                a.setMode(AudioManager.MODE_IN_COMMUNICATION);
                if (Build.VERSION.SDK_INT >= 31) {
                    for (AudioDeviceInfo d : a.getAvailableCommunicationDevices()) {
                        if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { a.setCommunicationDevice(d); break; }
                    }
                } else {
                    a.setSpeakerphoneOn(true);
                }
                main.postDelayed(start, 200);
            } else {
                start.run();
            }
        } catch (Exception e) {
            restore.run();
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    private void playNext(final List<String> list, final int i, final String route, final PluginCall call, final Runnable done) {
        if (i >= list.size()) {
            done.run();
            call.resolve();
            return;
        }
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
            player.setOnCompletionListener(mp -> playNext(list, i + 1, route, call, done));
            player.setOnErrorListener((mp, what, extra) -> { playNext(list, i + 1, route, call, done); return true; });
            player.prepareAsync();
        } catch (Exception e) {
            playNext(list, i + 1, route, call, done);
        }
    }
}
