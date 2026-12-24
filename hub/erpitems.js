'use strict';
// 妙手 ERP 店铺产品数据（erp.91miaoshou.com 内部接口，只读）——中台直连版
// Cookie 由插件经 /api/erp/auth 上报（仅内存，不落库/不写日志）。
// 实测（2026-12）：接口无签名，Cookie 即可调；请求体为 x-www-form-urlencoded。
//
// 与我们系统的店铺匹配：getShopList 返回 platformShopId（= TikTok sellerId），
// 与 shops 表的 seller_id 对上即同一店铺。
const ERP_HOST = 'https://erp.91miaoshou.com';
const ITEM_SEARCH = '/api/platform/tiktok/item/item/searchItemList';
const ITEM_STATUS_CNT = '/api/platform/tiktok/item/item/getItemStatusCntInfo';
const SHOP_LIST = '/api/auth/shop/getShopList';
const REQUEST_TIMEOUT_MS = 20000;

// 排序字段（实测有效）：gmtCreate/gmtModified/stock/originalPrice/sellCnt × asc/desc
const SORT_FIELDS = ['gmtCreate', 'gmtModified', 'stock', 'originalPrice', 'sellCnt'];
// 商品状态（实测自页面下拉）：onsale 在售 / forsale 仓库 / suspendSales 停售 / draft 草稿 / deleted 已删除
const ITEM_STATUS = ['onsale', 'forsale', 'suspendSales', 'draft', 'deleted'];

function erpHeaders(auth) {
  return {
    accept: 'application/json',
    'content-type': 'application/x-www-form-urlencoded',
    origin: ERP_HOST,
    referer: `${ERP_HOST}/tiktok/item/item`,
    'user-agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    cookie: String((auth && auth.cookie) || ''),
  };
}

/** form 编码：数组写成 shopId[0]=x&shopId[1]=y（与妙手页面请求一致） */
function formBody(params) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v == null) continue;
    if (Array.isArray(v)) v.forEach((x, i) => body.append(`${k}[${i}]`, x));
    else body.append(k, String(v));
  }
  return body.toString();
}

async function erpPost(pathname, auth, params) {
  const r = await fetch(`${ERP_HOST}${pathname}`, {
    method: 'POST',
    headers: erpHeaders(auth),
    body: formBody(params),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await r.text();
  let j = null;
  try {
    j = JSON.parse(text);
  } catch (e) {
    j = null;
  }
  if (!j) return null;
  if (j.result === 'fail') {
    // 「没有符合条件的记录」= 空结果，不算失败；原样返回由上层分流
    if (/没有符合条件的记录|无数据|not\s*found/i.test(String(j.reason || ''))) {
      return { ...j, result: 'success', itemList: [], empty: true };
    }
    return null;
  }
  if (j.result !== 'success') return null;
  return j;
}

/** 妙手绑定的 TikTok 店铺列表（platformShopId = TikTok sellerId） */
async function fetchErpShops(auth) {
  const j = await erpPost(SHOP_LIST, auth, {
    pageNo: 1,
    pageSize: 100000,
    platform: 'tiktok',
    includeShopeeGlobal: 0,
    excludeShopeeCnscShop: 0,
  });
  if (!j) return { shops: [], error: 'FAILED' };
  const shops = (j.shopList || []).map((s) => ({
    msShopId: String(s.shopId || ''),
    sellerId: String(s.platformShopId || ''),
    name: String(s.platformShopName || ''),
    site: String(s.site || ''),
    authStatus: String(s.authStatus || ''),
    status: String(s.status || ''),
    itemTotal: Number(s.itemTotal) || 0,
  }));
  return { shops, error: '' };
}

// searchItemList 的 shopId 是必填（空条件接口直接 fail），未指定时默认全部绑定店铺
let allShopIdsCache = { ids: [], at: 0 };
async function allShopIds(auth) {
  if (Date.now() - allShopIdsCache.at < 5 * 60 * 1000 && allShopIdsCache.ids.length) {
    return allShopIdsCache.ids;
  }
  const r = await fetchErpShops(auth).catch(() => ({ shops: [] }));
  const ids = (r.shops || []).map((s) => s.msShopId).filter(Boolean);
  if (ids.length) allShopIdsCache = { ids, at: Date.now() };
  return ids;
}

/**
 * 店铺产品搜索（服务端筛选 + 排序）。
 * opts: { shopIds[], title, platformItemId, skuNum, skuNumRp('eq'|'like'), sortField, sortType, status, page, pageSize }
 * 注：title/platformItemId/skuNum 都支持逗号分隔多个（官方筛选同款）。
 */
async function fetchErpItems(auth, opts) {
  const o = opts || {};
  const sortField = SORT_FIELDS.includes(o.sortField) ? o.sortField : '';
  const params = {
    status: ITEM_STATUS.includes(o.status) ? o.status : 'onsale',
    platformStatus: '',
    title: String(o.title || ''),
    titleType: 'multi',
    platformItemId: String(o.platformItemId || ''),
    skuNum: String(o.skuNum || ''),
    skuNumRp: o.skuNumRp === 'like' ? 'like' : 'eq',
    sortField,
    sortType: sortField ? (o.sortType === 'asc' ? 'asc' : 'desc') : '',
    publishShopStatus: 'published',
    pageNo: Math.max(1, Number(o.page) || 1),
    pageSize: Math.min(100, Math.max(10, Number(o.pageSize) || 20)),
  };
  const shopIds = (o.shopIds || []).map(String).filter(Boolean);
  if (shopIds.length) params.shopId = shopIds;
  else params.shopId = await allShopIds(auth); // 接口必填店铺，缺省 = 全部绑定店铺

  let j = await erpPost(ITEM_SEARCH, auth, params);
  if (!j) {
    await new Promise((r) => setTimeout(r, 1500));
    j = await erpPost(ITEM_SEARCH, auth, params);
  }
  if (!j) return { rows: [], total: 0, error: 'FAILED' };
  return {
    rows: (j.itemList || []).map(shapeItem),
    total: Number(j.total) || (j.itemList || []).length,
    error: '',
  };
}

/** 各状态计数（页面 Tab 用）；筛选条件与 search 一致（不含 status） */
async function fetchErpStatusCounts(auth, opts) {
  const o = opts || {};
  const params = {
    title: String(o.title || ''),
    titleType: 'multi',
    platformItemId: String(o.platformItemId || ''),
    skuNum: String(o.skuNum || ''),
    skuNumRp: o.skuNumRp === 'like' ? 'like' : 'eq',
    sortField: '',
    sortType: '',
    publishShopStatus: 'published',
  };
  const shopIds = (o.shopIds || []).map(String).filter(Boolean);
  if (shopIds.length) {
    params.shopId = shopIds;
    params.shopIds = shopIds;
  } else {
    const all = await allShopIds(auth);
    params.shopId = all;
    params.shopIds = all;
  }
  const j = await erpPost(ITEM_STATUS_CNT, auth, params);
  if (!j) return { counts: {}, error: 'FAILED' };
  return { counts: j.itemStatusCntMap || {}, error: '' };
}

/** 官方字段 → 内部形状（存库 + 返回前端） */
function shapeItem(i) {
  const shop = i.shopInfo || {};
  return {
    itemId: String(i.itemId || ''),
    platformItemId: String(i.platformItemId || ''),
    msShopId: String(i.shopId || ''),
    sellerId: String(shop.platformShopId || ''),
    shopName: String(shop.platformShopName || ''),
    site: String(i.site || ''),
    title: String(i.title || ''),
    picUrl: String(i.picUrl || ''),
    currency: String(i.currency || ''),
    originalPrice: Number(i.originalPrice) || 0,
    stock: Number(i.stock) || 0,
    skuCount: Number(i.skuCount) || 0,
    sellCnt: Number(i.sellCnt) || 0,
    status: String(i.status || ''),
    itemUrl: String(i.itemUrl || ''),
    breadcrumb: String(i.breadcrumb || ''),
    weight: Number(i.weight) || 0,
    gmtCreate: String(i.gmtCreate || ''),
    gmtModified: String(i.gmtModified || ''),
    gmtPlatformCreate: String(i.gmtPlatformCreate || ''),
    gmtPlatformModified: String(i.gmtPlatformModified || ''),
  };
}

module.exports = { SORT_FIELDS, ITEM_STATUS, fetchErpShops, fetchErpItems, fetchErpStatusCounts };
