// Anade Google Play Games Services al proyecto Android generado por "cap add android".
const fs = require('fs');
const path = require('path');
const APP_ID = '648286494830';
const pkg = 'app.atlasmerge.juego';
const javaDir = path.join('android/app/src/main/java', ...pkg.split('.'));
fs.mkdirSync(javaDir, { recursive: true });
fs.copyFileSync('native/PlayGamesPlugin.java', path.join(javaDir, 'PlayGamesPlugin.java'));
fs.copyFileSync('native/MainActivity.java', path.join(javaDir, 'MainActivity.java'));
fs.copyFileSync('native/AtlasDevice.java', path.join(javaDir, 'AtlasDevice.java'));
// dependencia
const g = 'android/app/build.gradle';
let b = fs.readFileSync(g, 'utf8');
if (!b.includes('play-services-games-v2')) {
  b = b.replace(/dependencies\s*\{/, 'dependencies {\n    implementation "com.google.android.gms:play-services-games-v2:20.1.2"');
  fs.writeFileSync(g, b);
}
// APP_ID en strings.xml y manifest
const s = 'android/app/src/main/res/values/strings.xml';
let x = fs.readFileSync(s, 'utf8');
if (!x.includes('"app_id"')) { x = x.replace('</resources>', `    <string name="app_id" translatable="false">${APP_ID}</string>\n</resources>`); fs.writeFileSync(s, x); }
const m = 'android/app/src/main/AndroidManifest.xml';
let a = fs.readFileSync(m, 'utf8');
if (!a.includes('games.APP_ID')) {
  a = a.replace('</application>', '    <meta-data android:name="com.google.android.gms.games.APP_ID" android:value="@string/app_id" />\n    </application>');
  fs.writeFileSync(m, a);
}
if (process.env.ATLAS_TV_RELEASE === '1') {
  const res = 'android/app/src/main/res/drawable-nodpi';
  fs.mkdirSync(res, { recursive: true });
  fs.copyFileSync('native/atlas_tv_banner.png', path.join(res, 'atlas_tv_banner.png'));
  let tv = fs.readFileSync(m, 'utf8');
  if (!tv.includes('android.software.leanback')) {
    tv = tv.replace(/<application(?=\s)/, '<application android:banner="@drawable/atlas_tv_banner" android:isGame="true"');
    tv = tv.replace('</activity>', '    <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LEANBACK_LAUNCHER"/></intent-filter>\n        </activity>');
    tv = tv.replace('</manifest>', '    <uses-feature android:name="android.software.leanback" android:required="false"/>\n    <uses-feature android:name="android.hardware.touchscreen" android:required="false"/>\n</manifest>');
    fs.writeFileSync(m, tv);
  }
}
console.log('Play Games Services anadido');
