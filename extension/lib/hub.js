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
export const DEFAULT_HUB_URL_VALUE = DEFAULT_HUB_URL;

export function normalizeHubUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
  } catch (e) {
    return '';
  }
}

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
  const norm = normalizeHubUrl(c.url);
  return {
    url: norm || DEFAULT_HUB_URL,
    token: String(c.token || ''),
    enabled: c.enabled !== false,
  };
}

export async function testHubConnection(rawUrl, rawToken) {
  const url = normalizeHubUrl(rawUrl) || DEFAULT_HUB_URL;
  const st = await chrome.storage.local.get('hubConfig');
  const token = rawToken != null ? String(rawToken || '') : String((st && st.hubConfig && st.hubConfig.token) || '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CMD_TIMEOUT_MS);
  try {
    const headers = {};
    if (token) headers['x-nomo-token'] = token;
    const r = await fetch(`${url}/api/health`, { headers, signal: ctrl.signal, cache: 'no-store' });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.ok) return { ok: false, error: `HTTP_${r.status}` };
    return { ok: true, url, version: j.version, port: j.port, shops: j.shops };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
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
        avatar: String((p && p.avatar) || ''),
        accountId: String((p && p.accountId) || ''),
        globalShopName: String((p && p.globalShopName) || ''),
        sellerRegion: String((p && p.sellerRegion) || ''),
        regionName: String((p && p.regionName) || ''),
        timezone: String((p && p.timezone) || ''),
        timeZone: String((p && p.timeZone) || ''),
        sellerType: String((p && p.sellerType) || ''),
        businessType: String((p && p.businessType) || ''),
        status: String((p && p.status) || ''),
        shopStatus: String((p && p.shopStatus) || ''),
        sellerCondition: String((p && p.sellerCondition) || ''),
        verifiedDocuments: String((p && p.verifiedDocuments) || ''),
        isSubAccount: !!(p && p.isSubAccount),
        phoneVerified: !!(p && p.phoneVerified),
        emailVerified: !!(p && p.emailVerified),
        conflict: !!(p && p.conflict),
        testFlag: String((p && p.testFlag) || ''),
        globalSellerId: String((p && p.globalSellerId) || ''),
        sellerMap: Array.isArray(p && p.sellerMap) ? p.sellerMap : [],
        profileVersion: Number((p && p.profileVersion) || 0),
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

/* ---------------- GMV Max 直连凭证（仅内存） ----------------
 * 中台用卖家后台 Cookie 直接请求 oec_ads 接口，页面刷新不再等指令队列/30 秒轮询。
 * Cookie 只 POST 给本机中台内存，不写 storage、不落库。
 */
export async function pushGmvAuth(p) {
  try {
    if (!p || !p.sellerId) return { ok: false, error: 'NO_SHOP' };
    if (typeof chrome === 'undefined' || !chrome.cookies || !chrome.cookies.getAll) {
      return { ok: false, error: 'NO_COOKIES_API' };
    }
    const cookies = await chrome.cookies.getAll({ url: 'https://seller.tiktokshopglobalselling.com/' });
    // 样品接口在 api16-normal-sg 域名下，把该域名的 Cookie 一并收集（同名去重，值一致）
    const apiCookies = await chrome.cookies
      .getAll({ url: 'https://api16-normal-sg.tiktokshopglobalselling.com/' })
      .catch(() => []);
    const seen = new Set();
    const cookie = [...(cookies || []), ...(apiCookies || [])]
      .filter((c) => c && c.name && !seen.has(c.name) && seen.add(c.name))
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
    if (!cookie) return { ok: false, error: 'NO_COOKIE' };
    const cfg = await hubConfig();
    if (!cfg.enabled) return { ok: false, error: 'DISABLED' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CMD_TIMEOUT_MS);
    try {
      const r = await fetch(`${cfg.url}/api/gmvmax/auth`, {
        method: 'POST',
        headers: hubHeaders(cfg),
        body: JSON.stringify({
          shopKey: `tt:${p.sellerId}`,
          sellerId: String(p.sellerId),
          adsAccountId: String(p.adsAccountId || ''),
          timeZone: String(p.timeZone || p.timezone || ''),
          region: String(p.region || ''),
          cookie,
        }),
        signal: ctrl.signal,
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.ok) return { ok: false, error: (j && j.error) || `HTTP_${r.status}` };
      return { ok: true };
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

/* ---------------- 妙手 ERP Cookie（仅内存） ----------------
 * 中台用妙手 Cookie 直连店铺产品接口（商品列表/店铺列表），查询顺带存库。
 * 与 GMV Max 同规：Cookie 只进中台内存，不写 storage、不落库。
 */
export async function pushErpAuth() {
  try {
    if (typeof chrome === 'undefined' || !chrome.cookies || !chrome.cookies.getAll) {
      return { ok: false, error: 'NO_COOKIES_API' };
    }
    const cookies = await chrome.cookies.getAll({ url: 'https://erp.91miaoshou.com/' });
    const cookie = (cookies || [])
      .filter((c) => c && c.name)
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
    if (!cookie) return { ok: false, error: 'NO_COOKIE' };
    const cfg = await hubConfig();
    if (!cfg.enabled) return { ok: false, error: 'DISABLED' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CMD_TIMEOUT_MS);
    try {
      const r = await fetch(`${cfg.url}/api/erp/auth`, {
        method: 'POST',
        headers: hubHeaders(cfg),
        body: JSON.stringify({ cookie }),
        signal: ctrl.signal,
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.ok) return { ok: false, error: (j && j.error) || `HTTP_${r.status}` };
      return { ok: true };
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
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

/* ---------------- 实时通道：中台下发指令后立刻推过来 ----------------
 * 中台创建指令时会 SSE 广播 `update {reason:'commands'}`，
 * 这里常驻一条长连接接住它，指令就能秒达，不必等 30 秒定时器。
 */
function parseSseChunk(chunk) {
  let event = 'message';
  const data = [];
  for (const line of String(chunk || '').split('\n')) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trim());
  }
  if (!data.length) return null;
  try {
    return { event, data: JSON.parse(data.join('\n')) };
  } catch (e) {
    return null;
  }
}

let streamTimer = null;
let streamStarted = false;

export function connectHubStream(onUpdate) {
  if (streamStarted) return;
  streamStarted = true;

  const reconnect = () => {
    if (streamTimer) return;
    streamTimer = setTimeout(() => {
      streamTimer = null;
      open();
    }, 3000);
    try {
      streamTimer.unref && streamTimer.unref();
    } catch (e) {
      /* ignore */
    }
  };

  const open = async () => {
    const cfg = await hubConfig().catch(() => null);
    if (!cfg || !cfg.enabled) return reconnect();
    let reader = null;
    try {
      const headers = { accept: 'text/event-stream' };
      if (cfg.token) headers['x-nomo-token'] = cfg.token;
      const res = await fetch(`${cfg.url}/api/stream`, { headers, cache: 'no-store' });
      if (!res.ok || !res.body) throw new Error(`HTTP_${res.status}`);
      reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const evt = parseSseChunk(buf.slice(0, idx));
          buf = buf.slice(idx + 2);
          if (evt && onUpdate) {
            try {
              onUpdate(evt);
            } catch (e) {
              /* 回调自己兜底 */
            }
          }
        }
      }
    } catch (e) {
      /* 断线/中台没开 → 退避重连 */
    } finally {
      if (reader && reader.cancel) reader.cancel().catch(() => {});
      reconnect();
    }
  };

  open();
}

export async function getHubBaseUrl() {
  const cfg = await hubConfig();
  return cfg.url;
}

export async function reportHubCommand(id, ok, result, error, baseUrl) {
  if (!id) return { ok: false };
  const cfg = await hubConfig();
  const url = baseUrl || cfg.url;
  if (!url) return { ok: false, error: 'NO_HUB' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CMD_TIMEOUT_MS);
  try {
    const r = await fetch(`${url}/api/commands/result`, {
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

/* GMV Max 广告组（概览 + 广告计划列表），中台 GMV Max 页读取 */
export function pushGmvMaxSnapshot(p, data) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  if (!data || typeof data !== 'object') return Promise.resolve({ ok: false, error: 'NO_DATA' });
  const now = Date.now();
  const range = data.range || {};
  const st = (data.overview && data.overview.statistics) || {};
  const metrics = {};
  const metricMap = {
    cost: 'gmvmax.cost',
    onsite_roi2_shopping_sku: 'gmvmax.orders',
    cost_per_onsite_roi2_shopping_sku: 'gmvmax.cpo',
    onsite_roi2_shopping_value: 'gmvmax.revenue',
    onsite_roi2_shopping: 'gmvmax.roi',
  };
  for (const [k, name] of Object.entries(metricMap)) {
    const v = Number(st[k]);
    if (Number.isFinite(v)) metrics[name] = v;
  }
  const product = data.campaigns && data.campaigns.product;
  if (product) metrics['gmvmax.campaigns'] = (product.items || []).length;

  return pushToHub(p, [
    {
      id: `gmvmax:tt:${p.sellerId}:${range.start || ''}:${range.end || ''}:${Math.floor(now / 600000)}`,
      type: 'gmvmax.snapshot',
      ts: now,
      payload: Object.assign({}, data, { at: data.at || now }),
      metrics,
    },
  ]);
}

/* 单个广告计划的「数据分析」抽屉数据（中台点开抽屉时按需拉取） */
export function pushGmvCampaignSnapshot(p, data) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  if (!data || typeof data !== 'object') return Promise.resolve({ ok: false, error: 'NO_DATA' });
  const now = Date.now();
  const range = data.range || {};
  return pushToHub(p, [
    {
      id: `gmvmaxc:tt:${p.sellerId}:${data.campaignId || ''}:${range.start || ''}:${range.end || ''}:${Math.floor(
        now / 60000
      )}`,
      type: 'gmvmax.campaign.snapshot',
      ts: now,
      payload: Object.assign({}, data, { at: data.at || now }),
    },
  ]);
}

export function pushSettingsSnapshot(p, st) {
  if (!p || !p.sellerId) return Promise.resolve({ ok: false, error: 'NO_SHOP' });
  const src = st || {};
  const notify = src.notify || {};
  const hc = src.hubConfig || {};
  const hubUrl = normalizeHubUrl(hc.url) || DEFAULT_HUB_URL;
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
        hub: {
          url: hubUrl,
          enabled: hc.enabled !== false,
          tokenConfigured: !!hc.token,
        },
        at: now,
      },
    },
  ]);
}
