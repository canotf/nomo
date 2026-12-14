// TikTok 卖家后台订单聚合：今日/昨日 GMV、订单、小时趋势、Top 商品、订单状态
// 只使用当前浏览器登录态，时间按本机时区统计
import { getShopProfile } from './shop.js';

const LIST_API = 'https://seller.tiktokshopglobalselling.com/api/fulfillment/order/list';
const SVC_METHOD = 'FulfillmentSellerBackendApi_ListSellerOrder';
const PAGE_SIZE = 100;
const MAX_PAGES = 6;
const CACHE_MS = 5 * 60 * 1000;
const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Bangkok';

let cache = { at: 0, key: '', data: null };

const MAIN_STATUS = {
  100: '待付款',
  101: '待发货',
  102: '已发货',
  103: '已完成',
  104: '已取消',
  110: '待处理',
};

const STATUS_ROWS = [
  { code: 100, name: '待付款', cls: '' },
  { code: 101, name: '待发货', cls: 'cyan' },
  { code: 102, name: '已发货', cls: 'orange' },
  { code: 103, name: '已完成', cls: 'green' },
  { code: 104, name: '已取消', cls: 'red' },
];

const SITE_BY_CURRENCY = {
  THB: 'TH',
  VND: 'VN',
  MYR: 'MY',
  PHP: 'PH',
  IDR: 'ID',
  SGD: 'SG',
  GBP: 'UK',
  USD: 'US',
  SAR: 'SA',
};

function normShop(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\s\-—_]/g, '');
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

function pad2(n) {
  return String(n).padStart(2, '0');
}

function startOfLocalDay(offsetDays = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d;
}

function buildCancelDays(dayCount) {
  const days = [];
  const map = dayCount || new Map();
  for (let i = 6; i >= 0; i--) {
    const d = startOfLocalDay(-i);
    const key = dateKeyIn(d, LOCAL_TZ);
    days.push({
      key,
      label: `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      count: map.get(key) || 0,
      today: i === 0,
    });
  }
  return days;
}

function emptyCancelled() {
  return {
    total: 0,
    days: buildCancelDays(new Map()),
    today: 0,
    last7: 0,
    topReason: null,
    failures: [],
  };
}

function toDate(v) {
  if (v == null || v === '') return null;
  const str = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(str)) {
    let n = Number(str);
    if (!Number.isFinite(n)) return null;
    if (n > 1e14) n = Math.floor(n / 1000); // 微秒
    else if (n > 1e12) n = Math.floor(n); // 毫秒
    else if (n > 1e9) n = Math.floor(n * 1000); // 秒
    else return null;
    const d = new Date(n);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(str.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

function pickModule(v) {
  return Array.isArray(v) ? v[0] || {} : v || {};
}

function moneyValue(m) {
  if (!m) return null;
  const n = Number(m.price_val);
  if (Number.isFinite(n)) return n;
  const raw = String(m.format_price || '').replace(/[^\d.-]/g, '');
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
}

function currencyOf(m, fallback) {
  if (m && m.currency) return String(m.currency).toUpperCase();
  return fallback;
}

function imageOf(sku) {
  const im = (sku && sku.product_image) || {};
  const list = im.thumb_url_list || im.url_list || [];
  let url = list[0] || '';
  if (url.startsWith('//')) url = 'https:' + url;
  return url;
}

function mainStatusOf(order) {
  const mod = Array.isArray(order.order_status_module) ? order.order_status_module[0] : order.order_status_module;
  const n = Number(mod && (mod.main_order_status || mod.main_sub_order_status));
  return Number.isFinite(n) ? n : 0;
}

function orderInfo(order) {
  const trade = pickModule(order.trade_order_module);
  const price = pickModule(order.price_module);
  const grand = price.grand_total || (price.payment_info && price.payment_info.grand_total) || null;
  const create = toDate(trade.create_time || order.main_order_create_time);
  const pay = toDate(trade.payment_time || order.payment_time);
  const status = mainStatusOf(order);
  const skus = Array.isArray(order.sku_module) ? order.sku_module : [];
  return {
    id: String(order.main_order_id || ''),
    create,
    pay,
    status,
    total: moneyValue(grand) || 0,
    currency: currencyOf(grand, ''),
    skus,
  };
}

function buildSkus(order, info) {
  const list = [];
  let totalQty = 0;
  for (const sku of info.skus) {
    const qty = Number(sku.quantity) || 1;
    const unit = moneyValue(sku.sku_unit_price) || 0;
    const line = moneyValue(sku.sku_total_price);
    list.push({
      id: String(sku.product_id || sku.sku_id || sku.product_name || ''),
      skuId: String(sku.sku_id || ''),
      title: String(sku.product_name || ''),
      sku: String(sku.sku_name || sku.seller_sku_name || ''),
      img: imageOf(sku),
      units: qty,
      gmv: line != null ? line : unit * qty,
      allocated: line == null || line === 0,
    });
    totalQty += qty;
  }

  // 行金额缺失或为 0 时，用订单实付按件数分摊
  const lineSum = list.reduce((s, it) => s + (it.gmv || 0), 0);
  if (info.total > 0 && lineSum <= 0 && totalQty > 0) {
    for (const it of list) it.gmv = (info.total * it.units) / totalQty;
  }
  return list;
}

async function fetchPage(profile, offset, tab = '0', count = PAGE_SIZE) {
  const seller = String((profile && profile.sellerId) || '');
  const qs = new URLSearchParams({
    locale: 'zh-CN',
    language: 'zh-CN',
    oec_seller_id: seller,
    seller_id: seller,
    aid: '6556',
    app_name: 'i18n_ecom_shop',
  });
  const body = {
    offset,
    count,
    pagination_type: 0,
    sort_info: '2',
    search_condition: {
      condition_list: {
        search_tab: { value: [String(tab)] },
      },
    },
    search_cursor: '',
  };
  const r = await fetch(`${LIST_API}?${qs.toString()}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-svc-method': SVC_METHOD,
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error('TK_HTTP_' + r.status);
  const j = await r.json();
  if (!j || j.code !== 0) {
    const code = j && j.code;
    if (code === 98001002) throw new Error('TK_LOGIN');
    throw new Error('TK_' + (code || 'ERR'));
  }
  const data = j.data || {};
  return {
    list: data.main_orders || data.mainOrders || [],
    total: Number(data.total_count || data.total || 0) || 0,
  };
}

// 五个状态 Tab 的总数（不只看近两天，和卖家后台顶部 Tab 一致）
async function fetchStatusCounts(profile) {
  const rows = await Promise.all(
    STATUS_ROWS.map(async (row) => {
      try {
        const res = await fetchPage(profile, 0, String(row.code), 1);
        return { name: row.name, count: Number(res.total) || 0 };
      } catch (e) {
        return { name: row.name, count: 0, error: String((e && e.message) || e).slice(0, 40) };
      }
    })
  );
  return rows;
}

// 已取消订单：累计总数 + 近 7 天按取消时间统计 + 主要原因
async function fetchCancelledDaily(profile) {
  const startMs = startOfLocalDay(-6).getTime();
  const breakMs = startOfLocalDay(-10).getTime();
  const dayCount = new Map();
  const reasons = new Map();
  const failures = [];
  let total = 0;

  for (let page = 0; page < 3; page++) {
    try {
      const res = await fetchPage(profile, page * PAGE_SIZE, '104', PAGE_SIZE);
      total = res.total;
      if (!res.list.length) break;
      let oldest = Infinity;
      for (const o of res.list) {
        const info = orderInfo(o);
        const rev = pickModule(o.reverse_module);
        const ctime = toDate(rev.cancelled_time || rev.refund_time) || info.create;
        if (info.create) oldest = Math.min(oldest, info.create.getTime());
        if (!ctime) continue;
        if (ctime.getTime() >= startMs) {
          const key = dateKeyIn(ctime, LOCAL_TZ);
          dayCount.set(key, (dayCount.get(key) || 0) + 1);
          const reason = String(rev.reverse_reason || '').trim();
          if (reason) reasons.set(reason, (reasons.get(reason) || 0) + 1);
        }
      }
      if (oldest < breakMs) break;
      if (res.list.length < PAGE_SIZE) break;
      if (total && (page + 1) * PAGE_SIZE >= total) break;
    } catch (e) {
      failures.push({ page, error: String((e && e.message) || e).slice(0, 60) });
      break;
    }
  }

  const days = buildCancelDays(dayCount);
  const todayKey = dateKeyIn(new Date(), LOCAL_TZ);
  const top = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    total,
    days,
    today: dayCount.get(todayKey) || 0,
    last7: days.reduce((s, d) => s + d.count, 0),
    topReason: top ? { name: top[0], count: top[1] } : null,
    failures,
  };
}

async function collect(profile) {
  const map = new Map();
  let total = 0;
  const failures = [];
  const statusPromise = fetchStatusCounts(profile).catch(() => null);
  const cancelledPromise = fetchCancelledDaily(profile).catch(() => null);

  for (let page = 0; page < MAX_PAGES; page++) {
    const offset = page * PAGE_SIZE;
    try {
      const res = await fetchPage(profile, offset);
      total = res.total;
      if (!res.list.length) break;
      for (const o of res.list) {
        const id = String((o && o.main_order_id) || '');
        if (id && !map.has(id)) map.set(id, o);
      }
      const dates = res.list.map((o) => orderInfo(o).create).filter(Boolean);
      if (dates.length) {
        const oldest = Math.min(...dates.map((d) => d.getTime()));
        if (oldest < startOfLocalDay(-1).getTime()) break;
      }
      if (res.list.length < PAGE_SIZE) break;
      if (total && offset + res.list.length >= total) break;
    } catch (e) {
      failures.push({ page, error: String((e && e.message) || e).slice(0, 60) });
      break;
    }
  }

  const orders = [...map.values()];
  const statusTabs = await statusPromise;
  const cancelled = (await cancelledPromise) || emptyCancelled();
  const cancelTab = Array.isArray(statusTabs) ? statusTabs.find((r) => r.name === '已取消') : null;
  if (!cancelled.total && cancelTab) cancelled.total = cancelTab.count;
  if (!orders.length) {
    if (failures.length) {
      const err = failures[0].error;
      return { ok: false, error: err, failures };
    }
    return {
      ok: true,
      source: 'tk',
      today: { count: 0, gmv: 0 },
      yesterday: { count: 0, gmv: 0 },
      hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, gmv: 0, orders: 0 })),
      topProducts: [],
      status: statusTabs || STATUS_ROWS.map((r) => ({ name: r.name, count: 0 })),
      cancelled,
      currency: 'THB',
      site: '',
      total: 0,
      failures,
    };
  }

  const now = Date.now();
  const todayKey = dateKeyIn(new Date(now), LOCAL_TZ);
  const yesterdayKey = dateKeyIn(new Date(now - 86400000), LOCAL_TZ);
  const today = { count: 0, gmv: 0 };
  const yesterday = { count: 0, gmv: 0 };
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, gmv: 0, orders: 0 }));
  const products = new Map();
  const statusCount = new Map();
  let currency = '';

  for (const o of orders) {
    const info = orderInfo(o);
    const statusName = MAIN_STATUS[info.status] || '其他';
    statusCount.set(statusName, (statusCount.get(statusName) || 0) + 1);

    if (!currency && info.currency) currency = info.currency;

    // 未付款 / 已取消不计入 GMV；其余以支付时间优先，缺失时退回创建时间
    const paid = info.status !== 104 && info.status !== 100;
    const time = info.pay || info.create;
    if (!paid || !time) continue;

    const key = dateKeyIn(time, LOCAL_TZ);
    const amount = Number(info.total) || 0;
    const bucket = key === todayKey ? today : key === yesterdayKey ? yesterday : null;
    if (!bucket) continue;

    bucket.count++;
    bucket.gmv += amount;

    if (key === todayKey) {
      const h = hourIn(time, LOCAL_TZ);
      hourly[h].orders++;
      hourly[h].gmv += amount;

      for (const it of buildSkus(o, info)) {
        if (!it.id) continue;
        const cur = products.get(it.id) || {
          id: it.id,
          title: it.title,
          sku: it.sku,
          img: it.img,
          units: 0,
          gmv: 0,
          skuSet: new Set(),
        };
        if (it.sku) cur.skuSet.add(it.sku);
        cur.units += it.units;
        cur.gmv += it.gmv;
        products.set(it.id, cur);
      }
    }
  }

  const topProducts = [...products.values()]
    .map((p) => ({
      id: p.id,
      title: p.title,
      sku: p.sku,
      skuCount: p.skuSet ? p.skuSet.size : 0,
      img: p.img,
      units: p.units,
      gmv: p.gmv,
    }))
    .sort((a, b) => b.gmv - a.gmv || b.units - a.units)
    .slice(0, 5);

  let status = STATUS_ROWS.map((row) => ({
    name: row.name,
    count: statusCount.get(row.name) || 0,
  }));
  const other = statusCount.get('其他') || 0;
  if (other) status.push({ name: '其他', count: other });
  const extraPending = statusCount.get('待处理') || 0;
  if (extraPending) status.push({ name: '待处理', count: extraPending });

  // 顶部 Tab 的总数更完整（不受近两天窗口限制）
  if (Array.isArray(statusTabs) && statusTabs.some((r) => !r.error)) {
    status = statusTabs.map((r) => ({ name: r.name, count: r.count }));
  }

  return {
    ok: true,
    source: 'tk',
    today,
    yesterday,
    hourly,
    topProducts,
    status,
    cancelled,
    currency: currency || 'THB',
    site: SITE_BY_CURRENCY[currency] || '',
    total,
    failures,
  };
}

export async function fetchTkOrders(profile, force = false) {
  const p = profile || (await getShopProfile());
  if (!p || !p.sellerId) return { ok: false, error: 'NO_SHOP' };

  const key = `tk:${p.sellerId}`;
  if (!force && cache.data && cache.key === key && Date.now() - cache.at < CACHE_MS) {
    return cache.data;
  }

  const data = await collect(p);
  cache = { at: Date.now(), key, data };
  return data;
}
