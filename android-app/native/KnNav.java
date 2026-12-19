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
        int limit; // v66: a camera's speed limit (0 = none): "you are too fast" is added when the car is over it
        boolean speed; // v66: a speed-limit prompt (not one of the page's own ids)
    }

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

    private final LocationListener listener = new LocationListener() {
        @Override public void onLocationChanged(Location l) { onFix(l); }
        @Override public void onStatusChanged(String p, int s, Bundle b) { }
        @Override public void onProviderEnabled(String p) { }
        @Override public void onProviderDisabled(String p) { }
    };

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
    @PluginMethod
    public void stop(PluginCall call) {
        synchronized (lock) { disarm(); }
        main.post(this::updateListening);
        call.resolve();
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
        }
        r.put("ids", a);
        call.resolve(r);
    }

    @Override
    protected void handleOnStop() { visible = false; updateListening(); super.handleOnStop(); }

    @Override
    protected void handleOnStart() { visible = true; updateListening(); super.handleOnStart(); }

    @Override
    protected void handleOnDestroy() { visible = true; armed = false; updateListening(); super.handleOnDestroy(); }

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
            limNow = 0; limSeen = 0; limSeenN = 0; limSaid = 0; overCount = 0;
        } else if (newRoute || lat.length < 2) {
            throw new IllegalArgumentException("no route");
        }
        routeId = rid;
        foot = "foot".equals(p.optString("mode", "car"));
        offRoute = p.optDouble("offRoute", foot ? 30 : 50);
        arriveDist = p.optDouble("arrive", foot ? 15 : 35);
        voiceRoute = p.optString("voice", "auto").replaceAll("[^a-z]", "");
        if (voiceRoute.isEmpty()) voiceRoute = "auto";
        if (p.has("along")) {
            double a = p.getDouble("along");
            if (a >= 0 && a <= total) { along = a; hint = indexAt(a); }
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
        JSONArray ps = p.optJSONArray("prompts");
        for (int i = 0; ps != null && i < ps.length(); i++) prompts.add(prompt(ps.getJSONObject(i), false));
        JSONArray hs = p.optJSONArray("hazards");
        for (int i = 0; hs != null && i < hs.length(); i++) prompts.add(prompt(hs.getJSONObject(i), true));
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
        if (newRoute) { said.clear(); main.post(queue::clear); } // v67: the queue is only touched on the main thread
        armed = p.optBoolean("on", true) && lat.length >= 2;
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
        JSONArray cv = o.optJSONArray("covers");
        x.covers = new String[cv == null ? 0 : cv.length()];
        for (int j = 0; j < x.covers.length; j++) x.covers[j] = cv.getString(j);
        return x;
    }

    void disarm() {
        armed = false;
        prompts.clear();
        main.post(queue::clear); // v67: the queue is only touched on the main thread (this runs on the plugin thread)
    }

    /* ---------------- GPS ---------------- */

    private void updateListening() {
        boolean want = armed && !visible;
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
        synchronized (lock) { out = step(l.getLatitude(), l.getLongitude(), l.hasSpeed() ? l.getSpeed() : -1); }
        for (Prompt p : out) say(p);
    }

    /* ---------------- where we are on the route, and what to say ---------------- */

    /** Moves along the route to (la, lo) and returns the prompts due now (in the order to say them). */
    List<Prompt> step(double la, double lo, double speed) {
        List<Prompt> due = new ArrayList<>();
        if (!armed || arrived || lat.length < 2) return due;
        if (speed >= 0) speedMps = speed;
        double[] s = snap(la, lo);
        double d = s[0], a = s[1];
        if (d > offRoute) {
            if (++offCount >= 3 && !offSaid) {
                offSaid = true;
                Prompt p = new Prompt(); p.id = "rerouting"; p.keys = new String[] { "rerouting" }; p.text = ""; p.chime = "";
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
            Prompt p = new Prompt(); p.id = "arrive"; p.keys = new String[] { "arrive" }; p.text = ""; p.chime = "";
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
                if (ahead >= 0 && ahead <= lead) { due.add(p); gone.add(p); }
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
            if (announceOn && limSeenN == 2 && limSaid != lim && now - lastAnnounceAt >= 15000) {
                limSaid = lim; lastAnnounceAt = now;
                Prompt p = new Prompt(); p.id = "limit:" + lim; p.speed = true; p.text = "";
                p.keys = new String[] { "limit_" + lim }; p.chime = clips.containsKey("limit_" + lim) ? "" : "default";
                due.add(p);
            }
        } else { limSeen = 0; limSeenN = 0; }
        boolean cam = false;
        for (Prompt p : due) if (p.hazard && p.limit > 0 && kmh > p.limit + 5) cam = true;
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

    private void say(Prompt p) {
        main.post(() -> {
            queue.add(p);
            if (queue.size() > 4) queue.remove(0); // never fall far behind the car
            next();
        });
    }

    private void next() {
        if (playing || queue.isEmpty() || visible) { if (visible) queue.clear(); return; }
        KnAudio audio = audio();
        if (audio == null) { queue.clear(); return; }
        Prompt p = queue.remove(0);
        // a camera that is already behind us while we waited: skip it
        if (p.hazard) { synchronized (lock) { if (p.at - along < -15) { next(); return; } } }
        List<Object[]> list;
        synchronized (lock) { list = items(p); }
        if (list.isEmpty()) { next(); return; }
        playing = true;
        audio.playNative(list, voiceRoute, () -> main.post(() -> { playing = false; next(); }));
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
