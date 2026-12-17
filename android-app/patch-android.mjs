// Adds what the app needs to keep GPS + alerts running with the screen locked
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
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
];
const add = perms.filter((p) => !x.includes(`"${p}"`)).map((p) => `    <uses-permission android:name="${p}" />`).join('\n');
x = x.replace(/(\s*)<application/, `\n${add}\n    <uses-feature android:name="android.hardware.location.gps" android:required="false" />$1<application`);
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
writeFileSync(g, b);
console.log('patched manifest + version');

// our own small Android plugin: voice prompts as a Bluetooth phone call / on the phone speaker
const javaDir = 'android/app/src/main/java/com/barzan/kurdnakhsha';
copyFileSync('native/KnAudio.java', `${javaDir}/KnAudio.java`);
writeFileSync(`${javaDir}/MainActivity.java`, `package com.barzan.kurdnakhsha;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KnAudio.class);
        super.onCreate(savedInstanceState);
    }
}
`);
console.log('added KnAudio plugin', existsSync(`${javaDir}/KnAudio.java`));
