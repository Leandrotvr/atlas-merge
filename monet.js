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
  // Si la detección nativa falla, no activar SDKs comerciales en un dispositivo desconocido.
  let television = false;
  const preset = native && P.AtlasDevice?.info
    ? P.AtlasDevice.info().then(info => { television = info.television !== false; }, () => { television = true; })
    : Promise.resolve();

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

  function setPremium(v) {
    if (premium === v) return;
    premium = v;
    LS('atlas-merge-premium', v ? '1' : '0');
    onChange();
  }

  function finishAd() { if (pend) { const p = pend; pend = null; p.res(!!p.got); } }

  function init() {
    if (ready) return ready;
    if (!AdMob) return (ready = Promise.resolve(false));
    ready = (async () => {
      try {
        await preset;
        if (television) return false;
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
      if (television) return false;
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

  // Serializamos el acceso al plugin: el precio, la restauración y la compra
  // pueden solicitarse a la vez al abrir el menú o al volver desde Google Play.
  let billingQueue = Promise.resolve();
  let priceRequest = null, buying = null, restoring = null;
  function billing(task) {
    const result = billingQueue.then(() => preset).then(() => television ? false : task());
    billingQueue = result.catch(() => {});
    return result;
  }

  const purchasedRemoveAds = purchase =>
    !!purchase && purchase.productIdentifier === CFG.removeAdsSku &&
    ['1', 'PURCHASED'].includes(String(purchase.purchaseState));

  async function confirmPurchase(purchase) {
    if (!purchasedRemoveAds(purchase)) {
      throw new Error('La compra de quitar anuncios no está completada');
    }
    if (purchase.isAcknowledged === true) return;
    if (!purchase.purchaseToken || !Buy.acknowledgePurchase) {
      throw new Error('Google Play no confirmó la compra');
    }
    // El plugin puede devolver una compra válida aunque su intento automático
    // de confirmación haya fallado. Reintentamos antes de habilitar el beneficio.
    await Buy.acknowledgePurchase({ purchaseToken: purchase.purchaseToken });
  }

  function price() {
    if (television) return Promise.resolve('');
    if (!Buy) { diag.buy = 'plugin Billing ausente'; return Promise.resolve(''); }
    if (priceRequest) return priceRequest;
    priceRequest = billing(async () => {
      if (Buy.isBillingSupported) {
        try {
          const r = await Buy.isBillingSupported();
          diag.billing = (r && r.isBillingSupported) ? 'si' : 'no';
        } catch (e) { diag.billing = 'error ' + why(e); }
      }
      try {
        const r = await Buy.getProduct({ productIdentifier: CFG.removeAdsSku, productType: 'inapp' });
        const p = r && r.product && (r.product.priceString || r.product.price);
        if (!p && !diag.buy) diag.buy = 'producto sin precio';
        return p ? String(p) : '';
      } catch (e) {
        if (!diag.buy) diag.buy = 'getProduct ' + why(e);
        return '';
      }
    }).finally(() => { priceRequest = null; });
    return priceRequest;
  }

  async function syncPurchase() {
    const result = await Buy.getPurchases({ productType: 'inapp' });
    if (!result || !Array.isArray(result.purchases)) throw new Error('Respuesta de compras inválida');
    const matches = result.purchases.filter(purchasedRemoveAds);
    const purchase = matches.find(p => p.isAcknowledged === true) || matches[0];
    if (purchase) await confirmPurchase(purchase);
    // Solo una respuesta exitosa de Play sin compra activa invalida el caché.
    setPremium(!!purchase);
    if (purchase) diag.buy = '';
    return !!purchase;
  }

  function buy() {
    if (!Buy) return Promise.resolve(false);
    if (buying) return buying;
    buying = billing(async () => {
      if (premium) return true;
      try {
        const purchase = await Buy.purchaseProduct({
          productIdentifier: CFG.removeAdsSku, productType: 'inapp', quantity: 1,
          isConsumable: false, autoAcknowledgePurchases: true,
        });
        await confirmPurchase(purchase);
        diag.buy = '';
        setPremium(true);
        return true;
      } catch (e) {
        diag.buy = 'purchase ' + why(e);
        if (e && e.code === 'ITEM_ALREADY_OWNED' && Buy.getPurchases) {
          try { return await syncPurchase(); }
          catch (error) { diag.buy = 'restore ' + why(error); }
        }
        return false;
      }
    }).finally(() => { buying = null; });
    return buying;
  }

  // También recupera pagos que se completaron mientras la app estaba cerrada.
  function restore() {
    if (!Buy || !Buy.getPurchases) return Promise.resolve(false);
    if (restoring) return restoring;
    restoring = billing(syncPurchase).catch(e => {
      diag.buy = 'restore ' + why(e);
      return false;
    }).finally(() => { restoring = null; });
    return restoring;
  }

  if (native) {
    preset.then(() => { onChange(); init(); });
    restore();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) restore();
    });
  }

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
    get television() { return television; },
    onChange: f => listeners.push(f),
  };
})();
