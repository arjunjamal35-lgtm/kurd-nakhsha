// Adds what the app needs to keep GPS + alerts running with the screen locked
import { readFileSync, writeFileSync } from 'node:fs';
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
];
const add = perms.filter((p) => !x.includes(`"${p}"`)).map((p) => `    <uses-permission android:name="${p}" />`).join('\n');
x = x.replace(/(\s*)<application/, `\n${add}\n    <uses-feature android:name="android.hardware.location.gps" android:required="false" />$1<application`);
writeFileSync(f, x);

// version shown in Android settings: 1
const g = 'android/app/build.gradle';
let b = readFileSync(g, 'utf8');
b = b.replace(/versionName "[^"]*"/, 'versionName "1"');
writeFileSync(g, b);
console.log('patched manifest + version');
