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
        AdMob.addListener('onRewardedVideoAdFailedToShow', finishAd);
        AdMob.addListener('onRewardedVideoAdFailedToLoad', finishAd);
        return true;
      } catch (e) { return false; }
    })();
    return ready;
  }

  // Muestra un anuncio con premio. Devuelve una promesa con true si el jugador gano el premio.
  function rewarded() {
    if (premium || !native) return Promise.resolve(true);   // premium: premio directo; web: sin anuncios
    if (pend) return Promise.resolve(false);
    return init().then(ok => {
      if (!ok || !AdMob) return false;
      return new Promise(res => {
        pend = { res, got: false };
        AdMob.prepareRewardVideoAd({ adId: CFG.rewardedId })
          .then(() => AdMob.showRewardVideoAd())
          .catch(() => finishAd());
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
    if (!Buy) return Promise.resolve('');
    return Buy.getProduct({ productIdentifier: CFG.removeAdsSku, productType: 'inapp' })
      .then(r => (r && r.product && (r.product.priceString || r.product.price)) ? String(r.product.priceString || r.product.price) : '')
      .catch(() => '');
  }

  function buy() {
    if (!Buy) return Promise.resolve(false);
    return Buy.purchaseProduct({ productIdentifier: CFG.removeAdsSku, productType: 'inapp', quantity: 1 })
      .then(() => { setPremium(true); return true; })
      .catch(() => false);
  }

  // Recupera compras anteriores (reinstalacion o dispositivo nuevo). No quita el premium si la consulta falla.
  function restore() {
    if (!Buy) return Promise.resolve(false);
    const q = Buy.getPurchases ? Buy.getPurchases({ productType: 'inapp' }) : Promise.resolve(null);
    return q.then(r => { if (owns(r)) { setPremium(true); return true; } return false; }).catch(() => false);
  }

  if (native) { init(); restore(); }

  window.Monet = {
    native, init, rewarded, maybeInterstitial, price, buy, restore,
    get premium() { return premium; },
    onChange: f => listeners.push(f),
  };
})();
