// Prepara AdMob y Play Billing en el proyecto Android generado por "cap add android".
// - Agrega el ID de aplicacion de AdMob al AndroidManifest (obligatorio: sin el, la app se cierra al iniciar).
// - Usa el ID real de la app en AdMob; se puede pisar con la variable ADMOB_APP_ID (variable de Actions o entorno).
const fs = require('fs');
const DEFAULT_APP_ID = 'ca-app-pub-1947832569619570~2998800362';
const appId = (process.env.ADMOB_APP_ID || '').trim() || DEFAULT_APP_ID;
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
console.log('AdMob listo (' + (appId.startsWith('ca-app-pub-3940256099942544') ? 'ID de PRUEBA' : 'ID real') + ')');
