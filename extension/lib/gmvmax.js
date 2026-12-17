// GMV Max 广告组数据（卖家后台 oec_ads 接口，只读）
// 对应页面：商家中心 → 广告营销 → 店铺广告（广告数据面板）→ 概览 + 广告计划列表
// 接口与页面自身调用完全一致，日期 / 指标 / 商品·直播分组都可编程控制
import { getShopProfile } from './shop.js';
import { sellerAdsPost } from './report.js';

const STAT = '/shopping/v1/oec/stat';

// 概览 5 个指标（顺序即 TikTok 页面卡片顺序）
export const OVERVIEW_METRICS = [
  'cost',
  'onsite_roi2_shopping_sku',
  'cost_per_onsite_roi2_shopping_sku',
  'onsite_roi2_shopping_value',
  'onsite_roi2_shopping',
];

// 广告计划列表要取的字段（页面只展示其中一部分，多取的用于兜底）
const CAMPAIGN_METRICS = [
  'campaign_name',
  'campaign_status',
  'campaign_primary_status',
  'campaign_budget',
  'cost',
  'billed_cost',
  'onsite_roi2_shopping_sku',
  'cost_per_onsite_roi2_shopping_sku',
  'onsite_roi2_shopping_value',
  'onsite_roi2_shopping',
  'template_ad_roas_bid',
  'external_type',
  'gmax_advanced_mode',
  'campaign_eligible_status',
];

// 分组取自页面自身请求：商品 GMV Max = 304/307，直播 GMV Max = 305
const PRODUCT_EXTERNAL_TYPES = ['304', '307'];
const LIVE_EXTERNAL_TYPES = ['305'];
// 实测 page_size 超过 50 会报「参数无效」，列表接口统一用 50
const MAX_ITEMS = 50;
const MAX_RANGE_DAYS = 92;

// 数据分析抽屉的默认区间：TikTok 固定为「今天往前 33 天」（实测 2026-11-14 ~ 2026-12-16）
export const CAMPAIGN_DETAIL_DEFAULT_DAYS = 33;

// 抽屉「商品」表的字段（实测自 post_product_list；部分字段服务端按需返回，缺了要兜底）
const PRODUCT_METRICS = [
  'product_name',
  'campaign_id',
  'product_id',
  'product_status',
  'product_picture',
  'session_info',
  'campaign_no_bid_budget',
  'gmv_max_bid_type',
  'campaign_target_roi_budget_mode',
  'campaign_target_roi_budget',
  'creative_readiness',
  'creative_readiness_advice_count',
  'available_creatives',
  'active_creative_boost_count',
  'mixed_real_cost',
  'onsite_roi2_shopping_sku',
  'mixed_real_cost_per_onsite_roi2_shopping_sku',
  'onsite_roi2_shopping_value',
  'onsite_mixed_real_roi2_shopping',
  'spu_bi_appeal_info',
];

// 抽屉图表走 eomm 口径（「当前店铺」），缺的指标回落到概览接口的图
const ECOMM_QUERY_LIST = [
  'overall_onsite_shopping_value',
  'overall_onsite_shopping_sku',
  'cost',
  'overall_onsite_shopping_roas_usd',
];

// 列表接口的公共筛选（与页面自身请求一致）
const LIST_FILTERS = [
  { field: 'campaign_status', filter_type: 0, in_field_values: ['no_delete'] },
  { field: 'gmv_roi_mode', filter_type: 10, in_field_values: ['2'] },
];

// 商品维度列表（广告计划列表的「商品」Tab）
const PRODUCT_LIST_METRICS = [
  'product_name',
  'campaign_id',
  'campaign_name',
  'product_id',
  'product_status',
  'campaign_is_del',
  'campaign_opt_status',
  'campaign_create_channel',
  'product_picture',
  'related_campaign_count',
  'session_info',
  'campaign_no_bid_budget',
  'gmv_max_bid_type',
  'shop_product_boost_type',
  'creative_readiness',
  'creative_readiness_advice_count',
  'available_creatives',
  'campaign_target_roi_budget_mode',
  'campaign_target_roi_budget',
  'active_creative_boost_count',
  'mixed_real_cost',
  'onsite_roi2_estimate_total_commission_pre_value',
  'onsite_roi2_shopping_sku',
  'mixed_real_cost_per_onsite_roi2_shopping_sku',
  'onsite_roi2_shopping_value',
  'onsite_mixed_real_roi2_shopping',
  'spu_bi_appeal_info',
];

// 创意素材维度列表（广告计划列表的「创意素材」Tab）
const CREATIVE_LIST_METRICS = [
  'material_name',
  'material_video_info',
  'deletion_time',
  'aweme_type',
  'material_image_cover_url',
  'tt_account_name',
  'tt_account_avatar_icon',
  'shop_content_type',
  'item_public_status',
  'campaign_is_del',
  'item_create_time',
  'mixed_real_cost',
  'onsite_roi2_shopping_sku',
  'mixed_real_cost_per_onsite_roi2_shopping_sku',
  'onsite_roi2_shopping_value',
  'onsite_mixed_real_roi2_shopping',
  'roi2_show_cnt',
  'roi2_click_cnt',
  'roi2_ctr',
  'onsite_shopping_sku_cvr',
  'play_2s_rate',
  'play_6s_rate',
  'play_first_quartile_rate',
  'play_midpoint_rate',
  'play_third_quartile_rate',
  'play_over_rate',
  'item_authorization_priority',
  'item_authorization_type',
  'item_creative_source',
  'unavailable_reason_enum',
  'video_bi_appeal_info',
  'pre_item_video_bi_info',
  'item_delivery_status_v2',
  'item_delivery_status_category',
  'onsite_roi2_estimate_total_commission_pre_value',
];

const CREATIVE_DELIVERY_STATUS = ['16', '15', '14', '17', '18', '5', '0', '9', '7', '8', '13'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function todayInBangkok() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date())
    .replace(/\//g, '-');
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// 接口用字符串 "0" 表示「没有这个值」（名称 / 头像 / 时间都是），统一当空处理
function str(v) {
  const s = v == null ? '' : String(v);
  return s === '0' ? '' : s;
}

function errorCode(j, fallback) {
  if (!j) return fallback || 'FAILED';
  if (j.code === 0) return '';
  return `GMV_${j.code}`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * 并发打多条 stat 接口时平台会回 code=1 系统错误（单独调正常），
 * 所以失败一律重试一次，拉数据的地方也别一口气全并发出去
 */
async function statPost(pathname, p, body) {
  let j = await sellerAdsPost(pathname, p, body, true).catch(() => null);
  if (!j || j.code !== 0) {
    await sleep(700);
    j = await sellerAdsPost(pathname, p, body, true).catch(() => null);
  }
  return j;
}

/** 归一化日期范围：非法/缺省用今天（曼谷时区），start<=end，最长 92 天 */
export function normalizeRange(range) {
  let start = range && DATE_RE.test(String(range.start || '')) ? String(range.start) : todayInBangkok();
  let end = range && DATE_RE.test(String(range.end || '')) ? String(range.end) : start;
  if (start > end) {
    const t = start;
    start = end;
    end = t;
  }
  const s = Date.parse(`${start}T00:00:00Z`);
  const e = Date.parse(`${end}T00:00:00Z`);
  if (Number.isFinite(s) && Number.isFinite(e) && e - s > MAX_RANGE_DAYS * 86400000) {
    start = new Date(e - MAX_RANGE_DAYS * 86400000).toISOString().slice(0, 10);
  }
  return { start, end };
}

function rowsToObjects(tableV2) {
  return (Array.isArray(tableV2) ? tableV2 : []).map((row) => {
    const o = {};
    if (Array.isArray(row)) {
      for (const c of row) if (c && c.name) o[c.name] = c.data;
    } else if (row && typeof row === 'object') {
      Object.assign(o, row);
    }
    return o;
  });
}

/** 概览：5 指标 + 环比 + 图表（单日 24 小时，多日按天） */
async function fetchOverview(p, start, end) {
  const body = {
    query_list: OVERVIEW_METRICS,
    start_time: start,
    end_time: end,
    campaign_shop_automation_type: 2,
    external_type_list: ['307', '304', '305'],
  };
  const j = await statPost(`${STAT}/post_overview_stat`, p, body, true);
  const err = errorCode(j, 'FAILED');
  if (err) return { error: err };
  const d = (j && j.data) || {};
  const cmp = d.compare || {};
  return {
    error: '',
    statistics: d.statistics || {},
    compare: { metric: cmp.metric || {}, rate: cmp.rate || {} },
    chart: {
      categories: (d.chart && d.chart.categories) || [],
      series: (d.chart && d.chart.series) || [],
    },
  };
}

/** 广告计划列表（table_v2 每行是 [{name,data}]，这里转成对象） */
async function fetchCampaignList(p, start, end, externalTypes) {
  const body = {
    query_list: CAMPAIGN_METRICS,
    start_time: start,
    end_time: end,
    order_field: 'cost',
    order_type: 1,
    page: 1,
    page_size: MAX_ITEMS,
    filters: [
      { field: 'external_type', filter_type: 0, in_field_values: externalTypes },
      { field: 'campaign_status', filter_type: 0, in_field_values: ['no_delete'] },
    ],
    dims: ['campaign_id'],
  };
  const j = await statPost(`${STAT}/post_campaign_list_v2`, p, body, true);
  const err = errorCode(j, 'FAILED');
  if (err) return { error: err, total: 0, items: [] };
  const d = (j && j.data) || {};
  const total = (d.pagination && Number(d.pagination.total_count)) || 0;
  const items = rowsToObjects(d.table_v2).map((o) => ({
    id: str(o.campaign_id),
    name: str(o.campaign_name),
    status: str(o.campaign_primary_status),
    statusRaw: str(o.campaign_status),
    externalType: str(o.external_type),
    budget: num(o.campaign_budget),
    cost: num(o.cost),
    billedCost: num(o.billed_cost),
    orders: num(o.onsite_roi2_shopping_sku),
    cpo: num(o.cost_per_onsite_roi2_shopping_sku),
    revenue: num(o.onsite_roi2_shopping_value),
    roi: num(o.onsite_roi2_shopping),
    roiTarget: num(o.template_ad_roas_bid),
    gmaxMode: num(o.gmax_advanced_mode),
    eligible: str(o.campaign_eligible_status),
  }));
  return { error: '', total, items, truncated: total > items.length };
}

/** 商品维度列表（「商品」Tab）：post_product_list_v2，dims 是 spu_id */
async function fetchProductList(p, start, end) {
  const body = {
    query_list: PRODUCT_LIST_METRICS,
    start_time: start,
    end_time: end,
    order_field: 'mixed_real_cost',
    order_type: 1,
    page: 1,
    page_size: MAX_ITEMS,
    filters: LIST_FILTERS,
    dims: ['spu_id'],
  };
  const j = await statPost(`${STAT}/post_product_list_v2`, p, body, true);
  const err = errorCode(j, 'FAILED');
  if (err) return { error: err, total: 0, items: [] };
  const d = (j && j.data) || {};
  const total = (d.pagination && Number(d.pagination.total_count)) || 0;
  const items = rowsToObjects(d.table_v2).map((o) => ({
    id: str(o.spu_id) || str(o.product_id),
    productId: str(o.product_id),
    name: str(o.product_name),
    picture: str(o.product_picture),
    status: str(o.product_status),
    campaignId: str(o.campaign_id),
    campaignName: str(o.campaign_name),
    relatedCampaigns: Number(o.related_campaign_count) || 0,
    bidType: str(o.gmv_max_bid_type),
    readiness: str(o.creative_readiness),
    readinessAdvice: Number(o.creative_readiness_advice_count) || 0,
    availableCreatives: Number(o.available_creatives) || 0,
    boostCount: Number(o.active_creative_boost_count) || 0,
    cost: num(o.mixed_real_cost),
    orders: num(o.onsite_roi2_shopping_sku),
    cpo: num(o.mixed_real_cost_per_onsite_roi2_shopping_sku),
    revenue: num(o.onsite_roi2_shopping_value),
    roi: num(o.onsite_mixed_real_roi2_shopping),
  }));
  return { error: '', total, items, truncated: total > items.length };
}

/** 创意素材维度列表（「创意素材」Tab）：post_creative_list_v2，dims 是 item_id */
async function fetchCreativeList(p, start, end) {
  const body = {
    query_list: CREATIVE_LIST_METRICS,
    start_time: start,
    end_time: end,
    order_field: 'onsite_roi2_shopping_value',
    order_type: 1,
    page: 1,
    page_size: MAX_ITEMS,
    filters: [
      { field: 'external_type', filter_type: 0, in_field_values: PRODUCT_EXTERNAL_TYPES },
      { field: 'campaign_status', filter_type: 0, in_field_values: ['no_delete'] },
      { field: 'item_delivery_status_v2', filter_type: 0, in_field_values: CREATIVE_DELIVERY_STATUS },
      { field: 'gmv_roi_mode', filter_type: 10, in_field_values: ['2'] },
    ],
    dims: ['item_id'],
  };
  const j = await statPost(`${STAT}/post_creative_list_v2`, p, body, true);
  const err = errorCode(j, 'FAILED');
  if (err) return { error: err, total: 0, items: [] };
  const d = (j && j.data) || {};
  const total = (d.pagination && Number(d.pagination.total_count)) || 0;
  const items = rowsToObjects(d.table_v2).map((o) => ({
    id: str(o.item_id) || str(o.pre_item_id),
    name: str(o.material_name),
    poster: str(o.material_image_cover_url),
    account: str(o.tt_account_name),
    avatar: str(o.tt_account_avatar_icon),
    // 接口直接给的就是 "2026-12-12 22:13" 这样的字符串，不用再加工
    createTime: str(o.item_create_time),
    deliveryStatus: str(o.item_delivery_status_v2),
    deliveryCategory: str(o.item_delivery_status_category),
    creativeSource: str(o.item_creative_source),
    cost: num(o.mixed_real_cost),
    orders: num(o.onsite_roi2_shopping_sku),
    cpo: num(o.mixed_real_cost_per_onsite_roi2_shopping_sku),
    revenue: num(o.onsite_roi2_shopping_value),
    roi: num(o.onsite_mixed_real_roi2_shopping),
    showCnt: num(o.roi2_show_cnt),
    clickCnt: num(o.roi2_click_cnt),
    ctr: num(o.roi2_ctr),
    cvr: num(o.onsite_shopping_sku_cvr),
  }));
  return { error: '', total, items, truncated: total > items.length };
}

/**
 * 拉一个店铺的 GMV Max 数据
 * @param {object|null} profile 店铺 profile（缺省自动识别）
 * @param {{start?:string,end?:string}|null} range 日期范围（YYYY-MM-DD），缺省今天
 * @returns {Promise<object>} 永远返回可上报的结构；失败时 ok:false + error
 */
export async function fetchGmvMax(profile, range) {
  const r = normalizeRange(range);
  const p = profile || (await getShopProfile().catch(() => null));
  if (!p || !p.sellerId) return { ok: false, error: 'NO_SHOP', range: r, at: Date.now() };
  if (!p.adsAccountId) return { ok: false, error: 'NO_ADS', range: r, at: Date.now() };

  const [ov, product, live] = await Promise.all([
    fetchOverview(p, r.start, r.end).catch(() => ({ error: 'FAILED' })),
    fetchCampaignList(p, r.start, r.end, PRODUCT_EXTERNAL_TYPES).catch(() => ({ error: 'FAILED', total: 0, items: [] })),
    fetchCampaignList(p, r.start, r.end, LIVE_EXTERNAL_TYPES).catch(() => ({ error: 'FAILED', total: 0, items: [] })),
  ]);
  // 商品 / 创意素材串行取，并发太多时平台会回「系统错误」
  const productList = await fetchProductList(p, r.start, r.end).catch(() => ({ error: 'FAILED', total: 0, items: [] }));
  const creativeList = await fetchCreativeList(p, r.start, r.end).catch(() => ({ error: 'FAILED', total: 0, items: [] }));

  const ok = !ov.error;
  return {
    ok,
    error: ov.error || (product.error && live.error ? product.error : ''),
    range: r,
    currency: 'USD',
    timeZone: String(p.timeZone || ''),
    overview: ok ? ov : null,
    campaigns: {
      product: { total: product.total || 0, items: product.items || [], truncated: !!product.truncated, error: product.error || '' },
      live: { total: live.total || 0, items: live.items || [], truncated: !!live.truncated, error: live.error || '' },
    },
    productList: {
      total: productList.total || 0,
      items: productList.items || [],
      truncated: !!productList.truncated,
      error: productList.error || '',
    },
    creativeList: {
      total: creativeList.total || 0,
      items: creativeList.items || [],
      truncated: !!creativeList.truncated,
      error: creativeList.error || '',
    },
    at: Date.now(),
  };
}

const SELLER_ADS_V1 = 'https://seller.tiktokshopglobalselling.com/oec_ads/shopping/v1';

function defaultDetailRange() {
  const end = todayInBangkok();
  const d = new Date(`${end}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (CAMPAIGN_DETAIL_DEFAULT_DAYS - 1));
  return { start: d.toISOString().slice(0, 10), end };
}

/** 抽屉头部的排期时间 = 广告计划创建时间（all_ad_data/detail → campaign_info.create_time，秒） */
async function fetchCampaignMeta(p, campaignId) {
  const qs = `locale=zh&language=zh&oec_seller_id=${p.sellerId}&aadvid=${p.adsAccountId}&campaign_id=${encodeURIComponent(
    campaignId
  )}`;
  const r = await fetch(`${SELLER_ADS_V1}/creation/all_ad_data/detail?${qs}`, {
    credentials: 'include',
    headers: { accept: 'application/json' },
  });
  const j = await r.json();
  if (!j || j.code !== 0) return { error: errorCode(j, 'FAILED') };
  const c = (j.data && j.data.campaign_info) || {};
  return {
    error: '',
    createTime: Number(c.create_time) || 0,
    name: String(c.campaign_name || ''),
    budgetMode: Number(c.budget_mode),
    gmvRoiMode: Number(c.gmv_roi_mode),
    optStatus: Number(c.opt_status),
  };
}

function shapeProducts(j) {
  const rows = (j && j.data && j.data.table) || [];
  return {
    total: (j.data && j.data.pagination && Number(j.data.pagination.total_count)) || 0,
    items: rows.map((o) => ({
      id: str(o.product_id),
      name: str(o.product_name),
      picture: str(o.product_picture),
      status: str(o.product_status),
      bidType: str(o.gmv_max_bid_type),
      roiTarget: o.campaign_target_roi_budget == null ? '' : String(o.campaign_target_roi_budget),
      roiMode: o.campaign_target_roi_budget_mode == null ? '' : String(o.campaign_target_roi_budget_mode),
      readiness: str(o.creative_readiness),
      readinessAdvice: Number(o.creative_readiness_advice_count) || 0,
      boostCount: Number(o.active_creative_boost_count) || 0,
      availableCreatives: o.available_creatives == null ? 0 : Number(o.available_creatives) || 0,
      cost: num(o.mixed_real_cost),
      orders: num(o.onsite_roi2_shopping_sku),
      cpo: num(o.mixed_real_cost_per_onsite_roi2_shopping_sku),
      revenue: num(o.onsite_roi2_shopping_value),
      roi: num(o.onsite_mixed_real_roi2_shopping),
    })),
  };
}

/**
 * 「数据分析」抽屉：单个广告计划的概览 + 图表 + 商品明细
 * @param {object|null} profile
 * @param {{campaignId:string,start?:string,end?:string}} input
 */
export async function fetchCampaignDetail(profile, input) {
  const cid = String((input && input.campaignId) || '');
  const r = input && input.start ? normalizeRange(input) : defaultDetailRange();
  const p = profile || (await getShopProfile().catch(() => null));
  const base = { campaignId: cid, range: r, currency: 'USD', timeZone: String((p && p.timeZone) || ''), at: Date.now() };
  if (!p || !p.sellerId) return { ...base, ok: false, error: 'NO_SHOP' };
  if (!p.adsAccountId) return { ...base, ok: false, error: 'NO_ADS' };
  if (!cid) return { ...base, ok: false, error: 'NO_CAMPAIGN' };

  const cidNum = Number(cid);
  const ids = [Number.isSafeInteger(cidNum) ? cidNum : cid];
  const overviewBody = {
    query_list: OVERVIEW_METRICS,
    start_time: r.start,
    end_time: r.end,
    campaign_shop_automation_type: 2,
    external_type_list: ['307', '304', '305'],
    campaign_ids: ids,
  };
  const ecommBody = Object.assign({}, overviewBody, { query_list: ECOMM_QUERY_LIST });
  const productBody = {
    query_list: PRODUCT_METRICS,
    start_time: r.start,
    end_time: r.end,
    order_field: 'onsite_roi2_shopping_value',
    order_type: 1,
    page: 1,
    page_size: 50,
    campaign_id: cid,
  };

  const [ov, ec] = await Promise.all([
    statPost(`${STAT}/post_overview_stat`, p, overviewBody).catch(() => null),
    statPost(`${STAT}/post_ecomm_overview_stat`, p, ecommBody).catch(() => null),
  ]);
  const meta = await fetchCampaignMeta(p, cid).catch(() => ({ error: 'FAILED' }));
  const prod = await statPost(`${STAT}/post_product_list`, p, productBody).catch(() => null);

  const ovErr = errorCode(ov, 'FAILED');
  if (ovErr) return { ...base, ok: false, error: ovErr };

  const d = ov.data || {};
  const cmp = d.compare || {};
  const e = (ec && ec.code === 0 && ec.data) || null;

  return {
    ...base,
    ok: true,
    error: '',
    overview: {
      statistics: d.statistics || {},
      compare: { metric: cmp.metric || {}, rate: cmp.rate || {} },
      chart: { categories: (d.chart && d.chart.categories) || [], series: (d.chart && d.chart.series) || [] },
    },
    ecomm: e
      ? { statistics: e.statistics || {}, chart: { categories: (e.chart && e.chart.categories) || [], series: (e.chart && e.chart.series) || [] } }
      : null,
    meta: meta && !meta.error ? meta : null,
    products: prod && prod.code === 0 ? shapeProducts(prod) : { total: 0, items: [], error: errorCode(prod, 'FAILED') },
    key: `${cid}|${r.start}|${r.end}`,
    at: Date.now(),
  };
}
