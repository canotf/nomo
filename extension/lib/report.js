// 日报数据采集（纯浏览器内 fetch，不依赖后台）
// 只采当前这个浏览器登录的店铺；店铺/广告账号由 lib/shop.js 动态识别
import { getShopProfile } from './shop.js';

const ADS_API = 'https://ads.tiktok.com/api/oec_shopping/v1/oec/stat/';
const SELLER_ADS = 'https://seller.tiktokshopglobalselling.com/oec_ads';
const ERP_API = 'https://erp.91miaoshou.com/api/order/package/render_list/searchOrderPackageList';

function todayInBangkok() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date())
    .replace(/\//g, '-');
}

// 卖家后台的广告代理接口（不需要登录 ads.tiktok.com）
export async function sellerAdsPost(pathname, p, body, withAdv) {
  const qs = `locale=zh&language=zh&oec_seller_id=${p.sellerId}${withAdv ? `&aadvid=${p.adsAccountId}` : ''}`;
  const r = await fetch(`${SELLER_ADS}${pathname}?${qs}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
}

async function adsPost(pathname, p, body) {
  const qs = `locale=en&language=en&oec_seller_id=${p.sellerId}&aadvid=${p.adsAccountId}&bc_id=${p.bcId || ''}`;
  const r = await fetch(`${ADS_API}${pathname}?${qs}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
}

function adsShape(s) {
  return {
    cost: s.cost,
    orders: s.onsite_roi2_shopping_sku,
    cpo: s.cost_per_onsite_roi2_shopping_sku,
    revenue: s.onsite_roi2_shopping_value,
    roi: s.onsite_roi2_shopping,
  };
}

export async function fetchAdsToday(profile, dayOverride) {
  const p = profile || (await getShopProfile());
  if (!p || !p.sellerId) return { error: 'NO_SHOP' };

  const day = dayOverride || todayInBangkok();
  const body = {
    query_list: ['cost', 'onsite_roi2_shopping_sku', 'cost_per_onsite_roi2_shopping_sku', 'onsite_roi2_shopping_value', 'onsite_roi2_shopping'],
    start_time: day,
    end_time: day,
    campaign_shop_automation_type: 2,
    external_type_list: ['307', '304', '305'],
  };

  // 1) 优先走卖家后台（用户不登录广告后台也能出数据）
  if (p.adsAccountId) {
    try {
      const j = await sellerAdsPost('/shopping/v1/oec/stat/post_overview_stat', p, body, true);
      const s = j && j.code === 0 && j.data && j.data.statistics;
      if (s) return adsShape(s);
    } catch (e) {
      /* 试 ADS */
    }
  }

  // 2) 退回 ads.tiktok.com
  if (!p.adsAccountId) return { error: 'NO_ADS' };
  const j = await adsPost('post_overview_stat', p, body);
  if (!j || j.code !== 0) {
    if (j && j.code === 3) return { error: 'NO_BC' };
    return { error: `GMV_${(j && j.code) || 'ERR'}` };
  }
  return adsShape((j.data && j.data.statistics) || {});
}

async function paIdFor(p) {
  try {
    const r = await fetch('https://ads.tiktok.com/pa/api/spider/query_payment_account', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-requested-with': 'XMLHttpRequest' },
      body: JSON.stringify({ Context: { platform: 1, adv_id: p.adsAccountId, bc_id: p.bcId || '' }, module_list: [0, 3] }),
    });
    const j = await r.json();
    return String((j.data && j.data.pa_info && j.data.pa_info.pa_id) || '');
  } catch (e) {
    return '';
  }
}

async function adsPaPost(pathname, body) {
  const r = await fetch(`https://ads.tiktok.com${pathname}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'XMLHttpRequest', 'accept-language': 'en' },
    body: JSON.stringify(body),
  });
  return r.json();
}

async function walletSelf(p, paId) {
  const j = await adsPaPost('/pa/api/common/query/payment/query_payment_summary', {
    adv_id: p.adsAccountId,
    pa_id: paId,
    currency: 'USD',
    display_option: [1],
    options: [7, 11, 13],
    Context: { adv_id: p.adsAccountId, pa_id: paId, platform: 1, bc_id: p.bcId || '' },
  });
  const bal = j && j.code === 0 && j.data && j.data.pa_full_balance && j.data.pa_full_balance.sum_cash_balance;
  return bal ? `${bal.total_amount} ${(bal.currency && bal.currency.currency) || 'USD'}` : null;
}

async function walletAgency(p, paId) {
  // 代理商模式：bc_id 必须留空（带上会报 3100000）
  const j = await adsPaPost('/pa/api/common/show/payment/query_budget', {
    Context: { platform: 1, pa_id: paId, adv_id: p.adsAccountId, bc_id: '' },
  });
  const b = j && j.code === 0 && j.data && j.data.budget_data;
  return b && b.remaining_budget ? `${b.remaining_budget} USD` : null;
}

// 卖家后台的余额查询（自助店可用，不需要登录 ADS）
async function sellerWallet(p) {
  let paId = '';
  try {
    const pa = await sellerAdsPost(
      '/pa/api/spider/query_payment_account/',
      p,
      { Context: { platform: 5, adv_id: p.adsAccountId, bc_id: p.bcId || '' }, module_list: [0, 3] },
      false
    );
    paId = String((pa && pa.data && pa.data.pa_info && pa.data.pa_info.pa_id) || '');
  } catch (e) {
    /* ignore */
  }
  if (!paId) return { paId: '', bal: null };

  try {
    const j = await sellerAdsPost(
      '/pa/api/common/query/payment/query_payment_summary',
      p,
      {
        adv_id: p.adsAccountId,
        pa_id: paId,
        currency: 'USD',
        display_option: [1],
        options: [7, 11, 13],
        Context: { adv_id: p.adsAccountId, pa_id: paId, platform: 5, bc_id: p.bcId || '' },
      },
      false
    );
    const bal = j && j.code === 0 && j.data && j.data.pa_full_balance && j.data.pa_full_balance.sum_cash_balance;
    return {
      paId,
      bal: bal ? `${bal.total_amount} ${(bal.currency && bal.currency.currency) || 'USD'}` : null,
    };
  } catch (e) {
    return { paId, bal: null };
  }
}

export async function fetchWallet(profile) {
  const p = profile || (await getShopProfile());
  if (!p || !p.adsAccountId) return null;

  const sw = await sellerWallet(p).catch(() => ({ paId: '', bal: null }));
  const swVal = sw.bal ? parseFloat(sw.bal) : NaN;
  const agency = p.managed || p.gmvMode === 'agency';

  // 代理商开户：余额只能走 ADS（卖家后台没有财务权限）
  if (agency) {
    const paId = sw.paId || (await paIdFor(p));
    const ads =
      (await walletAgency(p, paId).catch(() => null)) || (await walletSelf(p, paId).catch(() => null));
    return ads || (Number.isFinite(swVal) && swVal > 0 ? sw.bal : null);
  }

  // 自助开户：卖家后台直接能查到余额
  if (Number.isFinite(swVal) && swVal > 0) return sw.bal;

  const paId = sw.paId || (await paIdFor(p));
  const ads = (await walletSelf(p, paId).catch(() => null)) || (await walletAgency(p, paId).catch(() => null));
  return ads || sw.bal;
}

// 妙手订单计数（只有登录了 ERP 的窗口能取到）
export async function fetchErpCounts() {
  const tabs = {
    waitProcess: '待打单',
    waitShip: '待发货',
    submitPlatform: '交运',
    waitReceiverConfirm: '已发货',
  };
  const out = {};
  for (const [tab, label] of Object.entries(tabs)) {
    try {
      const body = new URLSearchParams({
        pageSize: '1',
        page: '1',
        appPackageTab: tab,
        sortField: 'gmtOrderStart',
        sortType: 'desc',
        waitProcessTab: 'all',
        supplierProcessStatus: 'all',
        isLogisticsCompanyGroupMode: '1',
        source: 'orderProcess',
        priceType: 'profit',
      });
      const r = await fetch(ERP_API, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      const j = await r.json();
      if (!j || j.result !== 'success') return null;
      out[label] = j.total;
    } catch (e) {
      return null;
    }
  }
  return out;
}

export async function buildShopReport(shopName) {
  const parts = [];
  const p = await getShopProfile();
  const ads = await fetchAdsToday(p).catch(() => null);
  const wallet = await fetchWallet(p).catch(() => null);

  parts.push(`【${(p && p.shopName) || shopName || '店铺'}】${new Date().toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })}（北京）`);
  if (ads && !ads.error) {
    parts.push(`今日广告：花费 ${ads.cost} / 订单 ${ads.orders} / 收入 ${ads.revenue} / ROI ${ads.roi}`);
  } else {
    const why = ads && ads.error === 'NO_ADS' ? '（先打开一次广告后台）' : ads && ads.error ? `（${ads.error}）` : '';
    parts.push(`今日广告：读取失败${why}`);
  }
  if (wallet) parts.push(`余额：${wallet}`);

  const erp = await fetchErpCounts().catch(() => null);
  if (erp) parts.push(`妙手订单：待打单 ${erp['待打单']} / 待发货 ${erp['待发货']} / 交运 ${erp['交运']} / 已发货 ${erp['已发货']}`);

  return parts.join('\n');
}
