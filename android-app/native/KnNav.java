package com.barzan.kurdnakhsha;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.media.AudioManager;
import android.view.KeyEvent;
import android.util.Base64;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginHandle;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * v73: free driving (no route) is spoken here too while the screen is locked: the page hands over the
 *      reports around the car (cameras, bumps, checkpoints, police, the user's own ones…) with watch(), and
 *      this plugin warns for what is ahead from the phone's own GPS, with the same rules as the page.
 *      Before, without a route only the page spoke, and Android stops the page soon after locking: one
 *      alert, then silence. A wake lock keeps the phone awake between fixes while the car moves.
 * v67: the waiting prompts (queue) are only changed on the main thread (a rare crash with the screen locked).
 * v54: spoken directions with the phone locked or the app in the background.
 *
 * While the app is on screen the web page speaks, as before. When a trip starts, the page hands
 * this plugin the route and every prompt it would say (where on the route, which clips). When the
 * app leaves the screen (screen off, another app), this plugin takes the phone's own GPS and speaks
 * the turns, the arrival and the cameras/bumps on the route itself, through KnAudio, even if Android
 * has paused the web page. Back on screen it stops, and the page asks which prompts were said.
 */
@CapacitorPlugin(name = "KnNav")
public class KnNav extends Plugin {
    static final class Prompt {
        String id; double at; String[] keys; String text; String chime;
        boolean hazard; double until; // hazard: spoken when it is between 0 and the lead distance ahead
        String[] covers = new String[0]; // prompts this one already says ("…then turn left"): dropped when it is said
        double lead; // v100: a hazard's own distance (a camera's second warning: 200 m); 0 = by speed
        int limit; // v66: a camera's speed limit (0 = none): "you are too fast" is added when the car is over it
        boolean speed; // v66: a speed-limit prompt (not one of the page's own ids)
        boolean free;  // v73: from free driving (watch), uses its own clips and voice route
        String spot;   // v73: the report it is about (dropped if the car passed it while waiting)
        long[] vib = new long[0]; // v82: the «نابینا» mode: vibration pattern (vibrate, pause, vibrate … in ms)
    }

    // v73: free driving: the reports around the car, how close each one is, and the roads with a speed limit
    static final class Spot { String id; double lat, lon; String[] keys; String text, chime; int limit; boolean bump; }
    static final class Track { double last = Double.NaN, min = Double.MAX_VALUE, away; boolean passed, alerted, alertedNear, alertedSpeed; double[] offs = new double[4]; int nOffs; }
    static final class Way { double[] la, lo; int fwd, bwd, lim; double s, n, w, e; }
    private boolean watchOn;
    private String watchVoice = "auto";
    private final List<Spot> spots = new ArrayList<>();
    private final Map<String, Track> tracks = new HashMap<>();
    private final Map<String, String> wclips = new HashMap<>();
    private List<Way> ways = new ArrayList<>();
    private double prevLat = Double.NaN, prevLon = Double.NaN, heading = Double.NaN, freeSpeed;
    private double spLat = Double.NaN, spLon = Double.NaN; private long spAt;
    private double tsLat = Double.NaN, tsLon = Double.NaN; private long tsAt; // v78: the trip's own speed from positions
    private int fLimSeen, fLimN, fLimSaid, fOver;
    private long fLimAt = Long.MIN_VALUE / 4, lastBumpAt = Long.MIN_VALUE / 4;
    private android.os.PowerManager.WakeLock wake;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Object lock = new Object();

    // the route, as the page gave it
    private double[] lat = new double[0], lon = new double[0], cum = new double[0];
    private double total, offRoute = 50, arriveDist = 35, along, speedMps;
    private int hint;
    private boolean armed, foot;
    private String voiceRoute = "auto";
    private String routeId = "";
    private final List<Prompt> prompts = new ArrayList<>();
    private final Map<String, String> clips = new HashMap<>(); // clip key -> file path or address
    private final Set<String> said = new HashSet<>();           // prompt ids said here since the page last asked
    private int offCount;
    private boolean offSaid, arrived;
    private long[] vibOff = new long[0], vibArrive = new long[0]; // v82: the «نابینا» mode's vibrations for these two
    // v89: the «نابینا» mode: a fix less exact than maxAcc metres (between tall buildings) neither counts as off the
    // route nor moves along it; weakText is said once ("the GPS is weak") until an exact fix comes again
    private double maxAcc = 0;
    private String weakText = "";
    private String[] weakKeys = new String[0];
    private boolean weakSaid;
    // v89: the volume buttons (see MainActivity), handed to the page
    private static KnNav self;
    private static boolean volOn;        // the page asked for the buttons (the «نابینا» mode is on)
    private static int volPending;        // a first press waiting to see if a second one follows (key code, 0 = none)
    private static long volAt;
    private static Runnable volRun;

    // v66: speed limits of the roads ahead on the route (from the page), so the speed warnings also work locked
    private double[] limFrom = new double[0], limTo = new double[0];
    private int[] limVal = new int[0];
    private double tol = 5;
    private String speedingText = "";
    private boolean warnOn = true, announceOn = true;
    private int limNow, limSeen, limSeenN, limSaid, overCount;
    private long lastWarnAt = Long.MIN_VALUE / 4, lastAnnounceAt = Long.MIN_VALUE / 4;

    // the phone's own GPS, only while the app is off screen and a trip is running
    private boolean visible = true;
    private LocationManager lm;
    private boolean listening;
    private long lastFixAt;

    // prompts wait here while another one is playing
    private final List<Prompt> queue = new ArrayList<>();
    private boolean playing;
    private long playTok; // v79: only the prompt now playing may end "playing"
    private long playingSince; // v78: a prompt that never reports its end can't silence the rest of the trip

    private final LocationListener listener = new LocationListener() {
        @Override public void onLocationChanged(Location l) { onFix(l); }
        @Override public void onStatusChanged(String p, int s, Bundle b) { }
        @Override public void onProviderEnabled(String p) { }
        @Override public void onProviderDisabled(String p) { }
    };

    @Override
    public void load() { self = this; }

    /** v89: volumeKeys({ on }) : while on, two quick presses of a volume button go to the page ("volumekey"),
     *  and one press still changes the volume (a moment later, once it is clear that no second press follows). */
    @PluginMethod
    public void volumeKeys(PluginCall call) {
        volOn = Boolean.TRUE.equals(call.getBoolean("on", false));
        JSObject r = new JSObject(); r.put("on", volOn); call.resolve(r);
    }

    /** v89: called by MainActivity for every key; true = handled here. Only while the app is on screen. */
    static boolean handleKey(android.app.Activity act, KeyEvent e) {
        int code = e.getKeyCode();
        if (!volOn || self == null || (code != KeyEvent.KEYCODE_VOLUME_UP && code != KeyEvent.KEYCODE_VOLUME_DOWN)) return false;
        if (e.getAction() != KeyEvent.ACTION_DOWN) return true;
        if (e.getRepeatCount() > 0) return true; // a button held down: nothing more
        final KnNav k = self;
        long t = System.currentTimeMillis();
        if (volPending == code && t - volAt < 500) {
            k.main.removeCallbacks(volRun);
            volPending = 0;
            JSObject d = new JSObject(); d.put("key", code == KeyEvent.KEYCODE_VOLUME_UP ? "up" : "down");
            k.notifyListeners("volumekey", d);
            return true;
        }
        if (volPending != 0) { k.main.removeCallbacks(volRun); volRun.run(); } // the other button: the first press was a single one
        volPending = code; volAt = t;
        final android.app.Activity a = act;
        volRun = () -> {
            int c = volPending; volPending = 0;
            if (c == 0) return;
            try {
                AudioManager am = (AudioManager) a.getSystemService(Context.AUDIO_SERVICE);
                am.adjustSuggestedStreamVolume(c == KeyEvent.KEYCODE_VOLUME_UP ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER,
                    AudioManager.USE_DEFAULT_STREAM_TYPE, AudioManager.FLAG_SHOW_UI);
            } catch (Throwable ignored) { }
        };
        k.main.postDelayed(volRun, 500);
        return true;
    }

    /* ---------------- from the page ---------------- */

    /** plan({ plan: JSON text }) : the route and its prompts. Clips come once per route ("clips"). */
    @PluginMethod
    public void plan(PluginCall call) {
        String text = call.getString("plan", "");
        try {
            JSONObject p = new JSONObject(text);
            synchronized (lock) { load(p, getContext().getFilesDir()); }
            main.post(this::updateListening);
            JSObject r = new JSObject();
            r.put("armed", armed);
            r.put("prompts", prompts.size());
            r.put("limits", true); // v66: this app also says the speed limits itself while locked
            call.resolve(r);
        } catch (Exception e) {
            call.reject("bad plan");
        }
    }

    /** stop() : the trip ended. */
    /** v84: the page's vibrations in the «نابینا» mode go through Android itself (the app's web view may ignore them). */
    @PluginMethod
    public void vibrate(PluginCall call) {
        final long[] p = longs(call.getArray("pattern"));
        boolean ok = false;
        try {
            android.os.Vibrator v = (android.os.Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
            ok = v != null && v.hasVibrator();
        } catch (Exception ignored) { }
        if (ok && p.length > 0) main.post(() -> buzz(p));
        JSObject r = new JSObject();
        r.put("ok", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        synchronized (lock) { disarm(); }
        main.post(this::updateListening);
        call.resolve();
    }

    /**
     * v73: watch({ plan: JSON text }) : free driving. { on, voice, points: [{id, lat, lng, keys, text, chime, limit, bump}],
     * said: [ids already warned about], clips: {…} (only when they change), ways: [[[lat, lng, lat, lng…], fwd, bwd, limit]],
     * tol, warn, announce, speedingText, limitSaid }. Parts left out stay as they were.
     */
    @PluginMethod
    public void watch(PluginCall call) {
        String text = call.getString("plan", "");
        try {
            JSONObject p = new JSONObject(text);
            synchronized (lock) { loadWatch(p, getContext().getFilesDir()); }
            main.post(this::updateListening);
            JSObject r = new JSObject();
            r.put("armed", watchOn);
            r.put("points", spots.size());
            r.put("limits", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("bad watch");
        }
    }

    /** spoken() : { ids: [...], along } — what was said here since the last ask (the page marks them as said). */
    @PluginMethod
    public void spoken(PluginCall call) {
        JSObject r = new JSObject();
        JSArray a = new JSArray();
        synchronized (lock) {
            for (String id : said) a.put(id);
            said.clear();
            r.put("along", along);
            r.put("limitSaid", limSaid);
            r.put("armed", armed);
            r.put("route", routeId);
            r.put("freeLimitSaid", fLimSaid);
            r.put("watching", watchOn);
        }
        r.put("ids", a);
        call.resolve(r);
    }

    @Override
    protected void handleOnStop() { visible = false; updateListening(); super.handleOnStop(); }

    @Override
    protected void handleOnStart() { visible = true; updateListening(); super.handleOnStart(); }

    @Override
    protected void handleOnDestroy() { visible = true; armed = false; watchOn = false; updateListening(); super.handleOnDestroy(); }

    /* ---------------- the plan ---------------- */

    void load(JSONObject p, File filesDir) throws Exception {
        String rid = p.optString("route", "");
        boolean newRoute = !rid.equals(routeId);
        if (p.has("coords")) {
            JSONArray c = p.getJSONArray("coords");
            int n = c.length();
            if (n < 2) throw new IllegalArgumentException("coords");
            double[] la = new double[n], lo = new double[n], cu = new double[n];
            for (int i = 0; i < n; i++) {
                JSONArray q = c.getJSONArray(i);
                la[i] = q.getDouble(0); lo[i] = q.getDouble(1);
                if (Double.isNaN(la[i]) || Double.isNaN(lo[i])) throw new IllegalArgumentException("coords");
                cu[i] = i == 0 ? 0 : cu[i - 1] + dist(la[i - 1], lo[i - 1], la[i], lo[i]);
            }
            lat = la; lon = lo; cum = cu; total = cu[n - 1];
            hint = 0; along = 0; offCount = 0; offSaid = false; arrived = false;
            limFrom = new double[0]; limTo = new double[0]; limVal = new int[0];
            limNow = 0; limSeen = 0; limSeenN = 0; limSaid = 0; overCount = 0; tsLat = Double.NaN;
        } else if (newRoute || lat.length < 2) {
            throw new IllegalArgumentException("no route");
        }
        routeId = rid;
        foot = "foot".equals(p.optString("mode", "car"));
        offRoute = p.optDouble("offRoute", foot ? 30 : 50);
        arriveDist = p.optDouble("arrive", foot ? 15 : 35);
        voiceRoute = p.optString("voice", "auto").replaceAll("[^a-z]", "");
        if (voiceRoute.isEmpty()) voiceRoute = "auto";
        maxAcc = Math.max(0, p.optDouble("maxAcc", 0));
        weakText = p.optString("weakText", "");
        JSONArray wk = p.optJSONArray("weakKeys");
        weakKeys = new String[wk == null ? 0 : Math.min(4, wk.length())];
        for (int i = 0; i < weakKeys.length; i++) weakKeys[i] = wk.optString(i, "");
        if (newRoute) weakSaid = false;
        if (p.has("along")) {
            double a = p.getDouble("along");
            // v74: a plan for the same route never moves the car back (the page can be behind while the screen is locked)
            if (a >= 0 && a <= total && (p.has("coords") || a >= along)) { along = a; hint = indexAt(a); }
        }
        if (p.has("clips")) {
            File dir = new File(filesDir, "kn-nav");
            if (newRoute || !dir.exists()) {
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) f.delete();
                clips.clear();
            }
            dir.mkdirs();
            JSONObject cl = p.getJSONObject("clips");
            JSONArray names = cl.names();
            for (int i = 0; names != null && i < names.length(); i++) {
                String k = names.getString(i);
                JSONObject o = cl.getJSONObject(k);
                if (o.has("b64")) {
                    String ext = o.optString("ext", "mp3").replaceAll("[^a-z0-9]", "");
                    if (ext.isEmpty() || ext.length() > 5) ext = "mp3";
                    File f = new File(dir, "c" + Integer.toHexString(k.hashCode()) + "_" + i + "." + ext);
                    try (FileOutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(o.getString("b64"), Base64.DEFAULT)); }
                    clips.put(k, f.getAbsolutePath());
                } else if (o.has("url")) {
                    String u = o.getString("url");
                    if (u.startsWith("https://")) clips.put(k, u);
                }
            }
        }
        prompts.clear();
        // v74: on the same route, what was already said here (and the page does not know yet) is not loaded again
        boolean keepSaid = !newRoute && !p.has("coords");
        JSONArray ps = p.optJSONArray("prompts");
        for (int i = 0; ps != null && i < ps.length(); i++) { Prompt x = prompt(ps.getJSONObject(i), false); if (!(keepSaid && said.contains(x.id))) prompts.add(x); }
        JSONArray hs = p.optJSONArray("hazards");
        for (int i = 0; hs != null && i < hs.length(); i++) { Prompt x = prompt(hs.getJSONObject(i), true); if (!(keepSaid && said.contains(x.id))) prompts.add(x); }
        // v66: [[from, to, km/h], …] along the route, and the same settings as the page
        JSONArray lm = p.optJSONArray("limits");
        if (lm != null) {
            int n = lm.length();
            double[] f = new double[n], t = new double[n]; int[] v = new int[n];
            for (int i = 0; i < n; i++) { JSONArray q = lm.getJSONArray(i); f[i] = q.getDouble(0); t[i] = q.getDouble(1); v[i] = q.getInt(2); }
            limFrom = f; limTo = t; limVal = v;
        }
        tol = p.optDouble("tol", 5);
        warnOn = p.optBoolean("warn", true);
        announceOn = p.optBoolean("announce", true);
        if (p.has("limitSaid")) limSaid = p.optInt("limitSaid", limSaid);
        speedingText = p.optString("speedingText", "");
        vibOff = longs(p.optJSONArray("vibOff"));
        vibArrive = longs(p.optJSONArray("vibArrive"));
        if (newRoute) { said.clear(); main.post(queue::clear); } // v67: the queue is only touched on the main thread
        armed = p.optBoolean("on", true) && lat.length >= 2;
    }

    /** v73: the free-driving list from the page (see watch()). */
    void loadWatch(JSONObject p, File filesDir) throws Exception {
        watchVoice = p.optString("voice", watchVoice).replaceAll("[^a-z]", "");
        if (watchVoice.isEmpty()) watchVoice = "auto";
        if (p.has("clips")) readClips(p.getJSONObject("clips"), new File(filesDir, "kn-watch"), wclips, true);
        if (p.has("points")) {
            JSONArray a = p.getJSONArray("points");
            List<Spot> list = new ArrayList<>();
            Set<String> ids = new HashSet<>();
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                Spot x = new Spot();
                x.id = o.getString("id");
                x.lat = o.getDouble("lat"); x.lon = o.getDouble("lng");
                if (Double.isNaN(x.lat) || Double.isNaN(x.lon) || !ids.add(x.id)) continue;
                JSONArray k = o.optJSONArray("keys");
                x.keys = new String[k == null ? 0 : k.length()];
                for (int j = 0; j < x.keys.length; j++) x.keys[j] = k.getString(j);
                x.text = o.optString("text", "");
                x.chime = o.optString("chime", "");
                x.limit = o.optInt("limit", 0);
                x.bump = o.optBoolean("bump", false);
                list.add(x);
            }
            spots.clear(); spots.addAll(list);
            tracks.keySet().retainAll(ids);
        }
        if (p.optBoolean("fresh", false)) tracks.clear(); // v105: locked again: the page's list below is what counts now
        JSONArray sd = p.optJSONArray("said");
        for (int i = 0; sd != null && i < sd.length(); i++) {
            String id = sd.getString(i);
            boolean sp = id.endsWith("#s");
            boolean nr = id.endsWith("#n"); // v100: a camera's second warning
            if (sp || nr) id = id.substring(0, id.length() - 2);
            Track t = tracks.get(id);
            if (t == null) { t = new Track(); tracks.put(id, t); }
            if (sp) t.alertedSpeed = true; else if (nr) t.alertedNear = true; else t.alerted = true;
        }
        if (p.has("ways")) {
            JSONArray wa = p.getJSONArray("ways");
            List<Way> list = new ArrayList<>();
            for (int i = 0; i < wa.length(); i++) {
                JSONArray q = wa.getJSONArray(i);
                JSONArray c = q.getJSONArray(0);
                int n = c.length() / 2;
                if (n < 2) continue;
                Way w = new Way();
                w.la = new double[n]; w.lo = new double[n];
                w.s = 90; w.n = -90; w.w = 180; w.e = -180;
                for (int j = 0; j < n; j++) {
                    w.la[j] = c.getDouble(2 * j); w.lo[j] = c.getDouble(2 * j + 1);
                    w.s = Math.min(w.s, w.la[j]); w.n = Math.max(w.n, w.la[j]); w.w = Math.min(w.w, w.lo[j]); w.e = Math.max(w.e, w.lo[j]);
                }
                w.s -= 0.0003; w.n += 0.0003; w.w -= 0.0004; w.e += 0.0004;
                w.fwd = q.optInt(1, 0); w.bwd = q.optInt(2, 0); w.lim = q.optInt(3, 0);
                list.add(w);
            }
            ways = list;
        }
        if (p.has("tol")) tol = p.optDouble("tol", 5);
        if (p.has("warn")) warnOn = p.optBoolean("warn", true);
        if (p.has("announce")) announceOn = p.optBoolean("announce", true);
        if (p.has("speedingText")) speedingText = p.optString("speedingText", "");
        if (p.has("limitSaid")) fLimSaid = p.optInt("limitSaid", fLimSaid);
        watchOn = p.optBoolean("on", true);
        if (!watchOn) { spots.clear(); tracks.clear(); pN = 0; }
    }

    /** The sound files handed over as data (written to dir) or as https addresses. */
    private static void readClips(JSONObject cl, File dir, Map<String, String> into, boolean fresh) throws Exception {
        if (fresh || !dir.exists()) {
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
            into.clear();
        }
        dir.mkdirs();
        JSONArray names = cl.names();
        for (int i = 0; names != null && i < names.length(); i++) {
            String k = names.getString(i);
            JSONObject o = cl.getJSONObject(k);
            if (o.has("b64")) {
                String ext = o.optString("ext", "mp3").replaceAll("[^a-z0-9]", "");
                if (ext.isEmpty() || ext.length() > 5) ext = "mp3";
                File f = new File(dir, "c" + Integer.toHexString(k.hashCode()) + "_" + i + "." + ext);
                try (FileOutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(o.getString("b64"), Base64.DEFAULT)); }
                into.put(k, f.getAbsolutePath());
            } else if (o.has("url")) {
                String u = o.getString("url");
                if (u.startsWith("https://")) into.put(k, u);
            }
        }
    }

    private static Prompt prompt(JSONObject o, boolean hazard) throws Exception {
        Prompt x = new Prompt();
        x.id = o.getString("id");
        x.at = o.getDouble("at");
        JSONArray k = o.optJSONArray("keys");
        x.keys = new String[k == null ? 0 : k.length()];
        for (int j = 0; j < x.keys.length; j++) x.keys[j] = k.getString(j);
        x.text = o.optString("text", "");
        x.chime = o.optString("chime", "");
        x.hazard = hazard;
        x.until = o.optDouble("until", hazard ? 0 : 60);
        x.limit = o.optInt("limit", 0);
        x.lead = o.optDouble("lead", 0);
        x.vib = longs(o.optJSONArray("vib"));
        JSONArray cv = o.optJSONArray("covers");
        x.covers = new String[cv == null ? 0 : cv.length()];
        for (int j = 0; j < x.covers.length; j++) x.covers[j] = cv.getString(j);
        return x;
    }

    void disarm() {
        armed = false;
        speedMps = 0;
        prompts.clear();
        main.post(queue::clear); // v67: the queue is only touched on the main thread (this runs on the plugin thread)
    }

    /* ---------------- GPS ---------------- */

    private void updateListening() {
        boolean want = (armed || watchOn) && !visible;
        if (!want) releaseWake();
        if (want == listening) return;
        try {
            if (lm == null) lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            if (want) {
                if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return;
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, listener, Looper.getMainLooper());
                listening = true;
            } else {
                lm.removeUpdates(listener);
                listening = false;
            }
        } catch (Exception e) {
            listening = false;
        }
    }

    private void onFix(Location l) {
        if (visible || l == null) return;
        if (l.hasAccuracy() && l.getAccuracy() > 80) return; // a very rough fix would throw us off the route
        lastFixAt = System.currentTimeMillis();
        List<Prompt> out;
        double sp = l.hasSpeed() ? l.getSpeed() : -1;
        synchronized (lock) {
            if (armed) out = step(l.getLatitude(), l.getLongitude(), sp, l.hasAccuracy() ? l.getAccuracy() : -1);
            else if (watchOn) out = freeStep(l.getLatitude(), l.getLongitude(), sp, l.hasBearing() ? l.getBearing() : Double.NaN, now());
            else out = new ArrayList<>();
        }
        // v73: while the car moves, keep the phone awake between fixes (for 3 minutes after the last moving fix)
        // v74: only the speed of the mode in use (the last trip's speed stayed set and kept the phone awake while parked)
        if (sp >= 2 || (armed ? speedMps : freeSpeed) >= 2) holdWake();
        for (Prompt p : out) say(p);
    }

    private void holdWake() {
        try {
            if (wake == null) {
                android.os.PowerManager pm = (android.os.PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
                wake = pm.newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "KurdNakhsha:alerts");
                wake.setReferenceCounted(false);
            }
            wake.acquire(3 * 60 * 1000L);
        } catch (Exception ignored) { }
    }

    private void releaseWake() {
        try { if (wake != null && wake.isHeld()) wake.release(); } catch (Exception ignored) { }
    }

    /* ---------------- v73: free driving (no route) ---------------- */

    /** The same rules as the page's own warnings without a route (main.jsx, "proximity alerts"). */
    // v92: the car's own recent path (lat, lon, metres driven), to know its heading and how much it is turning
    final double[] pLa = new double[60], pLo = new double[60], pS = new double[60];
    int pN;

    void pathAdd(double la, double lo) {
        if (pN > 0) {
            double step = dist(pLa[pN - 1], pLo[pN - 1], la, lo);
            if (step <= 3) return;
            if (step > 300) pN = 0; // a jump (tunnel, GPS back): start again
            else {
                double s0 = pS[pN - 1] + step;
                if (pN == pLa.length) { System.arraycopy(pLa, 1, pLa, 0, pN - 1); System.arraycopy(pLo, 1, pLo, 0, pN - 1); System.arraycopy(pS, 1, pS, 0, pN - 1); pN--; }
                pLa[pN] = la; pLo[pN] = lo; pS[pN] = s0; pN++;
                return;
            }
        }
        pLa[pN] = la; pLo[pN] = lo; pS[pN] = 0; pN++;
    }

    /** The same as pathState in alertgeo.js: { heading, turning 1/m } from two chords of about 60 m, or null. */
    double[] pathState() {
        if (pN < 3) return null;
        int n = pN - 1, i40 = -1, i80 = -1;
        for (int i = n - 1; i >= 0; i--) {
            double ds = pS[n] - pS[i];
            if (i40 < 0 && ds >= 60) i40 = i;
            if (i40 >= 0 && pS[i40] - pS[i] >= 60) { i80 = i; break; }
        }
        if (i40 < 0 || pS[n] - pS[i40] > 200) return null;
        double b2 = bearing(pLa[i40], pLo[i40], pLa[n], pLo[n]);
        if (i80 < 0 || pS[i40] - pS[i80] > 200) return new double[] { b2, 0 };
        double b1 = bearing(pLa[i80], pLo[i80], pLa[i40], pLo[i40]);
        double dh = ((b2 - b1 + 540) % 360) - 180;
        double len = (pS[n] - pS[i80]) / 2;
        if (Math.abs(dh) > 40) {
            int j = -1;
            for (int i = 0; i <= n; i++) if (pS[n] - pS[i] <= 30) { j = i; break; }
            return new double[] { j >= 0 && j < n ? bearing(pLa[j], pLo[j], pLa[n], pLo[n]) : b2, 0 };
        }
        return new double[] { (b2 + dh / 2 + 360) % 360, Math.abs(dh) < 10 ? 0 : Math.toRadians(dh) / len };
    }

    /** v100: the same as straightHeading in alertgeo.js: the heading of the last 150 m when they are straight, or NaN. */
    double straightHeading() {
        if (pN < 4) return Double.NaN;
        int n = pN - 1, i = n - 1;
        while (i >= 0 && pS[n] - pS[i] < 150) i--;
        if (i < 0 || pS[n] - pS[i] > 320) return Double.NaN;
        if (dist(pLa[i], pLo[i], pLa[n], pLo[n]) < 120) return Double.NaN; // v105: GPS wobble while standing still is not a driven road
        double h = bearing(pLa[i], pLo[i], pLa[n], pLo[n]);
        double kx = 111320.0 * Math.cos(Math.toRadians(pLa[i])), sin = Math.sin(Math.toRadians(h)), cos = Math.cos(Math.toRadians(h));
        for (int j = i + 1; j < n; j++) {
            double x = (pLo[j] - pLo[i]) * kx, y = (pLa[j] - pLa[i]) * 110540.0;
            if (Math.abs(x * cos - y * sin) > 7) return Double.NaN;
        }
        return h;
    }
    static final double CAM_FAR = 500, CAM_NEAR = 200, CAM_ONCE = 280; // v100: as in alertgeo.js

    List<Prompt> freeStep(double la, double lo, double speed, double gpsBearing, long now) {
        List<Prompt> due = new ArrayList<>();
        // speed: from the GPS, or worked out from the last fixes (some phones never give it)
        if (speed < 0 || Double.isNaN(speed)) {
            if (!Double.isNaN(spLat) && now - spAt >= 900) {
                double v = dist(spLat, spLon, la, lo) / ((now - spAt) / 1000.0);
                freeSpeed = v < 0.7 ? 0 : freeSpeed > 0 ? freeSpeed * 0.5 + v * 0.5 : v;
                spLat = la; spLon = lo; spAt = now;
            } else if (Double.isNaN(spLat)) { spLat = la; spLon = lo; spAt = now; freeSpeed = 0; }
        } else freeSpeed = speed;
        double h = freeSpeed > 0.8 && !Double.isNaN(gpsBearing) ? gpsBearing : Double.NaN;
        if (Double.isNaN(h) && !Double.isNaN(prevLat) && dist(prevLat, prevLon, la, lo) > 4) h = bearing(prevLat, prevLon, la, lo);
        if (!Double.isNaN(h)) heading = h;
        if (Double.isNaN(prevLat) || dist(prevLat, prevLon, la, lo) > 1.5) { prevLat = la; prevLon = lo; }
        double kmh = Math.round(freeSpeed * 3.6);
        boolean moving = kmh >= 8;
        double alertDist = Math.max(300, Math.min(700, (kmh / 3.6) * 16));
        double pointDist = Math.max(150, Math.min(600, (kmh / 3.6) * 10)); // v92: cameras and bumps, as roadPointDist
        double hd = Double.isNaN(heading) ? 0 : heading;
        pathAdd(la, lo);
        double[] ps = moving ? pathState() : null;
        double carH = ps != null ? ps[0] : hd, k = ps != null ? ps[1] : 0;
        double farH = moving ? straightHeading() : Double.NaN; // v100
        double kx = Math.cos(Math.toRadians(la)) * 111320.0;
        for (Spot s : spots) {
            // quick box first: nothing farther than about 1.3 km is looked at closely
            if (Math.abs(s.lat - la) * 110540.0 > 1300 || Math.abs(s.lon - lo) * kx > 1300) { tracks.remove(s.id); continue; }
            double d = dist(la, lo, s.lat, s.lon);
            if (d > 1200) { tracks.remove(s.id); continue; }
            Track tr = tracks.get(s.id);
            if (tr == null) { tr = new Track(); tracks.put(s.id, tr); }
            double last = tr.last;
            tr.last = d;
            if (d < tr.min) tr.min = d;
            if (!tr.passed && tr.min < 80 && d > tr.min + 30) tr.passed = true; // came close, now moving away
            if (tr.passed) { // v105: coming back towards it: it counts again (as the page does, BACK_BY and BACK_AGAIN)
                tr.away = Math.max(tr.away, d);
                if (d < tr.away - 40) {
                    if (tr.away > 250) { tr.alerted = tr.alertedNear = tr.alertedSpeed = false; }
                    tr.passed = false; tr.min = d; tr.away = 0; tr.nOffs = 0;
                }
            }
            if (tr.passed || !moving) continue;
            boolean roadPoint = s.bump || "camera".equals(s.chime);
            double b = bearing(la, lo, s.lat, s.lon);
            double diff = Math.abs(((b - hd + 540) % 360) - 180);
            boolean cam = !s.bump && roadPoint;
            boolean far = cam && d > Math.max(CAM_NEAR, pointDist) && d <= CAM_FAR; // v100
            double sdiff = ((b - (far && !Double.isNaN(farH) ? farH : roadPoint ? carH : hd) + 540) % 360) - 180;
            double ahead = -1;
            if (diff > 110 && d < 150 && kmh >= 15) tr.passed = true; // it is behind the car
            // v92: a camera or bump must be on the road the car is on, over the last few fixes (as the page, alertgeo.js)
            else if (far && Double.isNaN(farH)) tr.nOffs = 0;
            else if (aheadOnRoad(d, roadPoint ? sdiff : diff, last, kmh, roadPoint, s.bump, far ? 0 : k, tr)) ahead = d;
            if (ahead < 0 || ahead > (cam ? CAM_FAR : roadPoint ? pointDist : alertDist)) continue;
            // v100: a camera is said 500 m before it and again 200 m before it (once when first noticed closer than 280 m)
            boolean first = !tr.alerted && !(cam && tr.alertedNear);
            if (first || (cam && !tr.alertedNear && ahead <= CAM_NEAR)) {
                tr.alerted = true;
                if (first) said.add("h:" + s.id);
                if (cam && ahead <= (first ? CAM_ONCE : CAM_NEAR)) { tr.alertedNear = true; said.add("h:" + s.id + "n"); }
                boolean quiet = false;
                if (s.bump) { quiet = now - lastBumpAt < 15000; lastBumpAt = now; } // several bumps in a row: one bell
                if (!quiet) {
                    Prompt p = new Prompt(); p.id = "h:" + s.id; p.hazard = true; p.free = true; p.spot = s.id;
                    p.keys = s.keys; p.text = s.text; p.chime = s.chime; p.limit = s.limit;
                    due.add(p);
                }
            }
            if (s.limit > 0 && kmh > s.limit + 5 && !tr.alertedSpeed && warnOn) {
                tr.alertedSpeed = true;
                said.add("h:" + s.id + "s");
                Prompt p = new Prompt(); p.id = "speeding"; p.speed = true; p.free = true; p.spot = s.id;
                p.text = wclips.containsKey("speeding") ? "" : speedingText;
                p.keys = new String[] { "speeding" }; p.chime = "camera";
                due.add(p);
            }
        }
        freeLimits(due, la, lo, kmh, hd, now);
        return due;
    }

    /** v92: is a report ahead of the car on the road it is driving (no route)? The same rule as the page (alertgeo.js):
     *  a camera or bump must lie almost on the path the car follows (straight on, or along its bend), so side streets
     *  and parallel roads stay quiet. sdiff: -180..180, + = to the right; k: turning, 1/m, + = right. */
    static boolean aheadOnRoad(double d, double sdiff, double last, double kmh, boolean roadPoint, boolean bump, double k, Track tr) {
        double diff = Math.abs(sdiff);
        double along = d * Math.cos(Math.toRadians(sdiff));
        double side = d * Math.sin(Math.toRadians(sdiff));
        boolean nearing = Double.isNaN(last) || d < last + 2;
        if (!roadPoint) {
            double cross = Math.abs(side);
            if (diff < 40 && along > 10 && cross < Math.max(60, along * 0.4) && nearing) return true;
            return diff < 65 && d < 300 && along > 10 && cross < 40 && !Double.isNaN(last) && d < last - 1;
        }
        boolean slow = (!bump && kmh < 20) || (bump && kmh < 10);
        if (slow || along <= 10 || !nearing || diff >= 45) { if (tr != null) tr.nOffs = 0; return false; }
        double kk = Math.max(-1 / 60.0, Math.min(1 / 60.0, k));
        double a = Math.min(along, 120);
        double off = Math.abs(side - a * a * kk / 2);
        double tol = 13 + Math.min(along, 200) * 0.03;
        if (tr == null) return off < tol;
        if (tr.nOffs < 4) tr.offs[tr.nOffs++] = off;
        else { System.arraycopy(tr.offs, 1, tr.offs, 0, 3); tr.offs[3] = off; }
        if (along > 200) {
            if (tr.nOffs < 4) return false;
            for (int i = 0; i < 4; i++) if (tr.offs[i] >= tol) return false;
            return true;
        }
        if (tr.nOffs < 3) return false;
        double[] m = java.util.Arrays.copyOf(tr.offs, tr.nOffs);
        java.util.Arrays.sort(m);
        return m[tr.nOffs / 2] < tol;
    }

    /** v73: the speed limit of the road the car is on (roads the page had fetched), said and warned as the page does. */
    void freeLimits(List<Prompt> due, double la, double lo, double kmh, double hd, long now) {
        int lim = roadLimit(la, lo, kmh, hd);
        if (lim <= 0 || kmh <= 0) fOver = 0; else if (kmh > lim + tol) fOver++; else fOver = 0;
        if (fOver >= 3 && warnOn && now - lastWarnAt > 45000) {
            lastWarnAt = now;
            Prompt p = new Prompt(); p.id = "speeding"; p.speed = true; p.free = true;
            p.text = wclips.containsKey("speeding") ? "" : speedingText;
            p.keys = new String[] { "speeding" }; p.chime = "default";
            due.add(p);
        }
        if (kmh < 20) { fLimSeen = 0; fLimN = 0; if (kmh < 5) fLimSaid = 0; return; }
        if (lim <= 0) return;
        if (lim == fLimSeen) fLimN++; else { fLimSeen = lim; fLimN = 1; }
        if (fLimN < 2 || fLimSaid == lim || now - fLimAt < 15000) return; // v78: < 2, a limit held back by the 15 s gate is said later
        fLimSaid = lim; fLimAt = now;
        if (!announceOn) return;
        Prompt p = new Prompt(); p.id = "limit:" + lim; p.speed = true; p.free = true; p.text = "";
        boolean rec = wclips.containsKey("limit_" + lim);
        p.keys = rec ? new String[] { "limit_" + lim } : new String[0]; p.chime = rec ? "" : "default";
        due.add(p);
    }

    int roadLimit(double la, double lo, double kmh, double hd) {
        double best = Double.MAX_VALUE; int lim = 0;
        for (Way w : ways) {
            if (la < w.s || la > w.n || lo < w.w || lo > w.e) continue;
            double kx = Math.cos(Math.toRadians(la)) * 111320.0, ky = 110540.0;
            double bd = Double.MAX_VALUE; int bi = 0;
            for (int i = 0; i < w.la.length - 1; i++) {
                double ax = (w.lo[i] - lo) * kx, ay = (w.la[i] - la) * ky;
                double bx = (w.lo[i + 1] - lo) * kx, by = (w.la[i + 1] - la) * ky;
                double dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
                double t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
                double px = ax + dx * t, py = ay + dy * t;
                double dd = Math.sqrt(px * px + py * py);
                if (dd < bd) { bd = dd; bi = i; }
            }
            if (bd > 22) continue;
            double segB = bearing(w.la[bi], w.lo[bi], w.la[bi + 1], w.lo[bi + 1]);
            double diff = Math.abs(((segB - hd + 540) % 360) - 180);
            boolean parallel = diff < 35 || diff > 145;
            double score = bd + (parallel || kmh < 8 ? 0 : 15); // a crossing road is less likely than the one I drive on
            int l = kmh >= 8 ? ((diff < 90 ? w.fwd : w.bwd) > 0 ? (diff < 90 ? w.fwd : w.bwd) : w.lim) : w.lim;
            if (score < best) { best = score; lim = l; }
        }
        return lim;
    }

    static double bearing(double la1, double lo1, double la2, double lo2) {
        double p1 = Math.toRadians(la1), p2 = Math.toRadians(la2), dl = Math.toRadians(lo2 - lo1);
        double y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
        return (Math.toDegrees(Math.atan2(y, x)) + 360) % 360;
    }

    /* ---------------- where we are on the route, and what to say ---------------- */

    /** Moves along the route to (la, lo) and returns the prompts due now (in the order to say them). */
    List<Prompt> step(double la, double lo, double speed) { return step(la, lo, speed, -1); }

    List<Prompt> step(double la, double lo, double speed, double acc) {
        List<Prompt> due = new ArrayList<>();
        if (!armed || lat.length < 2) return due;
        // v78: the speed first (also after arriving, so a parked car does not keep the phone awake), and worked out
        // from the last fixes when the GPS gives none (a stale speed said "you are too fast" while standing still)
        long tnow = now();
        if (speed >= 0 && !Double.isNaN(speed)) { speedMps = speed; tsLat = la; tsLon = lo; tsAt = tnow; }
        else if (Double.isNaN(tsLat)) { tsLat = la; tsLon = lo; tsAt = tnow; speedMps = 0; }
        else if (tnow - tsAt >= 900) {
            double v = dist(tsLat, tsLon, la, lo) / ((tnow - tsAt) / 1000.0);
            speedMps = v < 0.7 ? 0 : speedMps > 0 ? speedMps * 0.5 + v * 0.5 : v;
            tsLat = la; tsLon = lo; tsAt = tnow;
        }
        if (arrived) return due;
        double[] s = snap(la, lo);
        double d = s[0], a = s[1];
        // v97: a road driven there and back (a stop in a dead-end road, a U-turn): both directions lie on the same line, so
        // the trip stood still and the next turns were never said, or it jumped ahead (the same as snapOnTrip in geo.js)
        double[] w = along - a > 20 ? near(la, lo, along - 30, along + (along - a) * 1.2 + 100)
                : a - along > 60 ? near(la, lo, along - 20, along + 60) : null;
        if (w != null && w[0] <= d + 12) { a = w[1]; hint = (int) w[2]; }
        // v89: a rough fix in the «نابینا» mode: no "off the route", and no progress from a fix beside the path
        if (maxAcc > 0 && acc > maxAcc) {
            if (!weakSaid && (!weakText.isEmpty() || weakKeys.length > 0)) {
                weakSaid = true;
                Prompt p = new Prompt(); p.id = "weak"; p.keys = weakKeys; p.text = weakText; p.chime = "";
                due.add(p);
            }
            if (d > offRoute * 0.6) return due;
        } else if (acc >= 0 && acc < 15) weakSaid = false;
        if (d > offRoute) {
            if (++offCount >= 3 && !offSaid) {
                offSaid = true;
                Prompt p = new Prompt(); p.id = "rerouting"; p.keys = new String[] { "rerouting" }; p.text = ""; p.chime = ""; p.vib = vibOff;
                due.add(p);
                notifyListeners("offroute", new JSObject());
            }
            return due;
        }
        if (d < offRoute * 0.6) { offCount = 0; offSaid = false; }
        // never jump far back along the route (a GPS jump onto an earlier part of a loop)
        if (a < along - 60) return due;
        along = Math.max(along, a);
        double remaining = total - along;
        if (remaining < arriveDist * 0.7 || dist(la, lo, lat[lat.length - 1], lon[lon.length - 1]) < arriveDist) {
            arrived = true;
            speedMps = 0; // v78: the phone is no longer kept awake for the trip once it has arrived
            Prompt p = new Prompt(); p.id = "arrive"; p.keys = new String[] { "arrive" }; p.text = ""; p.chime = ""; p.vib = vibArrive;
            due.add(p);
            said.add("arrive");
            return due;
        }
        double lead = Math.max(300, Math.min(700, speedMps * 16)); // the same warning distance the page uses
        List<Prompt> gone = new ArrayList<>();
        for (Prompt p : prompts) {
            if (p.hazard) {
                double ahead = p.at - along;
                if (ahead < -15) { gone.add(p); continue; }
                if (ahead >= 0 && ahead <= (p.lead > 0 ? p.lead : lead)) { due.add(p); gone.add(p); }
            } else {
                if (along >= p.at - 3) {
                    if (along <= p.at + p.until) due.add(p);
                    gone.add(p); // passed it without saying it (GPS gap): never say it late
                }
            }
        }
        prompts.removeAll(gone);
        for (Prompt p : due) {
            said.add(p.id);
            for (String c : p.covers) {
                said.add(c);
                for (java.util.Iterator<Prompt> it = prompts.iterator(); it.hasNext(); ) if (c.equals(it.next().id)) it.remove();
            }
        }
        if (!foot) speedPrompts(due, now());
        return due;
    }

    /** v66: the same speed rules as the page: a new limit is said once when seen twice in a row, and
     *  "you are too fast" after three fixes over the limit (at most every 45 s), also at a camera with a limit. */
    void speedPrompts(List<Prompt> due, long now) {
        double kmh = speedMps * 3.6;
        int lim = limitAt(along);
        limNow = lim;
        if (lim > 0) {
            if (lim == limSeen) limSeenN++; else { limSeen = lim; limSeenN = 1; }
            if (announceOn && limSeenN >= 2 && limSaid != lim && now - lastAnnounceAt >= 15000) {
                limSaid = lim; lastAnnounceAt = now;
                Prompt p = new Prompt(); p.id = "limit:" + lim; p.speed = true; p.text = "";
                p.keys = new String[] { "limit_" + lim }; p.chime = clips.containsKey("limit_" + lim) ? "" : "default";
                due.add(p);
            }
        } else { limSeen = 0; limSeenN = 0; }
        boolean cam = false;
        for (Prompt p : due) if (p.limit > 0 && kmh > p.limit + 5) cam = true;
        if (lim > 0 && kmh > lim + tol) overCount++; else overCount = 0;
        if (warnOn && (cam || overCount >= 3) && now - lastWarnAt > 45000) {
            lastWarnAt = now;
            Prompt p = new Prompt(); p.id = "speeding"; p.speed = true; p.text = clips.containsKey("speeding") ? "" : speedingText;
            p.keys = new String[] { "speeding" }; p.chime = cam ? "camera" : "default";
            due.add(p);
        }
    }

    long now() { return System.currentTimeMillis(); }

    int limitAt(double a) {
        for (int i = 0; i < limFrom.length; i++) if (a >= limFrom[i] && a < limTo[i]) return limVal[i];
        return 0;
    }

    /** {distance from the route, distance along it} for a point, searching near the last place first. */
    double[] snap(double la, double lo) {
        double[] best = scan(la, lo, Math.max(0, hint - 5), Math.min(lat.length - 1, hint + 400));
        if (best[0] > 100) { // lost: look along the whole route
            double[] all = scan(la, lo, 0, lat.length - 1);
            if (all[0] < best[0]) best = all;
        }
        hint = (int) best[2];
        return best;
    }

    private double[] scan(double la, double lo, int from, int to) {
        double bd = Double.MAX_VALUE, ba = 0; int bi = from;
        double kx = Math.cos(Math.toRadians(la)) * 111320.0, ky = 110540.0;
        for (int i = from; i < to; i++) {
            double ax = (lon[i] - lo) * kx, ay = (lat[i] - la) * ky;
            double bx = (lon[i + 1] - lo) * kx, by = (lat[i + 1] - la) * ky;
            double dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
            double t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
            double px = ax + dx * t, py = ay + dy * t;
            double dd = Math.sqrt(px * px + py * py);
            if (dd < bd) { bd = dd; ba = cum[i] + (cum[i + 1] - cum[i]) * t; bi = i; }
        }
        return new double[] { bd, ba, bi };
    }

    /** v97: the closest place on the route between two distances along it: { distance from it, along, index }. */
    double[] near(double la, double lo, double from, double to) {
        double bd = Double.MAX_VALUE, ba = 0; int bi = -1;
        double kx = Math.cos(Math.toRadians(la)) * 111320.0, ky = 110540.0;
        for (int i = indexAt(Math.max(0, from)); i < lat.length - 1 && cum[i] <= to; i++) {
            double ax = (lon[i] - lo) * kx, ay = (lat[i] - la) * ky;
            double dx = (lon[i + 1] - lon[i]) * kx, dy = (lat[i + 1] - lat[i]) * ky;
            double len = cum[i + 1] - cum[i], len2 = dx * dx + dy * dy;
            double t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
            // only the part of this piece that lies between the two distances
            t = Math.max(len > 0 ? Math.max(0, (from - cum[i]) / len) : 0, Math.min(len > 0 ? Math.min(1, (to - cum[i]) / len) : 1, t));
            double px = ax + dx * t, py = ay + dy * t, dd = Math.sqrt(px * px + py * py);
            if (dd < bd) { bd = dd; ba = cum[i] + len * t; bi = i; }
        }
        return bi < 0 ? null : new double[] { bd, ba, bi };
    }

    private int indexAt(double a) {
        int i = 0;
        while (i < cum.length - 2 && cum[i + 1] < a) i++;
        return i;
    }

    static double dist(double la1, double lo1, double la2, double lo2) {
        double r = 6371000, p1 = Math.toRadians(la1), p2 = Math.toRadians(la2);
        double dp = p2 - p1, dl = Math.toRadians(lo2 - lo1);
        double h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
        return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
    }

    /* ---------------- speaking ---------------- */

    /** The sound files / words for one prompt: the bell, then the recorded clips, or Android's voice. */
    List<Object[]> items(Prompt p) {
        List<Object[]> list = new ArrayList<>();
        Map<String, String> clips = p.free ? wclips : this.clips;
        if (!p.chime.isEmpty()) {
            String c = clips.get("chime:" + p.chime);
            if (c == null) c = clips.get("chime:default");
            if (c != null) list.add(new Object[] { "url", c });
        }
        if (!p.text.isEmpty()) { list.add(new Object[] { "text", p.text }); return list; }
        for (String k : p.keys) {
            String c = clips.get(k);
            if (c != null) list.add(new Object[] { "url", c });
        }
        return list;
    }

    /** v82: a vibration pattern from the page (at most 12 parts of at most 2 s each). */
    private static long[] longs(JSONArray a) {
        if (a == null) return new long[0];
        int n = Math.min(12, a.length());
        long[] out = new long[n];
        for (int i = 0; i < n; i++) out[i] = Math.max(0, Math.min(2000, a.optLong(i, 0)));
        return out;
    }

    /** v82: vibrates (the page's patterns start with a vibration, Android's with a pause). Needs the VIBRATE permission. */
    private void buzz(long[] pattern) {
        if (pattern == null || pattern.length == 0) return;
        try {
            android.os.Vibrator v = (android.os.Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            long[] w = new long[pattern.length + 1];
            w[0] = 0;
            System.arraycopy(pattern, 0, w, 1, pattern.length);
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(android.os.VibrationEffect.createWaveform(w, -1));
            else v.vibrate(w, -1);
        } catch (Exception ignored) { }
    }

    private void say(Prompt p) {
        if (p.vib != null && p.vib.length > 0) { final long[] vb = p.vib; main.post(() -> buzz(vb)); }
        main.post(() -> {
            queue.add(p);
            if (queue.size() > 4) queue.remove(0); // never fall far behind the car
            next();
        });
    }

    private void next() {
        if (playing && now() - playingSince > 40000) playing = false;
        if (playing || queue.isEmpty() || visible) { if (visible) queue.clear(); return; }
        KnAudio audio = audio();
        if (audio == null) { queue.clear(); return; }
        Prompt p = queue.remove(0);
        // a camera that is already behind us while we waited: skip it
        if (p.hazard && !p.free) { synchronized (lock) { if (p.at - along < -15) { next(); return; } } }
        if (p.free && p.spot != null) { synchronized (lock) { Track t = tracks.get(p.spot); if (t == null || t.passed) { next(); return; } } }
        List<Object[]> list;
        synchronized (lock) { list = items(p); }
        if (list.isEmpty()) { next(); return; }
        playing = true;
        playingSince = now();
        final long tok = ++playTok;
        audio.playNative(list, p.free ? watchVoice : voiceRoute, () -> main.post(() -> { if (tok != playTok) return; playing = false; next(); }));
    }

    private KnAudio audio() {
        try {
            PluginHandle h = getBridge().getPlugin("KnAudio");
            return h == null ? null : (KnAudio) h.getInstance();
        } catch (Exception e) {
            return null;
        }
    }
}
