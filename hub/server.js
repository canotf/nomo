'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_PORT = Number(process.env.NOMO_HUB_PORT || 17890);
const AUTH_TOKEN = String(process.env.NOMO_HUB_TOKEN || '');
const ONLINE_WINDOW_MS = 5 * 60 * 1000;
const SNAPSHOT_TYPES = [
  'shop.register',
  'dashboard.snapshot',
  'orders.snapshot',
  'chat.snapshot',
  'returns.snapshot',
  'ratings.snapshot',
  'settings.snapshot',
  'report.snapshot',
];
const COMMAND_TYPES = new Set([
  'refresh',
  'returns-ack',
  'report-now',
  'notify-test',
  'ratings-test-card',
  'check-update',
  'set-config',
  'open-url',
]);

let port = DEFAULT_PORT;
let db = null;
let server = null;
let dataDirectory = '';
let dashboardHtml = '';
let webIndexHtml = '';
let webDistDir = '';
let logoPng = null;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS shops (
  shop_key      TEXT PRIMARY KEY,
  app           TEXT NOT NULL,
  seller_id     TEXT,
  shop_name     TEXT,
  region        TEXT,
  profile_label TEXT,
  last_seen     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id         TEXT PRIMARY KEY,
  shop_key   TEXT NOT NULL,
  app        TEXT NOT NULL,
  type       TEXT NOT NULL,
  ts         INTEGER NOT NULL,
  schema_ver INTEGER NOT NULL DEFAULT 1,
  payload    TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_shop_ts ON events (shop_key, ts);
CREATE INDEX IF NOT EXISTS idx_events_type_ts ON events (type, ts);

CREATE TABLE IF NOT EXISTS metrics (
  shop_key TEXT NOT NULL,
  name     TEXT NOT NULL,
  ts       INTEGER NOT NULL,
  dims     TEXT NOT NULL DEFAULT '',
  value    REAL NOT NULL,
  PRIMARY KEY (shop_key, name, ts, dims)
);
CREATE INDEX IF NOT EXISTS idx_metrics_name_ts ON metrics (name, ts);

CREATE TABLE IF NOT EXISTS commands (
  id           TEXT PRIMARY KEY,
  shop_key     TEXT NOT NULL,
  type         TEXT NOT NULL,
  payload      TEXT,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   INTEGER NOT NULL,
  delivered_at INTEGER,
  done_at      INTEGER,
  result       TEXT
);
CREATE INDEX IF NOT EXISTS idx_commands_shop_status ON commands (shop_key, status, created_at);
`;

function getPort() {
  return port;
}

function getHubUrl() {
  return `http://127.0.0.1:${port}/`;
}

function nowMs() {
  return Date.now();
}

function send(res, status, body, headers = {}) {
  const isText = typeof body === 'string';
  const text = isText ? body : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': isText ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(text);
}

function allowCors(req, res) {
  const origin = String(req.headers.origin || '');
  const ok =
    origin.startsWith('chrome-extension://') ||
    origin.startsWith('http://127.0.0.1') ||
    origin.startsWith('http://localhost');
  if (ok) res.setHeader('access-control-allow-origin', origin);
  res.setHeader('access-control-allow-headers', 'content-type, x-nomo-token');
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('vary', 'origin');
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('BAD_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function parseJson(value, fallback = null) {
  if (value == null || value === '') return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

/* ---------------- 数据库迁移 ---------------- */

function ensureColumn(table, name, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (cols.some((c) => c.name === name)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
}

function migrateSchema() {
  db.exec(SCHEMA);
  ensureColumn('shops', 'shop_code', 'TEXT');
  ensureColumn('shops', 'ads_account_id', 'TEXT');
  ensureColumn('shops', 'ads_source', 'TEXT');
  ensureColumn('shops', 'bc_id', 'TEXT');
  ensureColumn('shops', 'managed', 'INTEGER DEFAULT 0');
  ensureColumn('shops', 'version', 'TEXT');
  ensureColumn('shops', 'profile_json', 'TEXT');
}

/* ---------------- 数据写入 ---------------- */

function upsertShop(shopKey, appId, sellerId, shop, seenAt) {
  const s = shop && typeof shop === 'object' ? shop : {};
  db.prepare(
    `INSERT INTO shops (
       shop_key, app, seller_id, shop_name, region, profile_label, last_seen,
       shop_code, ads_account_id, ads_source, bc_id, managed, version, profile_json
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(shop_key) DO UPDATE SET
       app           = excluded.app,
       seller_id     = COALESCE(NULLIF(excluded.seller_id, ''), shops.seller_id),
       shop_name     = COALESCE(NULLIF(excluded.shop_name, ''), shops.shop_name),
       region        = COALESCE(NULLIF(excluded.region, ''), shops.region),
       profile_label = COALESCE(NULLIF(excluded.profile_label, ''), shops.profile_label),
       last_seen     = MAX(shops.last_seen, excluded.last_seen),
       shop_code     = COALESCE(NULLIF(excluded.shop_code, ''), shops.shop_code),
       ads_account_id = COALESCE(NULLIF(excluded.ads_account_id, ''), shops.ads_account_id),
       ads_source    = COALESCE(NULLIF(excluded.ads_source, ''), shops.ads_source),
       bc_id         = COALESCE(NULLIF(excluded.bc_id, ''), shops.bc_id),
       managed       = COALESCE(excluded.managed, shops.managed),
       version       = COALESCE(NULLIF(excluded.version, ''), shops.version),
       profile_json  = COALESCE(excluded.profile_json, shops.profile_json)`
  ).run(
    shopKey,
    appId,
    sellerId || null,
    s.shopName || null,
    s.region || null,
    s.profileLabel || null,
    seenAt,
    s.shopCode || null,
    s.adsAccountId || null,
    s.adsSource || null,
    s.bcId || null,
    s.managed == null ? null : s.managed ? 1 : 0,
    s.version || null,
    s.profile || s.profileLabel ? JSON.stringify(s.profile || s) : null
  );
}

function ingest(input) {
  const body = input && typeof input === 'object' ? input : {};
  const appId = String(body.app || 'nomo');
  const events = Array.isArray(body)
    ? body
    : Array.isArray(body.events)
      ? body.events
      : [body];

  const now = nowMs();
  let accepted = 0;
  let duplicates = 0;
  let metricRows = 0;
  let latestTs = 0;

  const insertEvent = db.prepare(
    `INSERT OR IGNORE INTO events (id, shop_key, app, type, ts, schema_ver, payload)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const upsertMetric = db.prepare(
    `INSERT INTO metrics (shop_key, name, ts, dims, value)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(shop_key, name, ts, dims) DO UPDATE SET value = excluded.value`
  );

  db.exec('BEGIN');
  try {
    for (const ev of events) {
      if (!ev || typeof ev !== 'object') continue;

      const sellerId = String(ev.sellerId || (body.shop && body.shop.sellerId) || '');
      const shopKey = String(
        ev.shopKey || body.shopKey || (sellerId ? `tt:${sellerId}` : '')
      );
      if (!shopKey) continue;

      const shop = ev.shop || body.shop || {};
      const ts = Math.round(Number(ev.ts) || now);
      if (ts > latestTs) latestTs = ts;
      upsertShop(shopKey, appId, sellerId, shop, ts);

      if (ev.id) {
        const r = insertEvent.run(
          String(ev.id),
          shopKey,
          appId,
          String(ev.type || ''),
          ts,
          Number(ev.schema || 1),
          JSON.stringify(ev.payload === undefined ? null : ev.payload)
        );
        if (r.changes > 0) accepted++;
        else duplicates++;
      }

      if (ev.metrics && typeof ev.metrics === 'object') {
        const dims = ev.dims ? JSON.stringify(ev.dims) : '';
        for (const [name, value] of Object.entries(ev.metrics)) {
          const num = Number(value);
          if (!Number.isFinite(num)) continue;
          upsertMetric.run(shopKey, String(name), ts, dims, num);
          metricRows++;
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw err;
  }

  const shopCount = db.prepare('SELECT COUNT(*) AS n FROM shops').get().n;
  return { accepted, duplicates, metrics: metricRows, shops: shopCount, ts: latestTs || now };
}

/* ---------------- 读取辅助 ---------------- */

function latestSnapshots() {
  const placeholders = SNAPSHOT_TYPES.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT shop_key, type, ts, payload FROM (
         SELECT shop_key, type, ts, payload,
                ROW_NUMBER() OVER (PARTITION BY shop_key, type ORDER BY ts DESC) AS rn
         FROM events
         WHERE type IN (${placeholders})
       ) WHERE rn = 1`
    )
    .all(...SNAPSHOT_TYPES);
  const byShop = new Map();
  for (const row of rows) {
    if (!byShop.has(row.shop_key)) byShop.set(row.shop_key, {});
    byShop.get(row.shop_key)[row.type] = {
      ts: row.ts,
      payload: parseJson(row.payload, null),
    };
  }
  return byShop;
}

function latestMetricsAll() {
  const rows = db
    .prepare(
      `SELECT m.shop_key, m.name, m.value, m.ts
       FROM metrics m
       JOIN (
         SELECT shop_key, name, MAX(ts) AS ts
         FROM metrics
         GROUP BY shop_key, name
       ) x ON x.shop_key = m.shop_key AND x.name = m.name AND x.ts = m.ts
       GROUP BY m.shop_key, m.name`
    )
    .all();
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.shop_key)) map.set(row.shop_key, {});
    map.get(row.shop_key)[row.name] = { value: row.value, ts: row.ts };
  }
  return map;
}

function listShops() {
  const now = nowMs();
  const shops = db.prepare('SELECT * FROM shops ORDER BY last_seen DESC').all();
  const snaps = latestSnapshots();
  const metrics = latestMetricsAll();
  return shops.map((s) => {
    const shop = { ...s };
    delete shop.profile_json;
    shop.profile = parseJson(s.profile_json, null);
    shop.metrics = metrics.get(s.shop_key) || {};
    shop.snapshots = snaps.get(s.shop_key) || {};
    shop.online = now - Number(s.last_seen || 0) <= ONLINE_WINDOW_MS;
    shop.status = shop.online ? 'online' : 'offline';
    const allTs = [
      Number(s.last_seen || 0),
      ...Object.values(shop.snapshots).map((x) => Number(x.ts || 0)),
      ...Object.values(shop.metrics).map((x) => Number(x.ts || 0)),
    ];
    shop.latestAt = Math.max(...allTs, 0);
    return shop;
  });
}

function getShop(shopKey) {
  return listShops().find((s) => s.shop_key === shopKey) || null;
}

function eventList({ shopKey = '', type = '', limit = 100 } = {}) {
  const where = [];
  const args = [];
  if (shopKey) {
    where.push('shop_key = ?');
    args.push(shopKey);
  }
  if (type) {
    where.push('type = ?');
    args.push(type);
  }
  const lim = Math.max(1, Math.min(500, Number(limit) || 100));
  const sql = `SELECT id, shop_key, app, type, ts, schema_ver, payload FROM events ${
    where.length ? 'WHERE ' + where.join(' AND ') : ''
  } ORDER BY ts DESC LIMIT ?`;
  return db
    .prepare(sql)
    .all(...args, lim)
    .map((e) => ({ ...e, payload: parseJson(e.payload, null) }));
}

function parseMoney(value) {
  if (value == null) return null;
  const m = String(value).match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function aggregateOverview(shops, now = nowMs()) {
  const totals = {
    shops: shops.length,
    online: shops.filter((s) => s.online).length,
    offline: shops.filter((s) => !s.online).length,
    chatUnread: 0,
    chatShops: 0,
    returnsMerchant: 0,
    returnsPlatform: 0,
    returnsUnread: 0,
    returnsShops: 0,
    ratingsUnreplied: 0,
    ratingsShops: 0,
    adsCost: 0,
    adsOrders: 0,
    adsRevenue: 0,
    adsRoas: null,
    adsShops: 0,
    erpWaitProcess: 0,
    erpWaitShip: 0,
    erpSubmitPlatform: 0,
    erpWaitReceiverConfirm: 0,
    erpShops: 0,
    ordersTodayGmv: 0,
    ordersTodayCount: 0,
    ordersYesterdayGmv: 0,
    ordersYesterdayCount: 0,
    missions: 0,
    missionClaims: 0,
    seckillActive: 0,
    seckillSoon: 0,
    wallets: [],
  };
  const alerts = [];
  const currencies = new Set();
  const orderCurrencyMap = new Map();

  for (const shop of shops) {
    const snap = shop.snapshots || {};
    const metric = (...names) => {
      for (const name of names) {
        const m = shop.metrics && shop.metrics[name];
        if (m && m.value != null) return Number(m.value);
      }
      return null;
    };
    const name = shop.shop_name || shop.seller_id || shop.shop_key;

    const chatSnap = snap['chat.snapshot'] && snap['chat.snapshot'].payload;
    const chat = chatSnap && chatSnap.total != null ? num(chatSnap.total) : metric('chat.unread');
    if (chat != null) {
      totals.chatUnread += chat;
      totals.chatShops++;
      if (chat > 0) {
        alerts.push({
          shopKey: shop.shop_key,
          shopName: name,
          type: 'chat',
          severity: 'high',
          count: chat,
          title: `${chat} 条客户未读消息`,
          detail: (chatSnap && chatSnap.rows ? chatSnap.rows : []).slice(0, 3).map((r) => `${r.name} ${r.count}`).join('、'),
          link: `/chat?shop=${encodeURIComponent(shop.shop_key)}`,
          ts: snap['chat.snapshot'].ts,
        });
      }
    }

    const retSnap = snap['returns.snapshot'] && snap['returns.snapshot'].payload;
    const retM = retSnap && retSnap.merchant != null ? num(retSnap.merchant) : metric('returns.merchant');
    const retP = retSnap && retSnap.platform != null ? num(retSnap.platform) : metric('returns.platform');
    const retU = retSnap && retSnap.unread != null ? num(retSnap.unread) : metric('returns.unread');
    if (retM != null || retP != null || retU != null) {
      totals.returnsMerchant += num(retM);
      totals.returnsPlatform += num(retP);
      totals.returnsUnread += num(retU);
      totals.returnsShops++;
      if (num(retU) > 0) {
        alerts.push({
          shopKey: shop.shop_key,
          shopName: name,
          type: 'returns',
          severity: 'high',
          count: num(retU),
          title: `${num(retU)} 笔新增售后待查看`,
          detail: `待商家 ${num(retM)} · 待客户 ${num(retP)}`,
          link: `/returns?shop=${encodeURIComponent(shop.shop_key)}`,
          ts: snap['returns.snapshot'].ts,
        });
      } else if (num(retM) > 0) {
        alerts.push({
          shopKey: shop.shop_key,
          shopName: name,
          type: 'returns',
          severity: 'medium',
          count: num(retM),
          title: `${num(retM)} 笔售后待商家处理`,
          detail: `待客户处理 ${num(retP)}`,
          link: `/returns?shop=${encodeURIComponent(shop.shop_key)}`,
          ts: snap['returns.snapshot'].ts,
        });
      }
    }

    const ratingSnap = snap['ratings.snapshot'] && snap['ratings.snapshot'].payload;
    const ratings =
      ratingSnap && ratingSnap.count != null ? num(ratingSnap.count) : metric('ratings.unreplied');
    if (ratings != null) {
      totals.ratingsUnreplied += ratings;
      totals.ratingsShops++;
      if (ratings > 0) {
        alerts.push({
          shopKey: shop.shop_key,
          shopName: name,
          type: 'ratings',
          severity: 'medium',
          count: ratings,
          title: `${ratings} 条评价待回复`,
          detail: (ratingSnap && ratingSnap.items ? ratingSnap.items : []).slice(0, 2).map((r) => `${'★'.repeat(num(r.star))} ${r.product || ''}`.trim()).join(' · '),
          link: `/ratings?shop=${encodeURIComponent(shop.shop_key)}`,
          ts: snap['ratings.snapshot'].ts,
        });
      }
    }

    const dash = snap['dashboard.snapshot'] && snap['dashboard.snapshot'].payload;
    const ads = dash && dash.ads && !dash.ads.error ? dash.ads : null;
    const adsCost = ads ? num(ads.cost) : metric('ads.cost');
    if (adsCost != null) {
      const adsOrders = ads ? num(ads.orders) : num(metric('ads.orders'));
      const adsRevenue = ads ? num(ads.revenue) : num(metric('ads.revenue'));
      totals.adsCost += adsCost;
      totals.adsOrders += adsOrders;
      totals.adsRevenue += adsRevenue;
      totals.adsShops++;
    }

    const erp = dash && dash.erp && typeof dash.erp === 'object' ? dash.erp : null;
    const erpWait = erp ? num(erp['待打单']) : metric('erp.waitProcess');
    if (erpWait != null) {
      totals.erpWaitProcess += erp ? num(erp['待打单']) : num(metric('erp.waitProcess'));
      totals.erpWaitShip += erp ? num(erp['待发货']) : num(metric('erp.waitShip'));
      totals.erpSubmitPlatform += erp ? num(erp['交运']) : num(metric('erp.submitPlatform'));
      totals.erpWaitReceiverConfirm += erp ? num(erp['已发货']) : num(metric('erp.waitReceiverConfirm'));
      totals.erpShops++;
    }

    if (dash && dash.wallet) {
      const balance = parseMoney(dash.wallet);
      totals.wallets.push({
        shopKey: shop.shop_key,
        shopName: name,
        wallet: String(dash.wallet),
        balance,
        currency: (String(dash.wallet).match(/[A-Z]{3}/) || [''])[0],
      });
    }

    const ordersSnap = snap['orders.snapshot'] && snap['orders.snapshot'].payload;
    if (ordersSnap && ordersSnap.orders && ordersSnap.orders.ok) {
      const o = ordersSnap.orders;
      const cur = o.currency || '—';
      const tGmv = num(o.today && o.today.gmv);
      const tCount = num(o.today && o.today.count);
      const yGmv = num(o.yesterday && o.yesterday.gmv);
      const yCount = num(o.yesterday && o.yesterday.count);
      totals.ordersTodayGmv += tGmv;
      totals.ordersTodayCount += tCount;
      totals.ordersYesterdayGmv += yGmv;
      totals.ordersYesterdayCount += yCount;
      const bucket = orderCurrencyMap.get(cur) || {
        currency: cur,
        todayGmv: 0,
        todayCount: 0,
        yesterdayGmv: 0,
        yesterdayCount: 0,
        shops: 0,
      };
      bucket.todayGmv += tGmv;
      bucket.todayCount += tCount;
      bucket.yesterdayGmv += yGmv;
      bucket.yesterdayCount += yCount;
      bucket.shops++;
      orderCurrencyMap.set(cur, bucket);
      if (o.currency) currencies.add(o.currency);
    } else {
      const gmv = metric('orders.today.gmv');
      if (gmv != null) totals.ordersTodayGmv += gmv;
      totals.ordersTodayCount += num(metric('orders.today.count'));
    }

    const missions = dash && dash.missions && dash.missions.ok ? dash.missions : null;
    const missionCount = missions
      ? num(missions.count) + (Array.isArray(missions.claims) ? missions.claims.length : 0)
      : num(metric('missions.count'));
    if (missionCount) {
      totals.missions += Array.isArray(missions && missions.items) ? missions.items.length : num(missions && missions.count);
      const claimsCount = Array.isArray(missions && missions.claims) ? missions.claims.length : 0;
      totals.missionClaims += claimsCount;
      if (claimsCount > 0) {
        alerts.push({
          shopKey: shop.shop_key,
          shopName: name,
          type: 'missions',
          severity: 'low',
          count: claimsCount,
          title: `${claimsCount} 个任务奖励待领取`,
          detail: (missions.claims || []).slice(0, 2).map((c) => c.title).join(' · '),
          link: `/missions?shop=${encodeURIComponent(shop.shop_key)}`,
          ts: snap['dashboard.snapshot'].ts,
        });
      }
    }

    const seckillSnap = dash && dash.seckill && dash.seckill.ok ? dash.seckill : null;
    const seckillItems = seckillSnap && Array.isArray(seckillSnap.items) ? seckillSnap.items : [];
    const activeSeckill = seckillItems.filter((it) => {
      const end = num(it.end) * (num(it.end) < 1e12 ? 1000 : 1);
      return !end || end > now;
    });
    totals.seckillActive += activeSeckill.length || num(metric('seckill.active'));
    for (const it of activeSeckill) {
      const end = num(it.end) * (num(it.end) < 1e12 ? 1000 : 1);
      if (end && end - now <= 24 * 3600 * 1000) {
        totals.seckillSoon++;
        alerts.push({
          shopKey: shop.shop_key,
          shopName: name,
          type: 'seckill',
          severity: 'medium',
          count: 1,
          title: `秒杀「${it.name || it.id}」即将结束`,
          detail: `剩余 ${Math.max(0, Math.floor((end - now) / 3600000))} 小时`,
          link: `/seckill?shop=${encodeURIComponent(shop.shop_key)}`,
          ts: snap['dashboard.snapshot'].ts,
        });
      }
    }

    const settingsSnap = snap['settings.snapshot'] && snap['settings.snapshot'].payload;
    if (settingsSnap && settingsSnap.updateInfo) {
      const info = settingsSnap.updateInfo;
      alerts.push({
        shopKey: shop.shop_key,
        shopName: name,
        type: 'update',
        severity: 'low',
        count: 1,
        title: `发现新版本 v${info.version}`,
        detail: `当前 v${info.current || shop.version || '—'}`,
        link: `/settings?shop=${encodeURIComponent(shop.shop_key)}`,
        ts: snap['settings.snapshot'] && snap['settings.snapshot'].ts,
      });
    }
  }

  totals.adsRoas = totals.adsCost > 0 ? totals.adsRevenue / totals.adsCost : null;
  totals.ordersCurrencies = [...currencies];
  totals.ordersByCurrency = [...orderCurrencyMap.values()].sort((a, b) => b.todayGmv - a.todayGmv);

  const severityRank = { high: 0, medium: 1, low: 2 };
  alerts.sort((a, b) => {
    const d = (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9);
    if (d) return d;
    return num(b.count) - num(a.count) || num(b.ts) - num(a.ts);
  });

  return { totals, alerts };
}

/* ---------------- 趋势聚合 ---------------- */

function bucketSeries({ names, shopKey = '', from, to, bucketMs }) {
  const fromTs = Number(from) || nowMs() - 24 * 3600 * 1000;
  const toTs = Number(to) || nowMs();
  const bucket = Math.max(60 * 1000, Number(bucketMs) || 60 * 60 * 1000);
  const out = {};
  for (const name of names) out[name] = [];
  if (!names.length) return out;

  const placeholders = names.map(() => '?').join(',');
  const args = [fromTs, toTs, ...names];
  let sql = `SELECT shop_key, name, ts, value FROM metrics WHERE ts >= ? AND ts <= ? AND name IN (${placeholders})`;
  if (shopKey) {
    sql += ' AND shop_key = ?';
    args.push(shopKey);
  }
  sql += ' ORDER BY ts ASC';
  const rows = db.prepare(sql).all(...args);

  // 每个时间桶内：每个店铺取最后一条值，再跨店求和
  const buckets = new Map();
  for (const row of rows) {
    const b = Math.floor(row.ts / bucket) * bucket;
    if (!buckets.has(row.name)) buckets.set(row.name, new Map());
    const nameMap = buckets.get(row.name);
    if (!nameMap.has(b)) nameMap.set(b, new Map());
    const shopMap = nameMap.get(b);
    shopMap.set(row.shop_key, row.value);
  }
  for (const name of names) {
    const nameMap = buckets.get(name);
    if (!nameMap) continue;
    const points = [...nameMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([ts, shopMap]) => ({
        ts,
        value: [...shopMap.values()].reduce((s, v) => s + num(v), 0),
        shops: shopMap.size,
      }));
    out[name] = points;
  }
  return out;
}

/* ---------------- 指令队列 ---------------- */

function createCommands({ shopKey, shopKeys, all, type, payload }) {
  const t = String(type || '');
  if (!COMMAND_TYPES.has(t)) throw new Error('UNKNOWN_COMMAND');
  let targets = [];
  if (Array.isArray(shopKeys) && shopKeys.length) {
    targets = shopKeys.map(String);
  } else if (shopKey) {
    targets = [String(shopKey)];
  } else if (all) {
    targets = db.prepare('SELECT shop_key FROM shops').all().map((r) => r.shop_key);
  }
  if (!targets.length) throw new Error('NO_TARGET_SHOP');

  const now = nowMs();
  const insert = db.prepare(
    `INSERT INTO commands (id, shop_key, type, payload, status, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?)`
  );
  const created = [];
  for (const key of [...new Set(targets)]) {
    const exists = db.prepare('SELECT 1 FROM shops WHERE shop_key = ?').get(key);
    if (!exists && !all) continue;
    const id = `cmd:${crypto.randomUUID()}`;
    insert.run(id, key, t, JSON.stringify(payload === undefined ? null : payload), now);
    created.push({ id, shopKey: key, type: t, status: 'pending', createdAt: now });
  }
  return created;
}

function commandList({ shopKey = '', limit = 100 } = {}) {
  const lim = Math.max(1, Math.min(300, Number(limit) || 100));
  const rows = shopKey
    ? db.prepare('SELECT * FROM commands WHERE shop_key = ? ORDER BY created_at DESC LIMIT ?').all(shopKey, lim)
    : db.prepare('SELECT * FROM commands ORDER BY created_at DESC LIMIT ?').all(lim);
  return rows.map((r) => ({
    id: r.id,
    shopKey: r.shop_key,
    type: r.type,
    payload: parseJson(r.payload, null),
    status: r.status,
    createdAt: r.created_at,
    deliveredAt: r.delivered_at,
    doneAt: r.done_at,
    result: parseJson(r.result, null),
  }));
}

function pollCommands(shopKey, limit = 20) {
  const lim = Math.max(1, Math.min(50, Number(limit) || 20));
  const rows = db
    .prepare("SELECT * FROM commands WHERE shop_key = ? AND status = 'pending' ORDER BY created_at ASC LIMIT ?")
    .all(shopKey, lim);
  if (!rows.length) return [];
  const now = nowMs();
  const upd = db.prepare("UPDATE commands SET status = 'delivered', delivered_at = ? WHERE id = ? AND status = 'pending'");
  db.exec('BEGIN');
  try {
    for (const r of rows) upd.run(now, r.id);
    db.exec('COMMIT');
  } catch {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
  }
  return rows.map((r) => ({
    id: r.id,
    shopKey: r.shop_key,
    type: r.type,
    payload: parseJson(r.payload, null),
    createdAt: r.created_at,
  }));
}

function finishCommand({ id, ok, result, error }) {
  if (!id) throw new Error('NEED_ID');
  const row = db.prepare('SELECT * FROM commands WHERE id = ?').get(String(id));
  if (!row) throw new Error('NOT_FOUND');
  const status = ok ? 'done' : 'failed';
  const payload = ok ? result : error || result || 'FAILED';
  db.prepare('UPDATE commands SET status = ?, done_at = ?, result = ? WHERE id = ?').run(
    status,
    nowMs(),
    JSON.stringify({ ok: !!ok, data: payload === undefined ? null : payload }),
    String(id)
  );
  return { id, status };
}

/* ---------------- 静态资源 ---------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
};

function serveIndex(res) {
  let html = webIndexHtml;
  if (webDistDir) {
    try {
      html = fs.readFileSync(path.join(webDistDir, 'index.html'), 'utf8');
      webIndexHtml = html;
    } catch {
      /* 使用上次缓存或回退页 */
    }
  }
  html = html || dashboardHtml || '<h1>NOMO Hub</h1>';
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'content-security-policy':
      "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; worker-src 'self' blob:; child-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' http://127.0.0.1:* http://localhost:*",
  });
  res.end(html);
}

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/' || pathname === '/index.html') {
    serveIndex(res);
    return true;
  }

  if (pathname === '/assets/logo.png' || pathname === '/logo.png') {
    if (!logoPng) return false;
    res.writeHead(200, {
      'content-type': 'image/png',
      'content-length': logoPng.length,
      'cache-control': 'public, max-age=3600',
    });
    res.end(logoPng);
    return true;
  }

  if (webDistDir) {
    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(webDistDir, safePath);
    if (filePath.startsWith(webDistDir) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const headers = {
        'content-type': MIME[ext] || 'application/octet-stream',
        'cache-control': ext === '.html' ? 'no-store' : 'public, max-age=3600',
      };
      res.writeHead(200, headers);
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(filePath).pipe(res);
      return true;
    }
    // SPA history fallback（没有扩展名的前端路由）
    if (!path.extname(pathname) || String(req.headers.accept || '').includes('text/html')) {
      serveIndex(res);
      return true;
    }
  } else if (!path.extname(pathname)) {
    serveIndex(res);
    return true;
  }
  return false;
}

/* ---------------- 路由 ---------------- */

async function handle(req, res) {
  allowCors(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }

  /* 防 DNS rebinding：只接受本机 Host */
  const host = String(req.headers.host || '').replace(/:\d+$/, '');
  if (host !== '127.0.0.1' && host !== 'localhost') {
    return send(res, 403, { ok: false, error: 'BAD_HOST' });
  }

  const url = new URL(req.url, getHubUrl());
  const pathname = url.pathname;

  if (!pathname.startsWith('/api/')) {
    if (serveStatic(req, res, url)) return;
    return send(res, 404, { ok: false, error: 'NOT_FOUND' });
  }

  if (req.method === 'GET' && pathname === '/api/health') {
    const now = nowMs();
    const pending = db.prepare("SELECT COUNT(*) AS n FROM commands WHERE status = 'pending'").get().n;
    return send(res, 200, {
      ok: true,
      app: 'nomo-hub',
      version: require('./package.json').version,
      pid: process.pid,
      port,
      hubUrl: getHubUrl(),
      dataDir: dataDirectory,
      now,
      shops: db.prepare('SELECT COUNT(*) AS n FROM shops').get().n,
      events: db.prepare('SELECT COUNT(*) AS n FROM events').get().n,
      metrics: db.prepare('SELECT COUNT(*) AS n FROM metrics').get().n,
      pendingCommands: pending,
      onlineWindowMs: ONLINE_WINDOW_MS,
    });
  }

  if (req.method === 'GET' && pathname === '/api/overview') {
    let shops = listShops();
    const scopedKey = String(url.searchParams.get('shopKey') || url.searchParams.get('shop') || '');
    if (scopedKey) shops = shops.filter((s) => s.shop_key === scopedKey);
    const agg = aggregateOverview(shops);
    return send(res, 200, {
      ok: true,
      at: nowMs(),
      totals: agg.totals,
      alerts: agg.alerts.slice(0, 60),
      shops: shops.map((s) => ({
        shopKey: s.shop_key,
        shopName: s.shop_name,
        sellerId: s.seller_id,
        region: s.region,
        lastSeen: s.last_seen,
        online: s.online,
        version: s.version,
        metrics: s.metrics,
        snapshots: {
          dashboard: s.snapshots['dashboard.snapshot'] || null,
          orders: s.snapshots['orders.snapshot'] || null,
          chat: s.snapshots['chat.snapshot'] || null,
          returns: s.snapshots['returns.snapshot'] || null,
          ratings: s.snapshots['ratings.snapshot'] || null,
        },
      })),
    });
  }

  if (req.method === 'GET' && pathname === '/api/shops') {
    const shops = listShops();
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
    const region = String(url.searchParams.get('region') || '').trim();
    const status = String(url.searchParams.get('status') || '').trim();
    const filtered = shops.filter((s) => {
      if (region && String(s.region || '') !== region) return false;
      if (status === 'online' && !s.online) return false;
      if (status === 'offline' && s.online) return false;
      if (q) {
        const hay = [s.shop_name, s.seller_id, s.shop_key, s.region, s.shop_code, s.profile_label]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return send(res, 200, { ok: true, shops: filtered, at: nowMs() });
  }

  if (req.method === 'GET' && pathname.startsWith('/api/shops/')) {
    const shopKey = decodeURIComponent(pathname.slice('/api/shops/'.length));
    const shop = getShop(shopKey);
    if (!shop) return send(res, 404, { ok: false, error: 'SHOP_NOT_FOUND' });
    const events = eventList({ shopKey, limit: 120 });
    return send(res, 200, {
      ok: true,
      shop,
      events,
      commands: commandList({ shopKey, limit: 60 }),
      at: nowMs(),
    });
  }

  if (req.method === 'GET' && pathname === '/api/events') {
    return send(res, 200, {
      ok: true,
      events: eventList({
        shopKey: String(url.searchParams.get('shopKey') || url.searchParams.get('shop') || ''),
        type: String(url.searchParams.get('type') || ''),
        limit: Number(url.searchParams.get('limit') || 100),
      }),
    });
  }

  if (req.method === 'GET' && pathname === '/api/trends') {
    const names = String(url.searchParams.get('names') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const series = bucketSeries({
      names,
      shopKey: String(url.searchParams.get('shopKey') || url.searchParams.get('shop') || ''),
      from: url.searchParams.get('from'),
      to: url.searchParams.get('to'),
      bucketMs: url.searchParams.get('bucketMs'),
    });
    return send(res, 200, { ok: true, series });
  }

  if (req.method === 'GET' && pathname === '/api/metrics') {
    const shopKey = url.searchParams.get('shop') || url.searchParams.get('shopKey') || '';
    const name = url.searchParams.get('name') || '';
    const from = Number(url.searchParams.get('from') || 0);
    const to = Number(url.searchParams.get('to') || nowMs());
    if (!shopKey || !name) return send(res, 400, { ok: false, error: 'NEED_SHOP_AND_NAME' });
    const rows = db
      .prepare(
        'SELECT ts, value FROM metrics WHERE shop_key = ? AND name = ? AND ts >= ? AND ts <= ? ORDER BY ts ASC'
      )
      .all(shopKey, name, from, to);
    return send(res, 200, { ok: true, rows });
  }

  if (req.method === 'GET' && pathname === '/api/commands') {
    return send(res, 200, {
      ok: true,
      commands: commandList({
        shopKey: String(url.searchParams.get('shopKey') || url.searchParams.get('shop') || ''),
        limit: Number(url.searchParams.get('limit') || 100),
      }),
    });
  }

  if (req.method === 'GET' && pathname === '/api/commands/poll') {
    const shopKey = String(url.searchParams.get('shopKey') || url.searchParams.get('shop') || '');
    if (!shopKey) return send(res, 400, { ok: false, error: 'NEED_SHOP_KEY' });
    return send(res, 200, {
      ok: true,
      commands: pollCommands(shopKey, Number(url.searchParams.get('limit') || 20)),
    });
  }

  if (req.method === 'POST' && pathname === '/api/commands') {
    try {
      const body = await readBody(req);
      const created = createCommands(body || {});
      return send(res, 200, { ok: true, created });
    } catch (err) {
      return send(res, 400, { ok: false, error: String(err.message || err) });
    }
  }

  if (req.method === 'POST' && pathname === '/api/commands/result') {
    try {
      const body = await readBody(req);
      return send(res, 200, { ok: true, ...finishCommand(body || {}) });
    } catch (err) {
      return send(res, 400, { ok: false, error: String(err.message || err) });
    }
  }

  if (req.method === 'POST' && pathname === '/api/ingest') {
    if (AUTH_TOKEN) {
      const token = req.headers['x-nomo-token'] || url.searchParams.get('token');
      if (token !== AUTH_TOKEN) return send(res, 401, { ok: false, error: 'UNAUTHORIZED' });
    }
    let body;
    try {
      body = await readBody(req);
    } catch (err) {
      return send(res, 400, { ok: false, error: String(err.message || err) });
    }
    try {
      return send(res, 200, { ok: true, ...ingest(body) });
    } catch (err) {
      return send(res, 500, { ok: false, error: String(err.message || err) });
    }
  }

  return send(res, 404, { ok: false, error: 'NOT_FOUND' });
}

/* ---------------- 生命周期 ---------------- */

function startServer({ dataDir, port: wantedPort } = {}) {
  return new Promise((resolve, reject) => {
    port = Number(wantedPort || DEFAULT_PORT);
    if (!dataDir) return reject(new Error('NO_DATA_DIR'));

    try {
      dataDirectory = dataDir;
      fs.mkdirSync(dataDir, { recursive: true });
      db = new DatabaseSync(path.join(dataDir, 'hub.db'));
      migrateSchema();

      const webRoot = path.join(__dirname, 'web', 'dist');
      if (fs.existsSync(path.join(webRoot, 'index.html'))) {
        webDistDir = webRoot;
        webIndexHtml = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');
      } else {
        webDistDir = '';
        webIndexHtml = '';
      }
      const legacyDashboard = path.join(__dirname, 'dashboard.html');
      if (fs.existsSync(legacyDashboard)) dashboardHtml = fs.readFileSync(legacyDashboard, 'utf8');
      logoPng = fs.readFileSync(path.join(__dirname, 'assets', 'logo.png'));
    } catch (err) {
      closeDb();
      return reject(err);
    }

    server = http.createServer((req, res) => {
      handle(req, res).catch((err) => {
        if (!res.headersSent) send(res, 500, { ok: false, error: String(err.message || err) });
        else {
          try {
            res.end();
          } catch {
            /* ignore */
          }
        }
      });
    });

    server.once('error', (err) => {
      server = null;
      closeDb();
      reject(err);
    });

    server.listen(port, '127.0.0.1', () => resolve(getHubUrl()));
  });
}

function closeDb() {
  if (!db) return;
  try {
    db.close();
  } catch {
    /* ignore */
  }
  db = null;
}

function stopServer() {
  return new Promise((resolve) => {
    if (!server) {
      closeDb();
      return resolve();
    }
    const srv = server;
    server = null;
    try {
      if (srv.closeAllConnections) srv.closeAllConnections();
    } catch {
      /* ignore */
    }
    const timer = setTimeout(() => {
      closeDb();
      resolve();
    }, 1500);
    timer.unref?.();
    srv.close(() => {
      clearTimeout(timer);
      closeDb();
      resolve();
    });
  });
}

module.exports = { startServer, stopServer, getHubUrl, getPort };
