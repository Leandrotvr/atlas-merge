// Prepara AdMob y Play Billing en el proyecto Android generado por "cap add android".
// - Agrega el ID de aplicacion de AdMob al AndroidManifest (obligatorio: sin el, la app se cierra al iniciar).
// - El ID de app TIENE que ser del mismo editor que los bloques de anuncios de monet-config.js.
//   Si no coinciden, AdMob no entrega ningun anuncio (siempre "no fill").
const fs = require('fs');

const DEFAULT_APP_ID = 'ca-app-pub-1947832569619570~2998800362';

// Editor (publisher) que usan los bloques de anuncios configurados en el juego.
function publisherDeLosBloques() {
  try {
    const cfg = fs.readFileSync('monet-config.js', 'utf8');
    const m = cfg.match(/ca-app-pub-(\d+)\//);
    return m ? m[1] : null;
  } catch (e) { return null; }
}

const publisher = publisherDeLosBloques();
const env = (process.env.ADMOB_APP_ID || '').trim();
let appId = DEFAULT_APP_ID;

if (env) {
  const m = env.match(/^ca-app-pub-(\d+)~\d+$/);
  if (!m) {
    console.log('AVISO: ADMOB_APP_ID no tiene formato de ID de app (ca-app-pub-XXXX~YYYY). Se ignora.');
  } else if (publisher && m[1] !== publisher) {
    console.log('AVISO: ADMOB_APP_ID es del editor ' + m[1] + ' y los bloques son del editor ' + publisher +
                '. No coinciden, asi que no habria anuncios. Se ignora y se usa ' + DEFAULT_APP_ID + '.');
  } else {
    appId = env;
  }
}

if (publisher && appId.indexOf('ca-app-pub-' + publisher + '~') !== 0) {
  throw new Error('El ID de app de AdMob (' + appId + ') no es del mismo editor que los bloques de anuncios (' + publisher + ').');
}

const m = 'android/app/src/main/AndroidManifest.xml';
let a = fs.readFileSync(m, 'utf8');
if (!a.includes('com.google.android.gms.ads.APPLICATION_ID')) {
  a = a.replace('</application>', `    <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${appId}" />\n    </application>`);
}
if (process.env.ATLAS_TV_RELEASE === '1' && !a.includes('com.google.android.gms.ads.DELAY_APP_MEASUREMENT_INIT')) {
  a = a.replace('</application>', '    <meta-data android:name="com.google.android.gms.ads.DELAY_APP_MEASUREMENT_INIT" android:value="true" />\n    </application>');
}
if (!a.includes('com.google.android.gms.permission.AD_ID')) {
  a = a.replace('</manifest>', '    <uses-permission android:name="com.google.android.gms.permission.AD_ID" />\n</manifest>');
}
if (!a.includes('com.android.vending.BILLING')) {
  a = a.replace('</manifest>', '    <uses-permission android:name="com.android.vending.BILLING" />\n</manifest>');
}
fs.writeFileSync(m, a);
console.log('AdMob listo: ID de app ' + appId + ' (editor de los bloques: ' + (publisher || 'desconocido') + ')');
