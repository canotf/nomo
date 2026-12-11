// 评价：未回复数量 + 最近几条（卖家后台评价列表）
import { getShopProfile } from './shop.js';

const LIST_API = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1/review/biz_backend/list';
const DETAIL_API = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1/review/biz_backend/detail';
const ORDER_API = 'https://seller.tiktokshopglobalselling.com/api/fulfillment/order/get';

function query(seller) {
  return `locale=zh-CN&language=zh-CN&oec_seller_id=${seller}&seller_id=${seller}&aid=6556&app_name=i18n_ecom_shop`;
}

function pickImg(obj) {
  const o = obj || {};
  return (o.url_list || [])[0] || (o.thumb_url_list || [])[0] || '';
}

function shapeItem(r) {
  const pi = r.product_info || {};
  return {
    id: String(r.main_review_id || ''),
    star: Number(r.star_level) || 0,
    product: String(pi.product_name || ''),
    sku: String(pi.sku_specification || ''),
    text: String(r.review_text || ''),
    user: String(r.user_name || ''),
    orderId: String(r.order_id || ''),
    productImg: pickImg(pi.img),
    hasImgs: !!r.has_imgs,
    reviewTime: Number(r.review_time || 0),
    images: [],
  };
}

function shape(j) {
  const data = (j && j.data) || {};
  return { count: Number(data.total || 0), items: (data.list || []).map(shapeItem) };
}

// 后台直连拿不到 Cookie 时，借已打开的卖家页面再查一次
async function fetchJson(url, init) {
  try {
    const r = await fetch(url, Object.assign({ credentials: 'include' }, init || {}));
    const j = await r.json();
    if (j && j.code === 0) return j;
  } catch (e) {
    /* 试页面 */
  }

  try {
    if (chrome.scripting && chrome.scripting.executeScript) {
      const tabs = await chrome.tabs.query({
        url: ['https://seller.tiktokshopglobalselling.com/*', 'https://*.tiktokshopglobalselling.com/*'],
      });
      if (tabs.length && tabs[0].id) {
        const [res] = await chrome.scripting.executeScript({
          target: { tabId: tabs[0].id },
          func: async (u, opt) => {
            try {
              const r = await fetch(u, Object.assign({ credentials: 'include' }, opt || {}));
              const j = await r.json();
              return j && j.code === 0 ? j : null;
            } catch (e) {
              return null;
            }
          },
          args: [url, init || {}],
        });
        const j = res && res.result;
        if (j) return j;
      }
    }
  } catch (e) {
    /* ignore */
  }
  return null;
}

// 有图评价：列表只有 has_imgs，图片要再查 detail 的 main_review.imgs
async function attachImages(seller, items) {
  const targets = items.filter((x) => x.hasImgs).slice(0, 3);
  for (const it of targets) {
    const url = `${DETAIL_API}?${query(seller)}&review_id=${encodeURIComponent(it.id)}`;
    const j = await fetchJson(url);
    const imgs = (j && j.data && j.data.main_review && j.data.main_review.imgs) || [];
    it.images = imgs
      .map(pickImg)
      .filter(Boolean)
      .slice(0, 3);
  }
}

// 订单总金额：卖家后台订单详情接口（main_order_id 要数组）
async function attachOrderTotals(seller, items) {
  for (const it of items.slice(0, 3)) {
    if (!it.orderId) continue;
    const url = `${ORDER_API}?aid=4068&locale=zh-CN&oec_seller_id=${seller}&seller_id=${seller}`;
    const j = await fetchJson(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ main_order_id: [it.orderId] }),
    });
    const mo = j && j.data && j.data.main_order && j.data.main_order[0];
    const gt = mo && mo.price_module && mo.price_module.grand_total;
    it.orderTotal = gt ? String(gt.format_price || `${gt.symbol || ''}${gt.price_val || ''}`) : '';
  }
}

async function listReviews(seller, body, withMedia) {
  const url = `${LIST_API}?${query(seller)}`;
  const j = await fetchJson(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!j) return null;
  const out = shape(j);
  if (withMedia) {
    await attachImages(seller, out.items);
    await attachOrderTotals(seller, out.items);
  }
  return out;
}

/**
 * 未回复评价（is_replied=false）
 * @param {{withMedia?: boolean}} opts withMedia=true 时补查评价图片（飞书卡片用）
 */
export async function fetchUnrepliedRatings(opts = {}) {
  const p = await getShopProfile();
  const seller = p && p.sellerId;
  if (!seller) return { ok: false, error: 'NO_SHOP' };

  const out = await listReviews(seller, { is_replied: false, page: 1, size: 3 }, !!opts.withMedia);
  if (!out) return { ok: false, error: 'FAILED' };
  return { ok: true, ...out, at: new Date().toISOString() };
}

/**
 * 最近一条评价（不看是否回复，用于设置页测试飞书卡片）
 */
export async function fetchLatestRatings(opts = {}) {
  const p = await getShopProfile();
  const seller = p && p.sellerId;
  if (!seller) return { ok: false, error: 'NO_SHOP' };

  const out = await listReviews(seller, { page: 1, size: 1 }, !!opts.withMedia);
  if (!out) return { ok: false, error: 'FAILED' };
  return { ok: true, ...out, at: new Date().toISOString() };
}
