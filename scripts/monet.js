// Prepara AdMob y Play Billing en el proyecto Android generado por "cap add android".
// - Agrega el ID de aplicacion de AdMob al AndroidManifest (obligatorio: sin el, la app se cierra al iniciar).
// - Usa el ID de PRUEBA de Google si no se define la variable ADMOB_APP_ID (variable de Actions o entorno).
const fs = require('fs');
const TEST_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
const appId = (process.env.ADMOB_APP_ID || '').trim() || TEST_APP_ID;
const m = 'android/app/src/main/AndroidManifest.xml';
let a = fs.readFileSync(m, 'utf8');
if (!a.includes('com.google.android.gms.ads.APPLICATION_ID')) {
  a = a.replace('</application>', `    <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${appId}" />\n    </application>`);
}
if (!a.includes('com.google.android.gms.permission.AD_ID')) {
  a = a.replace('</manifest>', '    <uses-permission android:name="com.google.android.gms.permission.AD_ID" />\n</manifest>');
}
if (!a.includes('com.android.vending.BILLING')) {
  a = a.replace('</manifest>', '    <uses-permission android:name="com.android.vending.BILLING" />\n</manifest>');
}
fs.writeFileSync(m, a);
console.log('AdMob listo (' + (appId === TEST_APP_ID ? 'ID de PRUEBA' : 'ID real') + ')');
