// 售后（退货退款）数量：等待商家处理 800 / 等待 TikTok 处理 900
import { getShopProfile } from './shop.js';

const BASE = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1/reverse';

async function countTab(seller, tab) {
  const qs = `locale=zh-CN&language=zh-CN&oec_seller_id=${seller}&aid=6556&app_name=i18n_ecom_shop`;
  const r = await fetch(`${BASE}/component/orders/list?${qs}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      search_condition: { tab: { str_value_list: [tab] } },
      pagination_type: 0,
      offset: 0,
      count: 1,
      component_version: 'hit_ui_opt',
    }),
  });
  const j = await r.json();
  if (!j || j.code !== 0) return null;
  const d = j.data || {};
  const n = d.total ?? d.total_count ?? d.count;
  return Number.isFinite(Number(n)) ? Number(n) : null;
}

export async function fetchReturnCounts() {
  const p = await getShopProfile();
  const seller = p && p.sellerId;
  if (!seller) return { ok: false, error: 'NO_SHOP' };
  try {
    const [merchant, platform] = await Promise.all([countTab(seller, '800'), countTab(seller, '900')]);
    if (merchant === null || platform === null) return { ok: false, error: 'API_FAILED' };
    return { ok: true, merchant, platform, at: new Date().toISOString() };
  } catch (e) {
    return { ok: false, error: String(e.message || e).slice(0, 80) };
  }
}
