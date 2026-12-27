package com.barzan.kurdnakhsha;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * v102: the app updates itself from inside: the new APK is downloaded here (the page shows the bar), then Android's own
 * "update this app?" window opens. Android installs it only when it is signed with the same key as this app.
 *
 *   status()          -> { state: none|downloading|ready|error, done, total, error, build }
 *   start({ url })    downloads; answers at once, the rest comes as "progress" (the same object as status())
 *   stop()
 *   install()         -> { opened } or { needPermission } (then Android's "allow this app" page has been opened)
 */
@CapacitorPlugin(name = "KnUpdate")
public class KnUpdate extends Plugin {
    // only this app's own releases, or the copy on its own site
    static final String URL_OK = "https://(github\\.com/arjunjamal35-lgtm/kurd-nakhsha/releases/[\\w./-]+|kurdwaze-barzan\\.vercel\\.app/[\\w.-]+)\\.apk";
    static final long MAX = 400L * 1024 * 1024;

    private final Object lock = new Object();
    private Thread worker;
    private volatile boolean stopFlag;
    private String again; // v105: pressed again while the stopped download was still ending
    private volatile String state = "none", error = "";
    private volatile long done, total;
    private volatile int readyBuild;

    static boolean allowed(String u) { return u != null && !u.contains("..") && u.matches(URL_OK); }

    private File file() {
        // Android 6 and older can only install from a file other apps can read
        File base = Build.VERSION.SDK_INT < 24 ? getContext().getExternalCacheDir() : null;
        File d = new File(base != null ? base : getContext().getCacheDir(), "update");
        d.mkdirs();
        return new File(d, "Kurd-Nakhsha.apk");
    }

    private static long code(PackageInfo i) { return Build.VERSION.SDK_INT >= 28 ? i.getLongVersionCode() : i.versionCode; }

    /** the build number in the downloaded file: 0 = not a whole APK of this app, -1 = not newer than the installed one */
    private int check(File f) {
        if (!f.exists()) return 0;
        try {
            Context c = getContext();
            PackageManager pm = c.getPackageManager();
            PackageInfo i = pm.getPackageArchiveInfo(f.getPath(), 0);
            if (i == null || !c.getPackageName().equals(i.packageName)) return 0;
            return code(i) > code(pm.getPackageInfo(c.getPackageName(), 0)) ? (int) code(i) : -1;
        } catch (Exception e) {
            return 0;
        }
    }

    private JSObject snapshot() {
        JSObject r = new JSObject();
        r.put("state", state);
        r.put("done", done);
        r.put("total", total);
        r.put("error", error);
        r.put("build", readyBuild);
        return r;
    }

    private void progress() { notifyListeners("progress", snapshot()); }

    @PluginMethod
    public void status(PluginCall call) {
        synchronized (lock) {
            if (worker == null && !"error".equals(state)) {
                // the app may have been closed after the download (Android closes it when "allow this app" is switched on)
                File f = file();
                int b = check(f);
                readyBuild = Math.max(0, b);
                state = b > 0 ? "ready" : "none";
                if (b <= 0 && f.exists()) f.delete(); // installed already
            }
        }
        call.resolve(snapshot());
    }

    @PluginMethod
    public void start(PluginCall call) {
        final String url = call.getString("url", "");
        if (!allowed(url)) { call.reject("bad url"); return; }
        synchronized (lock) {
            if (worker == null) begin(url);
            else if (stopFlag) { again = url; state = "downloading"; error = ""; done = 0; total = 0; }
        }
        call.resolve(snapshot());
    }

    private void begin(String url) { // with the lock held
        stopFlag = false; again = null;
        state = "downloading"; error = ""; done = 0; total = 0; readyBuild = 0;
        worker = new Thread(() -> run(url), "kn-update");
        worker.start();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        synchronized (lock) {
            stopFlag = true; again = null;
            if (worker != null) worker.interrupt();
        }
        call.resolve();
    }

    private void run(String url) {
        File out = file(), part = new File(out.getPath() + ".part");
        String end = "error", err = "net";
        int build = 0;
        try {
            out.delete();
            part.delete();
            String[] tag = new String[1];
            for (int tries = 0; ; ) {
                long before = part.length();
                try {
                    fetch(url, part, tag);
                    break;
                } catch (IOException e) {
                    if (stopFlag) throw e;
                    String m = String.valueOf(e.getMessage());
                    if (m.startsWith("http 4") || m.equals("space") || m.equals("size")) throw e;
                    if (part.length() > before) tries = 0; // it moved on: the connection is only weak
                    if (++tries > 5) throw e;
                    Thread.sleep(1500L * tries); // then go on from where it stopped
                }
            }
            build = check(part);
            if (build > 0 && part.renameTo(out)) { end = "ready"; err = ""; }
            else { part.delete(); err = build < 0 ? "notyet" : "file"; build = 0; }
        } catch (InterruptedException e) {
            part.delete();
            end = "none"; err = "";
        } catch (Exception e) {
            part.delete();
            if (stopFlag) { end = "none"; err = ""; }
            else if ("space".equals(e.getMessage())) err = "space";
        }
        synchronized (lock) {
            worker = null;
            if (again != null) { out.delete(); begin(again); }
            else { state = end; error = err; readyBuild = build; }
        }
        progress();
    }

    private void fetch(String url, File part, String[] tag) throws IOException {
        long have = part.length();
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            c.setUseCaches(false);
            c.setRequestProperty("User-Agent", "KurdNakhsha-Android (update)");
            c.setRequestProperty("Accept-Encoding", "identity");
            if (have > 0 && tag[0] != null) { // go on, but only in the same file
                c.setRequestProperty("Range", "bytes=" + have + "-");
                c.setRequestProperty("If-Range", tag[0]);
            }
            int code = c.getResponseCode();
            if (code != 200 && code != 206) throw new IOException("http " + code);
            boolean append = code == 206;
            if (!append) have = 0;
            String t = c.getHeaderField("ETag");
            tag[0] = t != null && t.startsWith("\"") ? t : null;
            long len = -1;
            try { len = Long.parseLong(String.valueOf(c.getHeaderField("Content-Length"))); } catch (NumberFormatException ignored) { }
            long all = len > 0 ? have + len : 0;
            if (all > MAX) throw new IOException("size");
            if (all > 0 && part.getParentFile().getUsableSpace() < all - have + 20L * 1024 * 1024) throw new IOException("space");
            total = all;
            done = have;
            progress();
            long last = System.currentTimeMillis();
            try (InputStream in = new BufferedInputStream(c.getInputStream(), 1 << 16);
                 FileOutputStream o = new FileOutputStream(part, append)) {
                byte[] buf = new byte[1 << 16];
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (stopFlag) throw new IOException("stopped");
                    o.write(buf, 0, n);
                    have += n;
                    done = have;
                    if (have > MAX) throw new IOException("size");
                    long now = System.currentTimeMillis();
                    if (now - last > 250) { last = now; progress(); }
                }
            }
            if (all > 0 && have < all) throw new IOException("cut");
            progress();
        } finally {
            c.disconnect();
        }
    }

    @PluginMethod
    public void install(PluginCall call) {
        File f = file();
        int b = check(f);
        if (b <= 0) {
            synchronized (lock) { if (worker == null) { state = "none"; readyBuild = 0; } }
            call.reject("missing");
            return;
        }
        JSObject r = new JSObject();
        try {
            if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
                getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
                r.put("needPermission", true);
                call.resolve(r);
                return;
            }
            Uri u = Build.VERSION.SDK_INT >= 24
                ? FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f)
                : Uri.fromFile(f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(u, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(i);
            r.put("opened", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("install");
        }
    }
}
