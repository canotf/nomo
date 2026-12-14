// 大屏数据聚合：复用现有广告/余额/ERP/评价/任务，并补充今日订单、GMV、小时趋势和 Top 商品
import { fetchAdsToday, fetchWallet, fetchErpCounts } from './report.js';
import { fetchSeckill } from './dashboard.js';
import { fetchUnrepliedRatings } from './ratings.js';
import { fetchMissions } from './missions.js';
import { getShopProfile } from './shop.js';
import { fetchTkOrders } from './tk-orders.js';

const ERP_API = 'https://erp.91miaoshou.com/api/order/package/render_list/searchOrderPackageList';
const ERP_TABS = ['waitProcess', 'waitShip', 'submitPlatform', 'waitReceiverConfirm', 'isolation', 'closed'];
const ORDER_CACHE_MS = 5 * 60 * 1000;
const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Bangkok';

let orderCache = { at: 0, key: '', data: null };

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\s\-—_]/g, '');
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function dateKeyIn(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function hourIn(date, timeZone) {
  const h = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    hour12: false,
  }).format(date);
  return Number(h) % 24;
}

function parseMiaoshouTime(s) {
  const str = String(s || '').trim();
  if (!str) return null;
  const iso = str.replace(' ', 'T');
  const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : iso + '+08:00');
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtCN(d) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const m = {};
  for (const p of parts) m[p.type] = p.value;
  return `${m.year}-${m.month}-${m.day} ${m.hour}:${m.minute}:${m.second}`;
}

async function fetchTab(tab, from, to) {
  const body = new URLSearchParams({
    pageSize: '500',
    page: '1',
    appPackageTab: tab,
    sortField: 'gmtOrderStart',
    sortType: 'desc',
    waitProcessTab: 'all',
    supplierProcessStatus: 'all',
    isLogisticsCompanyGroupMode: '1',
    source: 'orderProcess',
    priceType: 'profit',
    gmtOrderStartFrom: from,
    gmtOrderStartTo: to,
  });
  const r = await fetch(ERP_API, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!r.ok) throw new Error('HTTP_' + r.status);
  const j = await r.json();
  if (!j || j.result !== 'success') throw new Error('RESULT_' + ((j && j.result) || 'ERR'));
  return (j.packageList || []).slice(0, 500);
}

async function collectOrders(profile) {
  const now = new Date();
  const from = fmtCN(new Date(now.getTime() - 48 * 3600 * 1000));
  const to = fmtCN(new Date(now.getTime() + 12 * 3600 * 1000));
  const map = new Map();
  const failures = [];

  await Promise.all(
    ERP_TABS.map(async (tab) => {
      try {
        const list = await fetchTab(tab, from, to);
        for (const p of list) {
          const id = String((p && p.opOrderPackageId) || '');
          if (id && !map.has(id)) map.set(id, p);
        }
      } catch (e) {
        failures.push({ tab, error: String((e && e.message) || e).slice(0, 80) });
      }
    })
  );

  const all = [...map.values()];
  if (!all.length && failures.length === ERP_TABS.length) {
    return { ok: false, error: 'ERP_FAILED', failures };
  }

  const profileShop = norm(profile && profile.shopName);
  const selected = profileShop
    ? all.filter((p) => {
        const s = norm(p.shopName || p.platformShopName || p.shopNick);
        return !!s && (profileShop.includes(s) || s.includes(profileShop));
      })
    : [];

  const packages = selected.length ? selected : all;
  const shops = [...new Set(all.map((p) => p.shopName || p.platformShopName || p.shopNick).filter(Boolean))];
  const tz = LOCAL_TZ;
  const todayKey = dateKeyIn(now, tz);
  const yesterdayKey = dateKeyIn(new Date(now.getTime() - 24 * 3600 * 1000), tz);
  const today = { count: 0, gmv: 0 };
  const yesterday = { count: 0, gmv: 0 };
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, gmv: 0, orders: 0 }));
  const products = new Map();
  let currency = 'THB';
  let site = '';
  let shopFiltered = selected.length > 0;

  for (const p of packages) {
    const info = p.orderInfo || {};
    const time = parseMiaoshouTime(info.gmtOrderStart || info.gmtCreate || p.gmtOrderStart || p.gmtCreate);
    const amount = Number(info.payAmount || info.orderAmount || info.productAmount || 0) || 0;
    if (info.currency) currency = String(info.currency).toUpperCase();
    if (info.site) site = String(info.site).toUpperCase();
    if (!time) continue;
    const key = dateKeyIn(time, tz);
    if (key === todayKey) {
      today.count++;
      today.gmv += amount;
      const h = hourIn(time, tz);
      hourly[h].orders++;
      hourly[h].gmv += amount;

      const items = p.items && typeof p.items === 'object' ? Object.values(p.items) : [];
      for (const it of items) {
        const id = String(it.platformItemId || it.platformSkuId || it.title || '');
        if (!id) continue;
        const qty = Number(it.quantity) || 0;
        const line =
          Number(it.discountedAmount) ||
          (Number(it.discountedPrice) || 0) * (qty || 1) ||
          0;
        const cur =
          products.get(id) || {
            id,
            title: String(it.title || ''),
            sku: String(it.skuSubName || ''),
            img: String(it.originalPicUrl || it.picUrlThumb || it.picUrl || ''),
            units: 0,
            gmv: 0,
          };
        cur.units += qty;
        cur.gmv += line;
        products.set(id, cur);
      }
    } else if (key === yesterdayKey) {
      yesterday.count++;
      yesterday.gmv += amount;
    }
  }

  const topProducts = [...products.values()]
    .sort((a, b) => b.gmv - a.gmv)
    .slice(0, 5);

  return {
    ok: true,
    source: 'erp',
    from,
    to,
    today,
    yesterday,
    hourly,
    topProducts,
    currency,
    site,
    shops,
    shopFiltered,
    failures,
  };
}

async function fetchErpOrders(profile, force = false) {
  const key = String((profile && (profile.shopName || profile.sellerId)) || '');
  if (
    !force &&
    orderCache.data &&
    orderCache.key === key &&
    Date.now() - orderCache.at < ORDER_CACHE_MS
  ) {
    return orderCache.data;
  }
  const data = await collectOrders(profile);
  orderCache = { at: Date.now(), key, data };
  return data;
}

// 订单数据：TK 优先，失败自动回退妙手
export async function fetchTodayOrders(profile, force = false) {
  let tkError = '';
  try {
    const tk = await fetchTkOrders(profile, force);
    if (tk && tk.ok) return tk;
    tkError = (tk && tk.error) || 'TK_EMPTY';
  } catch (e) {
    tkError = String((e && e.message) || e).slice(0, 60);
  }

  const erp = await fetchErpOrders(profile, force);
  return Object.assign({}, erp, { source: 'erp', tkError });
}

function localDay() {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .replace(/\//g, '-');
}

export async function buildBigscreen(profile, opts = {}) {
  const p = profile || (await getShopProfile());
  if (!p || !p.sellerId) return { ok: false, error: 'NO_SHOP' };

  const [ads, wallet, erp, seckill, ratings, missions, orders] = await Promise.all([
    fetchAdsToday(p, localDay()).catch(() => null),
    fetchWallet(p).catch(() => null),
    fetchErpCounts().catch(() => null),
    fetchSeckill(p).catch(() => null),
    fetchUnrepliedRatings().catch(() => null),
    fetchMissions().catch(() => null),
    fetchTodayOrders(p, !!opts.force).catch((e) => ({ ok: false, error: String((e && e.message) || e) })),
  ]);

  return {
    ok: true,
    at: new Date().toISOString(),
    shop: p,
    ads,
    wallet,
    erp,
    seckill,
    ratings,
    missions,
    orders,
  };
}
