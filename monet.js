// Monetizacion de Atlas Merge: anuncios con premio, intersticial con limites y compra unica "Quitar anuncios".
// En el navegador (PWA) no hay anuncios ni compras: los premios se dan directo y el boton de compra no aparece.
// En Android usa AdMob (@capacitor-community/admob) y Play Billing (@capgo/native-purchases).
(function () {
  const CFG = Object.assign({
    // IDs de PRUEBA de Google. Reemplazar por los reales de AdMob antes de publicar (ver monet-config.js).
    rewardedId: 'ca-app-pub-3940256099942544/5224354917',
    interstitialId: 'ca-app-pub-3940256099942544/1033173712',
    removeAdsSku: 'remove_ads',
    interstitialEveryMs: 8 * 60 * 1000,   // como maximo 1 intersticial cada 8 minutos
    graceMs: 20 * 60 * 1000,              // sin intersticiales durante los primeros 20 minutos jugados
  }, window.MONET_CONFIG || {});

  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };
  const cap = window.Capacitor;
  const native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const P = (cap && cap.Plugins) || {};
  const AdMob = native ? P.AdMob : null;
  const Buy = native ? P.NativePurchases : null;

  let premium = LS('atlas-merge-premium') === '1';
  if (!LS('atlas-merge-first')) LS('atlas-merge-first', String(Date.now()));
  let ready = null, pend = null, lastInter = +LS('atlas-merge-ad-last') || 0;
  // Diagnostico: ultimo motivo por el que fallo un anuncio o una compra.
  const diag = { ad: '', buy: '', billing: '', plugins: (AdMob ? 'AdMob' : 'sin-AdMob') + '/' + (Buy ? 'Billing' : 'sin-Billing') };
  const why = e => {
    if (!e) return 'desconocido';
    const c = e.code || e.errorCode || (e.error && (e.error.code || e.error.errorCode));
    const m = e.message || e.errorMessage || (e.error && e.error.message) || String(e);
    return [c, m].filter(x => x || x === 0).join(': ').slice(0, 90) || 'desconocido';
  };
  const listeners = [];
  const onChange = () => listeners.forEach(f => { try { f(); } catch (e) {} });

  function setPremium(v) { premium = !!v; LS('atlas-merge-premium', premium ? '1' : '0'); onChange(); }

  function finishAd() { if (pend) { const p = pend; pend = null; p.res(!!p.got); } }

  function init() {
    if (ready) return ready;
    if (!AdMob) return (ready = Promise.resolve(false));
    ready = (async () => {
      try {
        await AdMob.initialize({ initializeForTesting: false, tagForUnderAgeOfConsent: false, maxAdContentRating: 'General' });
        // Consentimiento (UMP): solo se muestra donde la ley lo exige (por ejemplo, Espacio Economico Europeo).
        try {
          const info = await AdMob.requestConsentInfo();
          if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') await AdMob.showConsentForm();
        } catch (e) { /* sin consentimiento disponible: seguimos */ }
        AdMob.addListener('onRewardedVideoAdReward', () => { if (pend) pend.got = true; });
        AdMob.addListener('onRewardedVideoAdDismissed', finishAd);
        AdMob.addListener('onRewardedVideoAdFailedToShow', e => { diag.ad = 'show ' + why(e); finishAd(); });
        AdMob.addListener('onRewardedVideoAdFailedToLoad', e => { diag.ad = 'load ' + why(e); finishAd(); });
        return true;
      } catch (e) { diag.ad = 'init ' + why(e); return false; }
    })();
    return ready;
  }

  // Muestra un anuncio con premio. Devuelve una promesa con true si el jugador gano el premio.
  function rewarded() {
    if (premium || !native) return Promise.resolve(true);   // premium: premio directo; web: sin anuncios
    if (pend) return Promise.resolve(false);
    return init().then(ok => {
      if (!ok || !AdMob) { if (!diag.ad) diag.ad = AdMob ? 'init fallo' : 'plugin AdMob ausente'; return false; }
      return new Promise(res => {
        pend = { res, got: false };
        diag.ad = '';
        AdMob.prepareRewardVideoAd({ adId: CFG.rewardedId })
          .then(() => AdMob.showRewardVideoAd())
          .catch(e => { diag.ad = 'prepare ' + why(e); finishAd(); });
      });
    });
  }

  // Intersticial en pausas naturales, con tope de frecuencia. No hace nada si es premium o no es Android.
  function maybeInterstitial() {
    if (premium || !native) return Promise.resolve(false);
    const now = Date.now();
    if (now - (+LS('atlas-merge-first') || now) < CFG.graceMs) return Promise.resolve(false);
    if (now - lastInter < CFG.interstitialEveryMs) return Promise.resolve(false);
    return init().then(ok => {
      if (!ok || !AdMob) return false;
      return AdMob.prepareInterstitial({ adId: CFG.interstitialId })
        .then(() => AdMob.showInterstitial())
        .then(() => { lastInter = Date.now(); LS('atlas-merge-ad-last', String(lastInter)); return true; })
        .catch(() => false);
    });
  }

  const owns = r => { try { return JSON.stringify(r || {}).indexOf(CFG.removeAdsSku) >= 0; } catch (e) { return false; } };

  function price() {
    if (!Buy) { diag.buy = 'plugin Billing ausente'; return Promise.resolve(''); }
    // Dejamos registrado si la tienda ni siquiera esta disponible en este dispositivo/instalacion.
    if (Buy.isBillingSupported) Buy.isBillingSupported().then(r => { diag.billing = (r && r.isBillingSupported) ? 'si' : 'no'; }).catch(e => { diag.billing = 'error ' + why(e); });
    return Buy.getProduct({ productIdentifier: CFG.removeAdsSku, productType: 'inapp' })
      .then(r => {
        const p = r && r.product && (r.product.priceString || r.product.price);
        if (!p) diag.buy = 'producto sin precio';
        else diag.buy = '';
        return p ? String(p) : '';
      })
      .catch(e => { diag.buy = 'getProduct ' + why(e); return ''; });
  }

  function buy() {
    if (!Buy) return Promise.resolve(false);
    return Buy.purchaseProduct({ productIdentifier: CFG.removeAdsSku, productType: 'inapp', quantity: 1 })
      .then(() => { diag.buy = ''; setPremium(true); return true; })
      .catch(e => { diag.buy = 'purchase ' + why(e); return false; });
  }

  // Recupera compras anteriores (reinstalacion o dispositivo nuevo). No quita el premium si la consulta falla.
  function restore() {
    if (!Buy) return Promise.resolve(false);
    const q = Buy.getPurchases ? Buy.getPurchases({ productType: 'inapp' }) : Promise.resolve(null);
    return q.then(r => { if (owns(r)) { setPremium(true); return true; } return false; }).catch(() => false);
  }

  if (native) { init(); restore(); }

  // Texto corto con el motivo real del ultimo fallo, para poder diagnosticar desde el celular.
  function diagText() {
    return [
      'plugins ' + diag.plugins,
      diag.billing ? 'tienda ' + diag.billing : '',
      diag.ad ? 'anuncio ' + diag.ad : '',
      diag.buy ? 'compra ' + diag.buy : '',
    ].filter(x => x).join(' | ');
  }

  window.Monet = {
    native, init, rewarded, maybeInterstitial, price, buy, restore, diagText,
    get adError() { return diag.ad; },
    get buyError() { return diag.buy; },
    get premium() { return premium; },
    onChange: f => listeners.push(f),
  };
})();
