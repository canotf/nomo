// 本地中台上报客户端
// outbox 存在 chrome.storage.local，后台尝试批量 POST 到本机 127.0.0.1:17890
// 中台没开时事件留在队列里，下次定时器/轮询再补发，不阻塞原有平台轮询
const DEFAULT_HUB_URL = 'http://127.0.0.1:17890';
const OUTBOX_KEY = 'hubOutbox';
const STATE_KEY = 'hubState';
const MAX_OUTBOX = 300;
const MAX_BATCH = 50;
const MAX_BATCHES = 5;
const FLUSH_TIMEOUT_MS = 4000;
const CMD_TIMEOUT_MS = 5000;

/* 所有 outbox 读写串行化，避免聊天/售后/评价三个轮询同时改 storage 互相覆盖 */
let chain = Promise.resolve();
function serial(fn) {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
}

function newId() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch (e) {
    /* ignore */
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function extVersion() {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) {
      return chrome.runtime.getManifest().version;
    }
  } catch (e) {
    /* ignore */
  }
  return '';
}

async function hubConfig() {
  let st = {};
  try {
    st = await chrome.storage.local.get('hubConfig');
  } catch (e) {
    /* ignore */
  }
  const c = (st && st.hubConfig) || {};
  return {
    url: String(c.url || DEFAULT_HUB_URL).replace(/\/+$/, ''),
    token: String(c.token || ''),
    enabled: c.enabled !== false,
  };
}

function hubHeaders(cfg) {
  const headers = { 'content-type': 'application/json' };
  if (cfg.token) headers['x-nomo-token'] = cfg.token;
  return headers;
}

async function getOutbox() {
  const st = await chrome.storage.local.get(OUTBOX_KEY);
  return Array.isArray(st[OUTBOX_KEY]) ? st[OUTBOX_KEY] : [];
}

async function setHubState(state) {
  try {
    await chrome.storage.local.set({
      [STATE_KEY]: { at: Date.now(), ok: !!state.ok, error: state.error || '', pending: Number(state.pending) || 0 },
    });
  } catch (e) {
    /* ignore */
  }
}

function normalizeEvent(p, item) {
  const sellerId = String((p && p.sellerId) || '');
  const now = Date.now();
  return {
    id: String((item && item.id) || newId()),
    app: 'nomo',
    shopKey: `tt:${sellerId}`,
    sellerId,
    shop: {
      sellerId,
      shopName: String((p && p.shopName) || ''),
      region: String((p && p.region) || ''),
      profileLabel: String((p && p.profileLabel) || ''),
      shopCode: String((p && p.shopCode) || ''),
      adsAccountId: String((p && p.adsAccountId) || ''),
      adsSource: String((p && p.adsSource) || ''),
      bcId: String((p && (p.bcId || p.bc_id)) || ''),
      managed: !!(p && (p.managed || p.gmvMode === 'agency')),
      version: extVersion(),
      profile: {
        shopCode: String((p && p.shopCode) || ''),
        adsAccountId: String((p && p.adsAccountId) || ''),
        adsSource: String((p && p.adsSource) || ''),
        bcId: String((p && (p.bcId || p.bc_id)) || ''),
        managed: !!(p && (p.managed || p.gmvMode === 'agency')),
      },
    },
    type: String((item && item.type) || ''),
    ts: Number((item && item.ts) || now),
    schema: 1,
    payload: item && item.payload !== undefined ? item.payload : null,
    metrics: item && item.metrics && typeof item.metrics === 'object' ? item.metrics : undefined,
  };
}

async function enqueueUnlocked(p, items) {
  const cur = await getOutbox();
  const byId = new Map();
  const order = [];
  for (const e of cur) {
    if (!e || !e.id) continue;
    if (!byId.has(e.id)) order.push(e.id);
    byId.set(e.id, e);
  }
  for (const item of items) {
    const ev = normalizeEvent(p, item);
    if (!byId.has(ev.id)) order.push(ev.id);
    byId.set(ev.id, ev);
  }
  let list = order.map((id) => byId.get(id));
  if (list.length > MAX_OUTBOX) list = list.slice(-MAX_OUTBOX);
  await chrome.storage.local.set({ [OUTBOX_KEY]: list });
}

async function flushUnlocked() {
  const cfg = await hubConfig();
  if (!cfg.enabled) return { ok: false, error: 'DISABLED' };

  let sent = 0;
  let lastServer = null;
  let error = '';

  for (let round = 0; round < MAX_BATCHES; round++) {
    const cur = await getOutbox();
    if (!cur.length) break;
    const batch = cur.slice(0, MAX_BATCH);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FLUSH_TIMEOUT_MS);
    let resp = null;
    try {
      const r = await fetch(`${cfg.url}/api/ingest`, {
        method: 'POST',
        headers: hubHeaders(cfg),
        body: JSON.stringify({ app: 'nomo', events: batch }),
        signal: ctrl.signal,
      });
      const text = await r.text();
      let j = null;
      try {
        j = JSON.parse(text);
      } catch (e) {
        /* ignore */
      }
      if (!r.ok) throw new Error(`HTTP_${r.status}${j && j.error ? ':' + j.error : ''}`);
      resp = j || {};
    } catch (e) {
      error = String((e && e.message) || e);
      break;
    } finally {
      clearTimeout(timer);
    }

    const ids = new Set(batch.map((e) => e.id));
    const now = await getOutbox();
    const rest = now.filter((e) => !ids.has(e.id));
    await chrome.storage.local.set({ [OUTBOX_KEY]: rest });
    sent += batch.length;
    lastServer = resp;
    if (batch.length < MAX_BATCH) break;
  }

  const pending = (await getOutbox()).length;
  await setHubState({ ok: !error, error, pending });
  return {
    ok: !error,
    sent,
    pending,
    error: error || undefined,
    server: lastServer || undefined,
  };
}

export function flushHub() {
  return serial(() => flushUnlocked());
}

export function pushToHub(p, items) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  if (!Array.isArray(items) || !items.length) return Promise.resolve({ ok: true, sent: 0 });
  return serial(async () => {
    const cfg = await hubConfig();
    if (!cfg.enabled) return { ok: false, error: 'DISABLED' };
    await enqueueUnlocked(p, items);
    return flushUnlocked();
  });
}

export async function getHubStatus() {
  const st = await chrome.storage.local.get([STATE_KEY, OUTBOX_KEY]);
  return {
    state: st[STATE_KEY] || null,
    pending: Array.isArray(st[OUTBOX_KEY]) ? st[OUTBOX_KEY].length : 0,
  };
}

/* ---------------- 中台指令（下行） ---------------- */

export async function pollHubCommands(shopKey) {
  if (!shopKey) return [];
  const cfg = await hubConfig();
  if (!cfg.enabled) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CMD_TIMEOUT_MS);
  try {
    const headers = {};
    if (cfg.token) headers['x-nomo-token'] = cfg.token;
    const r = await fetch(
      `${cfg.url}/api/commands/poll?shopKey=${encodeURIComponent(shopKey)}&limit=20`,
      { headers, signal: ctrl.signal, cache: 'no-store' }
    );
    if (!r.ok) return [];
    const j = await r.json();
    return j && Array.isArray(j.commands) ? j.commands : [];
  } catch (e) {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function reportHubCommand(id, ok, result, error) {
  if (!id) return { ok: false };
  const cfg = await hubConfig();
  if (!cfg.url) return { ok: false, error: 'NO_HUB' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CMD_TIMEOUT_MS);
  try {
    const r = await fetch(`${cfg.url}/api/commands/result`, {
      method: 'POST',
      headers: hubHeaders(cfg),
      body: JSON.stringify({ id, ok: !!ok, result: result === undefined ? null : result, error: error || '' }),
      signal: ctrl.signal,
    });
    return await r.json().catch(() => ({ ok: r.ok }));
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- 具体快照 ---------------- */

export function pushShopRegister(p) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  return pushToHub(p, [
    {
      id: `shop:tt:${p.sellerId}`,
      type: 'shop.register',
      ts: Date.now(),
      payload: {
        shopName: p.shopName || '',
        region: p.region || '',
        shopCode: p.shopCode || '',
        adsAccountId: p.adsAccountId || '',
        adsSource: p.adsSource || '',
        bcId: p.bcId || p.bc_id || '',
        managed: !!(p.managed || p.gmvMode === 'agency'),
        version: extVersion(),
      },
    },
  ]);
}

export function pushChatSnapshot(p, total, rows) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  const now = Date.now();
  const n = Number(total) || 0;
  return pushToHub(p, [
    {
      id: `chat:tt:${p.sellerId}:${Math.floor(now / 60000)}`,
      type: 'chat.snapshot',
      ts: now,
      payload: { total: n, rows: (rows || []).slice(0, 50) },
      metrics: { 'chat.unread': n },
    },
  ]);
}

export function pushReturnsSnapshot(p, counts) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  const now = Date.now();
  const c = Number.isFinite(Number(counts)) ? { merchant: counts } : counts || {};
  const merchant = Number(c.merchant) || 0;
  const platform = Number(c.platform) || 0;
  const unread = Number(c.unread) || 0;
  return pushToHub(p, [
    {
      id: c.eventId || `returns:tt:${p.sellerId}:${Math.floor(now / 180000)}`,
      type: 'returns.snapshot',
      ts: now,
      payload: {
        merchant,
        platform,
        unread,
        merchantUnread: Number(c.merchantUnread) || 0,
        platformUnread: Number(c.platformUnread) || 0,
        merchantIds: (c.merchantIds || []).slice(0, 80),
        platformIds: (c.platformIds || []).slice(0, 80),
        at: now,
      },
      metrics: {
        'returns.merchant': merchant,
        'returns.platform': platform,
        'returns.unread': unread,
      },
    },
  ]);
}

export function pushRatingsSnapshot(p, data) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  const now = Date.now();
  const obj = data && typeof data === 'object' ? data : { count: data, items: [] };
  const n = Number(obj.count) || 0;
  const items = (Array.isArray(obj.items) ? obj.items : []).slice(0, 20).map((x) => ({
    id: String(x.id || ''),
    star: Number(x.star) || 0,
    product: String(x.product || ''),
    sku: String(x.sku || ''),
    text: String(x.text || ''),
    user: String(x.user || ''),
    orderId: String(x.orderId || ''),
    productImg: String(x.productImg || ''),
    hasImgs: !!x.hasImgs,
    reviewTime: Number(x.reviewTime) || 0,
    images: Array.isArray(x.images) ? x.images.slice(0, 3) : [],
    orderTotal: String(x.orderTotal || ''),
  }));
  return pushToHub(p, [
    {
      id: `ratings:tt:${p.sellerId}:${Math.floor(now / 300000)}`,
      type: 'ratings.snapshot',
      ts: now,
      payload: { count: n, items, at: now },
      metrics: { 'ratings.unreplied': n },
    },
  ]);
}

function trimOrders(o) {
  if (!o || typeof o !== 'object') return null;
  return {
    ok: !!o.ok,
    error: o.error || '',
    source: o.source || '',
    currency: o.currency || '',
    site: o.site || '',
    total: Number(o.total) || 0,
    today: o.today || { count: 0, gmv: 0 },
    yesterday: o.yesterday || { count: 0, gmv: 0 },
    hourly: Array.isArray(o.hourly) ? o.hourly.slice(0, 24) : [],
    topProducts: Array.isArray(o.topProducts) ? o.topProducts.slice(0, 8) : [],
    status: Array.isArray(o.status) ? o.status.slice(0, 12) : [],
    cancelled: o.cancelled || null,
    failures: Array.isArray(o.failures) ? o.failures.slice(0, 5) : [],
    shopFiltered: !!o.shopFiltered,
  };
}

export function pushDashboardSnapshot(p, data) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  const now = Date.now();
  const metrics = {};

  const ads = data && data.ads;
  if (ads && !ads.error) {
    for (const k of ['cost', 'orders', 'revenue', 'roi', 'cpo']) {
      const v = Number(ads[k]);
      if (Number.isFinite(v)) metrics[`ads.${k}`] = v;
    }
  }

  const erp = data && data.erp;
  if (erp && typeof erp === 'object') {
    const map = {
      待打单: 'erp.waitProcess',
      待发货: 'erp.waitShip',
      交运: 'erp.submitPlatform',
      已发货: 'erp.waitReceiverConfirm',
    };
    for (const [label, name] of Object.entries(map)) {
      const v = Number(erp[label]);
      if (Number.isFinite(v)) metrics[name] = v;
    }
  }

  const seckill = data && data.seckill;
  if (seckill && seckill.ok) metrics['seckill.active'] = (seckill.items || []).length;

  const missions = data && data.missions;
  if (missions && missions.ok) {
    metrics['missions.count'] = Number(missions.count) || 0;
    metrics['missions.claims'] = Array.isArray(missions.claims) ? missions.claims.length : 0;
  }

  const ratings = data && data.ratings;
  if (ratings && ratings.ok && ratings.count != null) metrics['ratings.unreplied'] = Number(ratings.count) || 0;

  const orders = data && data.orders && data.orders.ok ? data.orders : null;
  if (orders) {
    metrics['orders.today.gmv'] = Number(orders.today && orders.today.gmv) || 0;
    metrics['orders.today.count'] = Number(orders.today && orders.today.count) || 0;
    metrics['orders.yesterday.gmv'] = Number(orders.yesterday && orders.yesterday.gmv) || 0;
    metrics['orders.yesterday.count'] = Number(orders.yesterday && orders.yesterday.count) || 0;
  }

  const items = [
    {
      id: `dashboard:tt:${p.sellerId}:${Math.floor(now / 600000)}`,
      type: 'dashboard.snapshot',
      ts: now,
      payload: {
        at: (data && data.at) || new Date(now).toISOString(),
        shop: (data && data.shop) || p.shopName || '',
        sellerId: p.sellerId,
        adsAccountId: p.adsAccountId || '',
        wallet: (data && data.wallet) || null,
        ads: ads || null,
        erp: erp || null,
        seckill: seckill
          ? { ok: !!seckill.ok, error: seckill.error || '', count: (seckill.items || []).length, items: (seckill.items || []).slice(0, 30) }
          : null,
        missions: missions
          ? {
              ok: !!missions.ok,
              count: Number(missions.count) || 0,
              claimTotal: missions.claimTotal || '',
              missionsUrl: missions.missionsUrl || '',
              items: (missions.items || []).slice(0, 40),
              claims: (missions.claims || []).slice(0, 40),
            }
          : null,
        ratings: ratings
          ? { ok: !!ratings.ok, count: Number(ratings.count) || 0, items: (ratings.items || []).slice(0, 10) }
          : null,
      },
      metrics,
    },
  ];

  if (orders) {
    items.push({
      id: `orders:tt:${p.sellerId}:${Math.floor(now / 600000)}`,
      type: 'orders.snapshot',
      ts: now,
      payload: { orders: trimOrders(orders), at: (data && data.at) || new Date(now).toISOString() },
    });
  }

  return pushToHub(p, items);
}

export function pushSettingsSnapshot(p, st) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  const src = st || {};
  const notify = src.notify || {};
  const updateConfig = Object.assign({ auto: true, feishu: true }, src.updateConfig || {});
  const erp = Object.assign({ annotate: true, applyAll: true, moveBtn: true, idSearch: true }, src.erpFeatures || {});
  const now = Date.now();
  return pushToHub(p, [
    {
      id: `settings:tt:${p.sellerId}:${now}:${newId()}`,
      type: 'settings.snapshot',
      ts: now,
      payload: {
        version: extVersion(),
        reportCron: src.reportCron || '0 8-23 * * *',
        theme: src.theme === 'light' ? 'light' : 'dark',
        erpFeatures: erp,
        sampleQuickData: src.sampleQuickData !== false,
        notify: {
          configured: !!(notify.url && notify.enabled !== false),
          enabled: notify.enabled !== false,
          hasApp: !!(notify.appId && notify.appSecret),
        },
        updateConfig: { auto: updateConfig.auto !== false, feishu: updateConfig.feishu !== false },
        updateInfo: src.updateInfo || null,
        updateCheckedAt: Number(src.updateCheckedAt) || 0,
        updateError: String(src.updateError || ''),
        lastReport: src.lastReport || null,
        at: now,
      },
    },
  ]);
}
