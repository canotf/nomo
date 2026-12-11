// 弹窗数据聚合（纯浏览器内 fetch，不依赖后台服务）
import { fetchAdsToday, fetchWallet, fetchErpCounts } from './report.js';
import { getShopProfile } from './shop.js';
import { fetchUnrepliedRatings } from './ratings.js';
import { fetchMissions } from './missions.js';

const SELLER_API = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1/promotion/flash_sale/list';

export async function fetchSeckill(profile) {
  const p = profile || (await getShopProfile());
  const seller = p && p.sellerId;
  if (!seller) return { ok: false, error: 'NO_SHOP', items: [] };
  const qs = `index=0&page_size=100&status=2&locale=zh-CN&language=zh-CN&oec_seller_id=${seller}&seller_id=${seller}&aid=6556&app_name=i18n_ecom_shop&device_platform=web`;
  try {
    const r = await fetch(`${SELLER_API}?${qs}`, { credentials: 'include', headers: { accept: 'application/json' } });
    const j = await r.json();
    if (!j || j.code !== 0) return { ok: false, error: `API_${(j && j.code) || 'ERR'}`, items: [] };
    const list = (j.data && (j.data.flash_sales || j.data.list)) || [];
    const now = Date.now();
    const items = list
      .filter((it) => Number(it.promotion_status) === 2)
      .map((it) => {
        const end = Number((it.period && it.period.end_time) || 0);
        return { id: String(it.promotion_id || ''), name: it.promotion_name || '', end, dueInMs: end * 1000 - now };
      })
      .filter((it) => it.dueInMs > 0)
      .sort((a, b) => a.dueInMs - b.dueInMs);
    return { ok: true, items };
  } catch (e) {
    return { ok: false, error: String(e.message || e).slice(0, 80), items: [] };
  }
}

export async function buildDashboard(shopName) {
  const p = await getShopProfile();
  const [ads, wallet, erp, seckill, ratings, missions] = await Promise.all([
    fetchAdsToday(p).catch(() => null),
    fetchWallet(p).catch(() => null),
    fetchErpCounts().catch(() => null),
    fetchSeckill(p),
    fetchUnrepliedRatings().catch(() => null),
    fetchMissions().catch(() => null),
  ]);
  return {
    at: new Date().toISOString(),
    shop: (p && p.shopName) || shopName || null,
    sellerId: (p && p.sellerId) || null,
    adsAccountId: (p && p.adsAccountId) || null,
    ads,
    wallet,
    erp,
    seckill,
    ratings,
    missions,
  };
}
