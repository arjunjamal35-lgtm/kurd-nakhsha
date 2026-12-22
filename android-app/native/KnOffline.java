package com.barzan.kurdnakhsha;

import android.content.Context;
import android.net.ConnectivityManager;
import android.os.Build;
import android.os.StatFs;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.zip.GZIPInputStream;

/**
 * Iraq on the phone, for driving without internet (Android app only).
 *
 * v52: the map (iraq.pmtiles) plus a few small files (map style, icons, letters).
 * v53: the same download also brings
 *   - roads.tar   the roads of Iraq, for finding a route without internet (Valhalla road tiles)
 *   - places.tsv  the names of places in Kurdish, Arabic and English, for search without internet
 * Everything goes into the app's own private storage and continues from where it stopped.
 * The old files keep working until every new file has arrived and been checked.
 *
 *   status()                                   -> { state, done, total, version, has:{map,roads,places}, routing, ... }
 *   start({ version, files:[{url,name,size,sha256,gz}], extras:[{url,name}] })   (the v52 form {url,size,...} still works)
 *   stop()  remove()
 *   read({ offset, length })                   -> { data: base64 } from iraq.pmtiles
 *   readFile({ name })                         -> { data: base64 } one of the small files
 *   fetchText({ url })                         -> { status, text }
 *   search({ q, lat, lon, cat, limit })        -> { items:[{name,ckb,ar,en,kind,lat,lon,near,score}] }
 *   route({ request })                         -> { json } Valhalla's answer (OSRM shape)
 *   listener "progress"                        -> same object as status()
 */
@CapacitorPlugin(name = "KnOffline")
public class KnOffline extends Plugin {
    private static final String UA = "KurdNakhsha-Android/1.11 (offline map; +https://kurdwaze-barzan.vercel.app)";
    static final String MAP = "iraq.pmtiles";
    static final String ROADS = "roads.tar";
    static final String PLACES = "places.tsv";
    private static final String NAME_OK = "iraq\\.pmtiles|roads\\.tar|places\\.tsv";
    private static final long MAX_UNPACKED = 600L * 1024 * 1024;

    private volatile Thread worker;
    private volatile boolean sleeping; // v74: the worker is only waiting between tries (safe to wake it on "pause")
    private volatile boolean stopFlag;
    private volatile String state = "none";
    private volatile String error = "";
    private volatile long done, total;
    private RandomAccessFile raf;

    // search
    private final Object placesLock = new Object();
    private ByteBuffer places;
    private final AtomicInteger searchGen = new AtomicInteger();

    // routing
    private final Object routeLock = new Object();
    private Object engine; // com.valhalla.valhalla.Valhalla, loaded by name so the app still builds without it
    private java.lang.reflect.Method engineRoute;
    private String engineFor = "";

    private File dir() {
        File d = new File(getContext().getFilesDir(), "knmap");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private File extraDir() {
        File d = new File(dir(), "extra");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private File partDir() {
        File d = new File(dir(), "part");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private JSONObject readMeta(File f) {
        try {
            if (!f.exists()) return null;
            return new JSONObject(new String(readAll(new FileInputStream(f)), StandardCharsets.UTF_8));
        } catch (Exception e) {
            return null;
        }
    }

    private void writeMeta(File f, JSONObject o) throws IOException {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(o.toString().getBytes(StandardCharsets.UTF_8));
        }
        if (!tmp.renameTo(f)) throw new IOException("rename");
    }

    private static byte[] readAll(InputStream in) throws IOException {
        try (InputStream i = in) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = i.read(buf)) > 0) b.write(buf, 0, n);
            return b.toByteArray();
        }
    }

    static boolean routingAvailable() {
        if (Build.VERSION.SDK_INT < 24) return false; // the road engine needs Android 7 or newer
        try {
            Class.forName("com.valhalla.valhalla.Valhalla");
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private JSObject snapshot() {
        JSObject r = new JSObject();
        File d = dir();
        File map = new File(d, MAP);
        JSONObject meta = readMeta(new File(d, "meta.json"));
        boolean partOpen = new File(d, "part.json").exists() || new File(d, MAP + ".part").exists();
        String st = state;
        if (worker == null && !"error".equals(st)) {
            // a stopped download (first one or an update) shows as paused, even if an older map is ready
            if (partOpen) st = "paused";
            else if (map.exists() && meta != null) st = "ready";
            else st = "none";
        }
        r.put("state", st);
        r.put("done", done);
        r.put("total", total);
        r.put("error", error);
        boolean ready = map.exists() && meta != null;
        r.put("ready", ready);
        JSObject has = new JSObject();
        has.put("map", ready);
        has.put("roads", ready && new File(d, ROADS).exists());
        has.put("places", ready && new File(d, PLACES).exists());
        r.put("has", has);
        r.put("routing", routingAvailable());
        if (meta != null) {
            r.put("version", meta.optString("version", ""));
            long size = 0;
            for (String n : new String[] { MAP, ROADS, PLACES }) size += new File(d, n).length();
            r.put("size", size);
        }
        JSONObject pm = readMeta(new File(d, "part.json"));
        if (pm != null) {
            long pt = pm.optLong("total", 0);
            r.put("partTotal", pt);
            r.put("partDone", Math.min(pt, partBytes(pm)));
            r.put("partVersion", pm.optString("version", ""));
        }
        try { r.put("free", new StatFs(getContext().getFilesDir().getPath()).getAvailableBytes()); } catch (Exception ignored) { }
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            r.put("metered", cm != null && cm.isActiveNetworkMetered());
        } catch (Exception ignored) { }
        return r;
    }

    /** bytes of the current download already on the phone (finished files count whole) */
    private long partBytes(JSONObject pm) {
        long sum = 0;
        JSONArray fs = pm.optJSONArray("files");
        if (fs == null) return 0;
        File pd = new File(dir(), "part");
        for (int i = 0; i < fs.length(); i++) {
            JSONObject f = fs.optJSONObject(i);
            if (f == null) continue;
            String name = f.optString("name");
            if (new File(pd, name + ".new").exists()) sum += f.optLong("size");
            else sum += new File(pd, name + ".dl").length();
        }
        return sum;
    }

    private void progress() {
        try { notifyListeners("progress", snapshot()); } catch (Exception ignored) { }
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(snapshot());
    }

    /** one file of the download */
    static final class Item {
        String url, name, sha;
        long size;
        boolean gz;
    }

    static List<Item> parseFiles(String url, long size, String sha, JSONArray files) throws IOException {
        List<Item> out = new ArrayList<>();
        if (files != null && files.length() > 0) {
            for (int i = 0; i < files.length(); i++) {
                JSONObject f = files.optJSONObject(i);
                if (f == null) throw new IOException("bad file");
                Item it = new Item();
                it.url = f.optString("url", "");
                it.name = f.optString("name", "");
                it.size = f.optLong("size", 0);
                it.sha = f.optString("sha256", "");
                it.gz = f.optBoolean("gz", false);
                if (!it.url.startsWith("https://") || it.size <= 0 || !it.name.matches(NAME_OK)) throw new IOException("bad file");
                for (Item o : out) if (o.name.equals(it.name)) throw new IOException("bad file");
                out.add(it);
            }
        } else {
            Item it = new Item(); // the v52 form: only the map
            it.url = url == null ? "" : url;
            it.name = MAP;
            it.size = size;
            it.sha = sha == null ? "" : sha;
            if (!it.url.startsWith("https://") || it.size <= 0) throw new IOException("bad file");
            out.add(it);
        }
        boolean map = false;
        for (Item it : out) map |= MAP.equals(it.name);
        if (!map) throw new IOException("bad file");
        return out;
    }

    @PluginMethod
    public void start(PluginCall call) {
        final String version = call.getString("version", "");
        final JSArray extras = call.getArray("extras", new JSArray());
        final List<Item> items;
        try {
            items = parseFiles(call.getString("url", ""), call.getLong("size", 0L), call.getString("sha256", ""), call.getArray("files", null));
        } catch (IOException e) {
            call.reject("bad url or size");
            return;
        }
        // a pause that is still finishing: wait a moment so "go on" right after "pause" works
        Thread old = worker;
        if (old != null && stopFlag) { try { old.join(4000); } catch (InterruptedException ignored) { } }
        if (worker != null) { call.resolve(snapshot()); return; }
        stopFlag = false;
        error = "";
        state = "downloading";
        long all = 0;
        for (Item it : items) all += it.size;
        total = all;
        done = 0; // the real count comes as soon as the download looks at what is already on the phone
        Thread t = new Thread(() -> {
            // v74: keep the phone and the Wi-Fi awake for the whole download (hundreds of MB), also with the screen off
            android.os.PowerManager.WakeLock wl = null;
            android.net.wifi.WifiManager.WifiLock wf = null;
            try {
                android.os.PowerManager pmg = (android.os.PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
                wl = pmg.newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "KurdNakhsha:download");
                wl.setReferenceCounted(false);
                wl.acquire(3 * 60 * 60 * 1000L); // at most 3 hours
            } catch (Exception ignored) { wl = null; }
            try {
                android.net.wifi.WifiManager wm = (android.net.wifi.WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    wf = wm.createWifiLock(android.os.Build.VERSION.SDK_INT >= 29 ? android.net.wifi.WifiManager.WIFI_MODE_FULL_LOW_LATENCY : android.net.wifi.WifiManager.WIFI_MODE_FULL_HIGH_PERF, "KurdNakhsha:download"); // v78: HIGH_PERF does nothing on Android 14
                    wf.setReferenceCounted(false);
                    wf.acquire();
                }
            } catch (Exception ignored) { wf = null; }
            try {
                run(version, items, extras);
            } catch (Exception e) {
                if (stopFlag) state = "paused";
                else { state = "error"; error = String.valueOf(e.getMessage()); }
            } finally {
                try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception ignored) { }
                try { if (wf != null && wf.isHeld()) wf.release(); } catch (Exception ignored) { }
                worker = null;
                if ("downloading".equals(state) || "checking".equals(state)) state = "none";
                progress();
            }
        }, "kn-offline");
        worker = t;
        t.start();
        call.resolve(snapshot());
    }

    private static String sig(String version, List<Item> items) {
        StringBuilder s = new StringBuilder(version);
        for (Item it : items) s.append('|').append(it.name).append(':').append(it.size).append(':').append(it.sha).append(':').append(it.gz);
        return s.toString();
    }

    private void run(String version, List<Item> items, JSArray extras) throws Exception {
        File d = dir();
        File partMeta = new File(d, "part.json");
        new File(d, MAP + ".part").delete(); // a v52 half file can not be continued in the new place
        // a half-finished download of another version can not be continued
        JSONObject pm = readMeta(partMeta);
        String sg = sig(version, items);
        boolean sameRun = pm != null && sg.equals(pm.optString("sig"));
        if (!sameRun) deleteTree(new File(d, "part"));
        File pd = partDir();
        long all = 0;
        JSONArray fl = new JSONArray();
        for (Item it : items) {
            all += it.size;
            JSONObject o = new JSONObject();
            o.put("name", it.name);
            o.put("size", it.size);
            fl.put(o);
        }
        JSONObject npm = new JSONObject();
        npm.put("version", version);
        npm.put("sig", sg);
        npm.put("total", all);
        npm.put("files", fl);
        writeMeta(partMeta, npm);

        long have = partBytes(npm), unpack = 0;
        for (Item it : items) if (it.gz && !new File(pd, it.name + ".new").exists()) unpack += it.size * 5;
        long free = new StatFs(getContext().getFilesDir().getPath()).getAvailableBytes();
        if (free < (all - have) + unpack + 60L * 1024 * 1024) throw new IOException("space");

        total = all;
        done = have;

        // 1) the small files (style, icons, letters): a few dozen, one at a time
        File ed = extraDir();
        for (int i = 0; i < extras.length(); i++) {
            if (stopFlag) throw new IOException("stopped");
            JSONObject x = extras.getJSONObject(i);
            String name = x.optString("name");
            String xu = x.optString("url");
            if (!name.matches("[A-Za-z0-9._@-]{1,120}") || !xu.startsWith("https://")) continue;
            File f = new File(ed, name);
            if (sameRun && f.exists() && f.length() > 0) continue;
            try {
                byte[] b = get(xu);
                File tmp = new File(ed, name + ".tmp");
                try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(b); }
                tmp.renameTo(f);
            } catch (IOException ignored) { /* a missing letter range or icon is not fatal */ }
        }

        // 2) the big files one after another, each going on from where it stopped
        long before = 0;
        for (Item it : items) {
            File ready = new File(pd, it.name + ".new");
            if (ready.exists()) { before += it.size; continue; }
            File dl = new File(pd, it.name + ".dl");
            fetchBig(it, dl, before);
            // check it is the same file as on the server
            if (it.sha != null && it.sha.length() == 64) {
                state = "checking";
                progress();
                if (!it.sha.equalsIgnoreCase(sha256(dl))) {
                    dl.delete();
                    throw new IOException("checksum");
                }
                state = "downloading";
            }
            if (it.gz) {
                File tmp = new File(pd, it.name + ".unz");
                gunzip(dl, tmp);
                if (!tmp.renameTo(ready)) throw new IOException("rename");
                dl.delete();
            } else if (!dl.renameTo(ready)) throw new IOException("rename");
            before += it.size;
            done = before;
        }

        // 3) swap in the new files together (the old ones keep working until this moment)
        synchronized (this) {
            synchronized (placesLock) {
                synchronized (routeLock) {
                    closeRaf();
                    places = null;
                    closeEngine();
                    for (String n : new String[] { MAP, ROADS, PLACES }) {
                        boolean inPack = false;
                        for (Item it : items) inPack |= it.name.equals(n);
                        if (!inPack) new File(d, n).delete();
                    }
                    long size = 0;
                    for (Item it : items) {
                        File target = new File(d, it.name);
                        if (target.exists()) target.delete();
                        if (!new File(pd, it.name + ".new").renameTo(target)) throw new IOException("rename");
                        size += target.length();
                    }
                    JSONObject meta = new JSONObject();
                    meta.put("version", version);
                    meta.put("size", size);
                    meta.put("at", System.currentTimeMillis());
                    JSONArray names = new JSONArray();
                    for (Item it : items) names.put(it.name);
                    meta.put("files", names);
                    writeMeta(new File(d, "meta.json"), meta);
                    partMeta.delete();
                    deleteTree(pd);
                }
            }
        }
        state = "ready";
        done = all;
    }

    private void fetchBig(Item it, File part, long before) throws Exception {
        int tries = 0;
        while (true) {
            if (stopFlag) throw new IOException("stopped");
            long have = part.exists() ? part.length() : 0;
            done = before + have;
            if (have >= it.size) break;
            try {
                if (download(it.url, part, have, it.size, before) > 0) tries = 0;
                else throw new IOException("empty"); // the server sent nothing: count it as a failed try
            } catch (IOException e) {
                if (stopFlag) throw e;
                if (++tries > 6) throw new IOException("net");
                progress();
                sleeping = true;
                try { Thread.sleep(Math.min(30000, 3000L * tries)); } finally { sleeping = false; }
            }
        }
        if (part.length() != it.size) {
            part.delete();
            throw new IOException("size");
        }
    }

    private String sha256(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new BufferedInputStream(new FileInputStream(f), 1 << 16)) {
            byte[] buf = new byte[1 << 16];
            int n;
            while ((n = in.read(buf)) > 0) {
                if (stopFlag) throw new IOException("stopped");
                md.update(buf, 0, n);
            }
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : md.digest()) hex.append(String.format("%02x", b));
        return hex.toString();
    }

    private void gunzip(File in, File out) throws IOException {
        long n = 0;
        try (InputStream i = new GZIPInputStream(new BufferedInputStream(new FileInputStream(in), 1 << 16), 1 << 16);
             OutputStream o = new FileOutputStream(out)) {
            byte[] buf = new byte[1 << 16];
            int k;
            while ((k = i.read(buf)) > 0) {
                if (stopFlag) throw new IOException("stopped");
                n += k;
                if (n > MAX_UNPACKED) throw new IOException("size");
                o.write(buf, 0, k);
            }
        } catch (IOException e) {
            out.delete();
            throw e;
        }
    }

    private HttpURLConnection open(String u, long from) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(20000);
        c.setReadTimeout(30000);
        c.setRequestProperty("User-Agent", UA);
        if (from > 0) c.setRequestProperty("Range", "bytes=" + from + "-");
        return c;
    }

    private long download(String url, File part, long have, long size, long before) throws IOException {
        HttpURLConnection c = open(url, have);
        try {
            int code = c.getResponseCode();
            boolean append;
            if (code == 206) append = true;
            else if (code == 200) append = false; // the server ignored "go on from": start again
            else if (code == 416 && have >= size) return 0;
            else throw new IOException("http " + code);
            if (!append) have = 0;
            long last = 0, got = 0;
            try (InputStream in = new BufferedInputStream(c.getInputStream(), 1 << 16);
                 FileOutputStream out = new FileOutputStream(part, append)) {
                byte[] buf = new byte[1 << 16];
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (stopFlag) throw new IOException("stopped");
                    out.write(buf, 0, n);
                    have += n;
                    got += n;
                    done = before + have;
                    if (have - last > 1024 * 1024) { last = have; progress(); }
                    if (have > size) throw new IOException("size");
                }
            }
            return got;
        } finally {
            c.disconnect();
        }
    }

    private byte[] get(String u) throws IOException {
        HttpURLConnection c = open(u, 0);
        try {
            int code = c.getResponseCode();
            if (code != 200) throw new IOException("http " + code);
            return readAll(c.getInputStream());
        } finally {
            c.disconnect();
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopFlag = true;
        Thread w = worker;
        if (w != null && sleeping) w.interrupt(); // v74: don't wait up to 30 s for the next try to notice the pause
        state = "paused";
        call.resolve(snapshot());
    }

    @PluginMethod
    public void remove(PluginCall call) {
        stopFlag = true;
        Thread w = worker;
        if (w != null && sleeping) w.interrupt();
        if (w != null) { try { w.join(5000); } catch (InterruptedException ignored) { } }
        searchGen.incrementAndGet();
        synchronized (this) {
            synchronized (placesLock) {
                synchronized (routeLock) {
                    closeRaf();
                    places = null;
                    closeEngine();
                    deleteTree(dir());
                }
            }
        }
        state = "none";
        error = "";
        done = 0;
        total = 0;
        call.resolve(snapshot());
    }

    private static void deleteTree(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        f.delete();
    }

    private void closeRaf() {
        try { if (raf != null) raf.close(); } catch (IOException ignored) { }
        raf = null;
    }

    @PluginMethod
    public void read(PluginCall call) {
        long offset = call.getLong("offset", -1L);
        int length = call.getInt("length", 0);
        if (offset < 0 || length <= 0 || length > 16 * 1024 * 1024) { call.reject("bad range"); return; }
        try {
            byte[] b;
            synchronized (this) {
                if (raf == null) {
                    File map = new File(dir(), MAP);
                    if (!map.exists()) { call.reject("missing"); return; }
                    raf = new RandomAccessFile(map, "r");
                }
                long len = raf.length();
                if (offset >= len) { b = new byte[0]; }
                else {
                    int n = (int) Math.min(length, len - offset);
                    b = new byte[n];
                    raf.seek(offset);
                    raf.readFully(b);
                }
            }
            JSObject r = new JSObject();
            r.put("data", Base64.encodeToString(b, Base64.NO_WRAP));
            call.resolve(r);
        } catch (IOException e) {
            call.reject("read");
        }
    }

    @PluginMethod
    public void readFile(PluginCall call) {
        String name = call.getString("name", "");
        if (!name.matches("[A-Za-z0-9._@-]{1,120}")) { call.reject("bad name"); return; }
        File f = new File(extraDir(), name);
        if (!f.exists()) { call.reject("missing"); return; }
        try {
            JSObject r = new JSObject();
            r.put("data", Base64.encodeToString(readAll(new FileInputStream(f)), Base64.NO_WRAP));
            call.resolve(r);
        } catch (IOException e) {
            call.reject("read");
        }
    }

    @PluginMethod
    public void fetchText(PluginCall call) {
        final String u = call.getString("url", "");
        if (!u.startsWith("https://")) { call.reject("bad url"); return; }
        new Thread(() -> {
            try {
                HttpURLConnection c = open(u, 0);
                c.setUseCaches(false);
                try {
                    int code = c.getResponseCode();
                    JSObject r = new JSObject();
                    r.put("status", code);
                    if (code == 200) {
                        byte[] b = readAll(c.getInputStream());
                        if (b.length > 1024 * 1024) { call.reject("too big"); return; }
                        r.put("text", new String(b, StandardCharsets.UTF_8));
                    }
                    call.resolve(r);
                } finally {
                    c.disconnect();
                }
            } catch (Exception e) {
                call.reject("net");
            }
        }, "kn-offline-get").start();
    }

    /* ======================= search without internet (places.tsv) =======================
     * One line per place: kind \t lat \t lon \t name \t name:ckb \t name:ar \t name:en \t near \t key
     * key = the names written the same simple way, "n1|n2#s1|s2": see norm() and skel() below.
     * The GitHub job (scripts/offline/places.py) writes the key with the same rules, letter for letter.
     */

    // letters that are written in more than one way are made the same, so "سليماني" finds "سلێمانی"
    static String norm(String s) {
        if (s == null) return "";
        String low = s.toLowerCase(Locale.ROOT);
        StringBuilder b = new StringBuilder(low.length());
        for (int i = 0; i < low.length(); i++) {
            char c = low.charAt(i);
            if (c >= '\u0660' && c <= '\u0669') { b.append((char) ('0' + (c - '\u0660'))); continue; }
            if (c >= '\u06F0' && c <= '\u06F9') { b.append((char) ('0' + (c - '\u06F0'))); continue; }
            switch (c) {
                case '\u064A': case '\u0649': case '\u06CC': case '\u06CE': b.append('\u06CC'); break; // ی
                case '\u0643': case '\u06A9': b.append('\u06A9'); break; // ک
                case '\u0647': case '\u06D5': case '\u0629': case '\u06BE': case '\u06C0': b.append('\u0647'); break; // ه
                case '\u0648': case '\u06C6': case '\u0624': case '\u06CA': b.append('\u0648'); break; // و
                case '\u0623': case '\u0625': case '\u0622': case '\u0671': b.append('\u0627'); break; // ا
                case '\u06B5': b.append('\u0644'); break; // ڵ -> ل
                case '\u0695': b.append('\u0631'); break; // ڕ -> ر
                case '\u06A4': b.append('\u0641'); break; // ڤ -> ف
                case '\u0626': case '\u0621': case '\u0640': case '\u200C': case '\u200D': case '\u200E': case '\u200F': break;
                default: b.append(c);
            }
        }
        String t = Normalizer.normalize(b.toString(), Normalizer.Form.NFD);
        StringBuilder o = new StringBuilder(t.length());
        boolean space = true;
        for (int i = 0; i < t.length(); i++) {
            char c = t.charAt(i);
            if ((c >= '\u0300' && c <= '\u036F') || (c >= '\u064B' && c <= '\u065F') || c == '\u0670') continue;
            if (Character.isLetterOrDigit(c)) { o.append(c); space = false; }
            else if (!space) { o.append(' '); space = true; }
        }
        return o.toString().trim();
    }

    private static final Map<Character, String> LAT = new HashMap<>();
    static {
        String[][] t = {
            { "\u0627", "a" }, { "\u0622", "a" }, { "\u0623", "a" }, { "\u0625", "i" }, { "\u0628", "b" }, { "\u067E", "p" }, { "\u062A", "t" },
            { "\u062B", "s" }, { "\u062C", "j" }, { "\u0686", "ch" }, { "\u062D", "h" }, { "\u062E", "kh" }, { "\u062F", "d" }, { "\u0630", "z" },
            { "\u0631", "r" }, { "\u0695", "r" }, { "\u0632", "z" }, { "\u0698", "zh" }, { "\u0633", "s" }, { "\u0634", "sh" }, { "\u0635", "s" },
            { "\u0636", "z" }, { "\u0637", "t" }, { "\u0638", "z" }, { "\u0639", "" }, { "\u063A", "gh" }, { "\u0641", "f" }, { "\u06A4", "v" },
            { "\u0642", "q" }, { "\u06A9", "k" }, { "\u0643", "k" }, { "\u06AF", "g" }, { "\u0644", "l" }, { "\u06B5", "l" }, { "\u0645", "m" },
            { "\u0646", "n" }, { "\u0647", "h" }, { "\u06D5", "a" }, { "\u0629", "a" }, { "\u0648", "w" }, { "\u06C6", "o" }, { "\u06CC", "i" },
            { "\u064A", "i" }, { "\u0649", "a" }, { "\u06CE", "e" }, { "\u0626", "" }, { "\u0621", "" },
        };
        for (String[] p : t) LAT.put(p[0].charAt(0), p[1]);
    }

    // the name in Latin letters without vowels, so "پارکی ئازادی" also finds "Azadi Park" (like skel() in the app)
    static String skel(String s) {
        if (s == null) return "";
        String low = s.toLowerCase(Locale.ROOT);
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < low.length(); i++) {
            char c = low.charAt(i);
            if (c >= '\u0600' && c <= '\u06FF') { String m = LAT.get(c); if (m != null) b.append(m); }
            else if (Character.isWhitespace(c)) b.append(' ');
            else b.append(c);
        }
        String t = Normalizer.normalize(b.toString(), Normalizer.Form.NFD);
        StringBuilder o = new StringBuilder();
        for (int i = 0; i < t.length(); i++) {
            char c = t.charAt(i);
            boolean keep = c == ' ' || (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z' && "aeiouyw".indexOf(c) < 0);
            if (!keep) continue;
            if (o.length() > 0 && o.charAt(o.length() - 1) == c) continue;
            o.append(c);
        }
        return o.toString().trim();
    }

    private static byte[][] tokens(String s) {
        List<byte[]> out = new ArrayList<>();
        for (String w : s.split(" ")) if (!w.isEmpty()) out.add(w.getBytes(StandardCharsets.UTF_8));
        return out.toArray(new byte[0][]);
    }

    private static int indexOf(ByteBuffer b, int from, int to, byte[] w) {
        int last = to - w.length;
        outer:
        for (int i = from; i <= last; i++) {
            if (b.get(i) != w[0]) continue;
            for (int j = 1; j < w.length; j++) if (b.get(i + j) != w[j]) continue outer;
            return i;
        }
        return -1;
    }

    private static boolean allIn(ByteBuffer b, int from, int to, byte[][] ws) {
        if (ws.length == 0 || from >= to) return false;
        for (byte[] w : ws) if (indexOf(b, from, to, w) < 0) return false;
        return true;
    }

    static double km(double a, double b, double c, double d) {
        double r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r;
        return Math.sqrt(x * x + y * y) * 6371;
    }

    /** how well one list of names ("n1|n2") matches the search: 0 = not at all */
    static double nameScore(String list, String q, String[] qw) {
        double best = 0;
        for (String n : list.split("\\|")) {
            if (n.isEmpty()) continue;
            double s;
            if (n.equals(q)) s = 100;
            else if (n.startsWith(q)) s = 85;
            else {
                String[] nw = n.split(" ");
                boolean prefix = qw.length > 0, all = qw.length > 0;
                for (String w : qw) {
                    if (w.isEmpty()) continue;
                    boolean p = false;
                    for (String t : nw) if (t.startsWith(w)) { p = true; break; }
                    prefix &= p;
                    all &= n.contains(w);
                }
                s = prefix ? 70 : all ? 50 : 0;
            }
            best = Math.max(best, s);
        }
        return best;
    }

    static double kindBonus(String k) {
        switch (k) {
            case "city": return 30;
            case "town": return 22;
            case "suburb": case "village": return 12;
            case "neighbourhood": case "hamlet": case "locality": return 8;
            case "road": return 0;
            default: return 5;
        }
    }

    private ByteBuffer placesBuffer() throws IOException {
        if (places == null) {
            File f = new File(dir(), PLACES);
            if (!f.exists() || !new File(dir(), "meta.json").exists()) return null;
            try (RandomAccessFile r = new RandomAccessFile(f, "r"); FileChannel ch = r.getChannel()) {
                long n = ch.size();
                if (n <= 0 || n > Integer.MAX_VALUE) return null;
                places = ch.map(FileChannel.MapMode.READ_ONLY, 0, n);
            }
        }
        return places;
    }

    /** the search itself, kept apart from the plugin so it can be tested on a computer */
    static List<JSONObject> searchIn(ByteBuffer b, String q, String cat, double lat, double lon, int limit, AtomicInteger gen, int my) throws Exception {
        List<double[]> scores = new ArrayList<>(); // [score, lineStart, lineEnd]
        String qn = norm(q);
        String qs = skel(q);
        byte[][] nt = tokens(qn), st = qs.replace(" ", "").length() >= 2 ? tokens(qs) : new byte[0][];
        String[] qw = qn.split(" ");
        String[] sw = qs.split(" ");
        boolean byCat = cat != null && !cat.isEmpty();
        byte[] catB = byCat ? (cat + "\t").getBytes(StandardCharsets.UTF_8) : null;
        if (!byCat && nt.length == 0 && st.length == 0) return new ArrayList<>();
        int n = b.limit(), i = 0, rows = 0;
        while (i < n) {
            int end = i;
            while (end < n && b.get(end) != '\n') end++;
            if ((++rows & 4095) == 0 && gen != null && gen.get() != my) throw new IOException("stale");
            int keyAt = end - 1;
            while (keyAt > i && b.get(keyAt) != '\t') keyAt--;
            if (keyAt > i) {
                keyAt++;
                boolean hit;
                if (byCat) {
                    hit = end - i > catB.length;
                    for (int j = 0; hit && j < catB.length; j++) hit = b.get(i + j) == catB[j];
                } else {
                    int hash = keyAt;
                    while (hash < end && b.get(hash) != '#') hash++;
                    hit = allIn(b, keyAt, hash, nt) || allIn(b, hash + 1, end, st);
                }
                if (hit) {
                    String[] f = line(b, i, end).split("\t", -1);
                    if (f.length >= 9) {
                        double la = Double.parseDouble(f[1]), lo = Double.parseDouble(f[2]);
                        double dist = km(lat, lon, la, lo);
                        double s;
                        if (byCat) s = dist <= 40 ? 100 - dist : -1;
                        else {
                            String key = f[8];
                            int h = key.indexOf('#');
                            String np = h < 0 ? key : key.substring(0, h), sp = h < 0 ? "" : key.substring(h + 1);
                            double m = nameScore(np, qn, qw);
                            if (m == 0 && st.length > 0) m = Math.max(0, nameScore(sp, qs, sw) - 20);
                            s = m <= 0 ? -1 : m + kindBonus(f[0]) - 8 * Math.log10(1 + dist);
                        }
                        if (s >= 0) scores.add(new double[] { s, i, end });
                    }
                }
            }
            i = end + 1;
        }
        Collections.sort(scores, (x, y) -> Double.compare(y[0], x[0]));
        List<JSONObject> out = new ArrayList<>();
        for (int k = 0; k < scores.size() && out.size() < limit; k++) {
            double[] sc = scores.get(k);
            String[] f = line(b, (int) sc[1], (int) sc[2]).split("\t", -1);
            JSONObject o = new JSONObject();
            o.put("kind", f[0]);
            o.put("lat", Double.parseDouble(f[1]));
            o.put("lon", Double.parseDouble(f[2]));
            o.put("name", f[3]);
            o.put("ckb", f[4]);
            o.put("ar", f[5]);
            o.put("en", f[6]);
            o.put("near", f[7]);
            o.put("score", Math.round(sc[0] * 10) / 10.0);
            out.add(o);
        }
        return out;
    }

    private static String line(ByteBuffer b, int from, int to) {
        byte[] x = new byte[to - from];
        for (int j = 0; j < x.length; j++) x[j] = b.get(from + j);
        return new String(x, StandardCharsets.UTF_8);
    }

    @PluginMethod
    public void search(PluginCall call) {
        final String q = call.getString("q", "");
        final String cat = call.getString("cat", "");
        final double lat = call.getDouble("lat", 36.19), lon = call.getDouble("lon", 44.01);
        final int limit = Math.max(1, Math.min(40, call.getInt("limit", 20)));
        final int my = searchGen.incrementAndGet(); // a newer search makes this one stop
        if (q == null || q.length() > 120 || (cat != null && !cat.matches("[a-z_]{0,20}"))) { call.reject("bad query"); return; }
        new Thread(() -> {
            try {
                List<JSONObject> res;
                synchronized (placesLock) {
                    if (searchGen.get() != my) { call.reject("stale"); return; }
                    ByteBuffer b = placesBuffer();
                    if (b == null) { call.reject("nodata"); return; }
                    res = searchIn(b, q, cat, lat, lon, limit, searchGen, my);
                }
                JSArray a = new JSArray();
                for (JSONObject o : res) a.put(o);
                JSObject r = new JSObject();
                r.put("items", a);
                call.resolve(r);
            } catch (IOException e) {
                call.reject("stale".equals(e.getMessage()) ? "stale" : "read");
            } catch (Exception e) {
                call.reject("search");
            }
        }, "kn-offline-search").start();
    }

    /* ======================= routes without internet (roads.tar, Valhalla) ======================= */

    private void closeEngine() {
        Object e = engine;
        engine = null;
        engineRoute = null;
        engineFor = "";
        if (e instanceof Closeable) { try { ((Closeable) e).close(); } catch (Throwable ignored) { } }
    }

    /** the road engine is only made when a route is first asked for, and again after a new download */
    private void openEngine(File tar) throws Exception {
        String key = tar.getPath() + ":" + tar.length() + ":" + tar.lastModified();
        if (engine != null && key.equals(engineFor)) return;
        closeEngine();
        Class<?> vc = Class.forName("com.valhalla.valhalla.Valhalla");
        Object e;
        try {
            // the library's own settings, pointed at our file
            Class<?> fc = Class.forName("com.valhalla.valhalla.config.ValhallaConfigFactory");
            Object inst = fc.getField("INSTANCE").get(null);
            Object cfg = fc.getMethod("usingTileExtract", String.class, String.class).invoke(inst, tar.getPath(), null);
            Class<?> cc = Class.forName("com.valhalla.config.models.ValhallaConfig");
            e = vc.getConstructor(Context.class, cc).newInstance(getContext(), cfg);
        } catch (java.lang.reflect.InvocationTargetException ite) {
            if (ite.getCause() instanceof UnsatisfiedLinkError) throw (UnsatisfiedLinkError) ite.getCause();
            e = engineFromOwnConfig(vc, tar);
        } catch (ReflectiveOperationException | RuntimeException | LinkageError other) {
            if (other instanceof UnsatisfiedLinkError) throw (UnsatisfiedLinkError) other;
            e = engineFromOwnConfig(vc, tar);
        }
        engine = e;
        engineRoute = vc.getMethod("routeRaw", String.class);
        engineFor = key;
    }

    /** the same settings written by us, if the library's own way is not there */
    private Object engineFromOwnConfig(Class<?> vc, File tar) throws Exception {
        InputStream in = vc.getClassLoader().getResourceAsStream("com/valhalla/valhalla/default.json");
        if (in == null) throw new IOException("config");
        JSONObject cfg = new JSONObject(new String(readAll(in), StandardCharsets.UTF_8));
        JSONObject mj = cfg.getJSONObject("mjolnir");
        mj.put("tile_extract", tar.getPath());
        mj.put("tile_dir", new File(dir(), "no-tiles").getPath());
        mj.put("traffic_extract", new File(dir(), "no-traffic.tar").getPath());
        File cf = new File(dir(), "valhalla.json");
        writeMeta(cf, cfg);
        try {
            return vc.getConstructor(String.class).newInstance(cf.getPath());
        } catch (java.lang.reflect.InvocationTargetException ite) {
            Throwable c = ite.getCause();
            if (c instanceof Error) throw (Error) c;
            throw new IOException(String.valueOf(c));
        }
    }

    @PluginMethod
    public void route(PluginCall call) {
        final String req = call.getString("request", "");
        if (req == null || req.isEmpty() || req.length() > 20000) { call.reject("bad request"); return; }
        if (!routingAvailable()) { call.reject("engine"); return; }
        new Thread(() -> {
            synchronized (routeLock) {
                try {
                    File tar = new File(dir(), ROADS);
                    if (!tar.exists() || !new File(dir(), "meta.json").exists()) { call.reject("nodata"); return; }
                    openEngine(tar);
                    String json = (String) engineRoute.invoke(engine, req);
                    JSObject r = new JSObject();
                    r.put("json", json);
                    call.resolve(r);
                } catch (java.lang.reflect.InvocationTargetException e) {
                    Throwable c = e.getCause();
                    if (c instanceof LinkageError) { closeEngine(); call.reject("engine"); }
                    else call.reject(String.valueOf(c == null ? "route" : c.getMessage()), "route");
                } catch (LinkageError | ClassNotFoundException e) {
                    closeEngine();
                    call.reject("engine");
                } catch (Throwable e) {
                    closeEngine();
                    call.reject(String.valueOf(e.getMessage()), "route");
                }
            }
        }, "kn-offline-route").start();
    }
}
