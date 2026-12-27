// Adds what the app needs to keep GPS + alerts running with the screen locked
import { readFileSync, writeFileSync, copyFileSync, existsSync, mkdirSync } from 'node:fs';
const f = 'android/app/src/main/AndroidManifest.xml';
let x = readFileSync(f, 'utf8');
const perms = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_LOCATION',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.WAKE_LOCK',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.BLUETOOTH',
  'android.permission.REQUEST_INSTALL_PACKAGES', // v102: the app's own update (KnUpdate)
  'android.permission.VIBRATE', // v82: vibration in the «نابینا» mode (the page and KnNav)
];
const add = perms.filter((p) => !x.includes(`"${p}"`)).map((p) => `    <uses-permission android:name="${p}" />`).join('\n');
x = x.replace(/(\s*)<application/, `\n${add}\n    <uses-feature android:name="android.hardware.location.gps" android:required="false" />$1<application`);
// v102: KnUpdate hands the downloaded APK to Android through the file provider Capacitor puts in the manifest
if (!x.includes('.fileprovider"')) {
  x = x.replace(/(\n\s*)<\/application>/, `$1    <provider android:name="androidx.core.content.FileProvider" android:authorities="\${applicationId}.fileprovider" android:exported="false" android:grantUriPermissions="true"><meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" /></provider>$1</application>`);
}
mkdirSync('android/app/src/main/res/xml', { recursive: true });
writeFileSync('android/app/src/main/res/xml/file_paths.xml', `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="my_images" path="." />
    <cache-path name="my_cache_images" path="." />
</paths>
`);
// open shared locations in this app: geo: links (WhatsApp, Telegram…), Google Maps links, and our own links
const filters = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="geo" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="maps.google.com" />
                <data android:scheme="https" android:host="maps.app.goo.gl" />
            </intent-filter>
            <!-- v46: our own links open straight in the app (needs public/.well-known/assetlinks.json on the site) -->
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="kurdwaze-barzan.vercel.app" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="www.google.com" android:pathPrefix="/maps" />
                <data android:scheme="https" android:host="goo.gl" android:pathPrefix="/maps" />
            </intent-filter>
`;
if (!x.includes('android:scheme="geo"')) x = x.replace(/(<activity[\s\S]*?)(\n\s*<\/activity>)/, `$1${filters}$2`);
// v53: the routing engine (Valhalla) that works out routes on the phone from the downloaded roads of Iraq.
// It says it needs Android 7 (API 24); the app still installs on older phones, where KnOffline does not use it.
// KN_NO_ROUTING=1 (or --no-routing) builds the app without it: the workflow does that if the first build fails.
const ROUTING = !process.argv.includes('--no-routing') && process.env.KN_NO_ROUTING !== '1';
if (ROUTING) {
  if (!x.includes('xmlns:tools=')) x = x.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
  if (!x.includes('overrideLibrary')) x = x.replace(/(\s*)<application/, `$1<uses-sdk tools:overrideLibrary="com.valhalla.valhalla" />$1<application`);
}
writeFileSync(f, x);

// v46: the app's version comes from one place, public/apk.json (the website reads the same file
// to know when installed apps are old). Change only that file for a new APK.
const apk = JSON.parse(readFileSync('../public/apk.json', 'utf8'));
const g = 'android/app/build.gradle';
let b = readFileSync(g, 'utf8');
b = b.replace(/versionName "[^"]*"/, `versionName "${apk.version}"`).replace(/versionCode \d+/, `versionCode ${apk.build}`);
// sign with our own fixed key (GitHub secret), so every new APK installs as an update over the old one
if (process.env.KN_KEYSTORE_FILE) {
  b = b.replace(/android\s*\{/, `android {
    signingConfigs {
        release {
            storeFile file(System.getenv('KN_KEYSTORE_FILE'))
            storePassword System.getenv('KN_KEY_PASS')
            keyAlias 'kn'
            keyPassword System.getenv('KN_KEY_PASS')
        }
    }`);
  b = b.replace(/(buildTypes\s*\{\s*release\s*\{)/, '$1\n            signingConfig signingConfigs.release');
}
if (ROUTING && !b.includes('valhalla-mobile')) {
  b += `
// v53: offline routing engine (Valhalla, MIT licence) from Maven Central
dependencies {
    implementation 'io.github.rallista:valhalla-mobile:0.6.4'
}
android {
    packaging {
        jniLibs {
            // only phones (ARM) need it: leave out the emulator copies (about 16 MB)
            excludes += ['lib/x86/libvalhalla-wrapper.so', 'lib/x86_64/libvalhalla-wrapper.so']
        }
    }
}
// the library asks for compileSdk 36; this app builds with 34 and calls it only through reflection
tasks.matching { it.name.startsWith('check') && it.name.endsWith('AarMetadata') }.configureEach { enabled = false }
`;
}
writeFileSync(g, b);
console.log('patched manifest + version', ROUTING ? '+ offline routing engine' : '(without the offline routing engine)');

// our own small Android plugin: voice prompts as a Bluetooth phone call / on the phone speaker
const javaDir = 'android/app/src/main/java/com/barzan/kurdnakhsha';
copyFileSync('native/KnAudio.java', `${javaDir}/KnAudio.java`);
// v52: the Iraq map saved on the phone for driving without internet
copyFileSync('native/KnOffline.java', `${javaDir}/KnOffline.java`);
// v54: spoken directions keep going with the screen locked (see native/KnNav.java)
copyFileSync('native/KnNav.java', `${javaDir}/KnNav.java`);
// v102: the app downloads its own update and opens Android's install window
copyFileSync('native/KnUpdate.java', `${javaDir}/KnUpdate.java`);
writeFileSync(`${javaDir}/MainActivity.java`, `package com.barzan.kurdnakhsha;

import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KnAudio.class);
        registerPlugin(KnOffline.class);
        registerPlugin(KnNav.class);
        registerPlugin(KnUpdate.class);
        super.onCreate(savedInstanceState);
        // v54: ask Android to keep the map page running when the screen is off (it may still slow it down)
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                getBridge().getWebView().setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
            }
        } catch (Throwable ignored) { }
    }

    // v89: the «نابینا» mode: two quick presses of a volume button ask "where am I?" / repeat (see KnNav.handleKey)
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        try { if (KnNav.handleKey(this, e)) return true; } catch (Throwable ignored) { }
        return super.dispatchKeyEvent(e);
    }

    // v73: when the screen is locked or another app is opened, keep the map page's timers running, so its own
    // work (new reports, speed limits) goes on. The warnings themselves are spoken by KnNav either way.
    @Override
    public void onPause() { super.onPause(); keepPage(); }

    @Override
    public void onStop() { super.onStop(); keepPage(); }

    private void keepPage() {
        try {
            WebView w = getBridge().getWebView();
            w.onResume();
            w.resumeTimers();
        } catch (Throwable ignored) { }
    }
}
`);
console.log('added KnAudio + KnOffline + KnNav plugins', existsSync(`${javaDir}/KnAudio.java`), existsSync(`${javaDir}/KnOffline.java`), existsSync(`${javaDir}/KnNav.java`));
