const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../monet.js'), 'utf8');
const valid = {
  productIdentifier: 'remove_ads',
  purchaseState: '1',
  isAcknowledged: true,
  purchaseToken: 'test-token',
};
function start(overrides = {}, { cached = false, native = true } = {}) {
  const events = new Map();
  const local = new Map(cached ? [['atlas-merge-premium', '1']] : []);
  const calls = [];
  const buy = {
    getPurchases: async () => ({ purchases: [] }),
    purchaseProduct: async () => valid,
    acknowledgePurchase: async () => {},
    getProduct: async () => ({ product: { priceString: '$100' } }),
    ...overrides,
  };
  const plugins = Object.fromEntries(Object.entries(buy).map(([name, fn]) =>
    [name, (...args) => { calls.push([name, ...args]); return fn(...args); }]
  ));
  const window = { Capacitor: { isNativePlatform: () => native, Plugins: { NativePurchases: plugins } } };
  const document = { hidden: false, addEventListener: (name, fn) => events.set(name, fn) };
  const localStorage = { getItem: k => local.get(k) ?? null, setItem: (k, v) => local.set(k, v) };
  vm.runInNewContext(source, { window, document, localStorage });
  return { monet: window.Monet, events, local, calls };
}

test('confirms an unacknowledged completed purchase before granting premium', async () => {
  let finish;
  let started;
  const startedAck = new Promise(resolve => { started = resolve; });
  const h = start({
    purchaseProduct: async () => ({ ...valid, isAcknowledged: false }),
    acknowledgePurchase: () => new Promise(resolve => { finish = resolve; started(); }),
  });
  const buying = h.monet.buy();
  await startedAck;
  assert.equal(h.monet.premium, false);
  finish();
  assert.equal(await buying, true);
  assert.equal(h.monet.premium, true);
  assert.equal(h.calls.find(([name]) => name === 'acknowledgePurchase')[1].purchaseToken, valid.purchaseToken);
  const options = h.calls.find(([name]) => name === 'purchaseProduct')[1];
  assert.equal(options.isConsumable, false);
});

test('does not grant premium when acknowledgement is rejected', async () => {
  const h = start({
    purchaseProduct: async () => ({ ...valid, isAcknowledged: false }),
    acknowledgePurchase: async () => { throw new Error('network down'); },
  });
  assert.equal(await h.monet.buy(), false);
  assert.equal(h.monet.premium, false);
  assert.match(h.monet.buyError, /network down/);
});

test('does not grant premium for pending purchases or adjacent SKUs', async () => {
  for (const purchase of [{ ...valid, purchaseState: '2' }, { ...valid, productIdentifier: 'remove_ads_trial' }]) {
    const h = start({ getPurchases: async () => ({ purchases: [purchase] }), purchaseProduct: async () => purchase });
    assert.equal(await h.monet.restore(), false);
    assert.equal(await h.monet.buy(), false);
    assert.equal(h.monet.premium, false);
    assert.equal(h.calls.some(([name]) => name === 'acknowledgePurchase'), false);
  }
});

test('recovers a completed payment when returning to the app', async () => {
  let purchases = [{ ...valid, purchaseState: '2', isAcknowledged: false }];
  const h = start({ getPurchases: async () => ({ purchases }) });
  assert.equal(await h.monet.restore(), false);
  purchases = [{ ...valid, isAcknowledged: false }];
  h.events.get('visibilitychange')();
  assert.equal(await h.monet.restore(), true);
  assert.equal(h.monet.premium, true);
  assert.equal(h.calls.filter(([name]) => name === 'acknowledgePurchase').length, 1);
});

test('preserves cached entitlement offline but clears it after a successful empty query', async () => {
  let offline = true;
  const h = start({
    getPurchases: async () => { if (offline) throw new Error('offline'); return { purchases: [] }; },
  }, { cached: true });
  assert.equal(await h.monet.restore(), false);
  assert.equal(h.monet.premium, true);
  offline = false;
  assert.equal(await h.monet.restore(), false);
  assert.equal(h.monet.premium, false);
  assert.equal(h.local.get('atlas-merge-premium'), '0');
});

test('rejects malformed purchase history without clearing cached entitlement', async () => {
  const h = start({ getPurchases: async () => ({}) }, { cached: true });
  assert.equal(await h.monet.restore(), false);
  assert.equal(h.monet.premium, true);
});

test('recovers an already-owned purchase without charging again', async () => {
  let secondQuery = false;
  const h = start({
    getPurchases: async () => ({ purchases: secondQuery ? [valid] : [] }),
    purchaseProduct: async () => {
      secondQuery = true;
      throw Object.assign(new Error('Already owned'), { code: 'ITEM_ALREADY_OWNED' });
    },
  });
  await h.monet.restore();
  assert.equal(await h.monet.buy(), true);
  assert.equal(h.monet.premium, true);
  assert.equal(h.calls.filter(([name]) => name === 'purchaseProduct').length, 1);
  assert.equal(h.calls.filter(([name]) => name === 'acknowledgePurchase').length, 0);
});

test('serializes price, restore and purchase and deduplicates double taps', async () => {
  let finish;
  let started;
  const startedPrice = new Promise(resolve => { started = resolve; });
  const h = start({ getProduct: () => new Promise(resolve => { finish = resolve; started(); }) });
  const price = h.monet.price();
  const purchase = h.monet.buy();
  assert.equal(h.monet.buy(), purchase);
  await startedPrice;
  assert.deepEqual(h.calls.map(([name]) => name), ['getPurchases', 'getProduct']);
  finish({ product: { priceString: '$100' } });
  assert.equal(await price, '$100');
  assert.equal(await purchase, true);
  assert.deepEqual(h.calls.map(([name]) => name), ['getPurchases', 'getProduct', 'purchaseProduct']);
});

test('does not call native billing from the web app', async () => {
  const h = start({}, { native: false });
  assert.equal(await h.monet.buy(), false);
  assert.equal(await h.monet.rewarded(), true);
  assert.deepEqual(h.calls, []);
});
