import dayjs from 'dayjs';
import type { Snapshot, Shop } from '@/types';

export function fmtNum(value: any, digits = 2): string {
  const n = Number(value);
  if (value == null || value === '' || !Number.isFinite(n)) return '—';
  if (Math.abs(n - Math.round(n)) < 0.005) return String(Math.round(n));
  return n.toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function fmtInt(value: any): string {
  const n = Number(value);
  if (value == null || value === '' || !Number.isFinite(n)) return '—';
  return Math.round(n).toLocaleString('zh-CN');
}

export function fmtMoney(value: any, currency = ''): string {
  const n = Number(value);
  if (value == null || value === '' || !Number.isFinite(n)) return '—';
  const num = n.toLocaleString('zh-CN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return currency ? `${currency} ${num}` : num;
}

export function fmtPercent(value: any, digits = 1): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}%`;
}

export function fmtTime(ts: any): string {
  if (!ts) return '—';
  const d = dayjs(Number(ts));
  if (!d.isValid()) return '—';
  return d.format('MM-DD HH:mm:ss');
}

export function fmtDateTime(ts: any): string {
  if (!ts) return '—';
  const d = dayjs(Number(ts));
  if (!d.isValid()) return '—';
  return d.format('YYYY-MM-DD HH:mm:ss');
}

export function timeAgo(ts: any): string {
  const n = Number(ts);
  if (!n) return '从未';
  const diff = Math.max(0, Date.now() - n);
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 3600 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 24 * 3600 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < 7 * 24 * 3600 * 1000) return `${Math.floor(diff / 86400000)} 天前`;
  return dayjs(n).format('MM-DD HH:mm');
}

export function shopName(shop: Shop): string {
  return shop.shop_name || shop.seller_id || shop.shop_key;
}

export function snapshot<T = any>(shop: Shop | undefined | null, type: string): Snapshot<T> | null {
  if (!shop || !shop.snapshots) return null;
  return shop.snapshots[type] || null;
}

export function snapPayload<T = any>(shop: Shop | undefined | null, type: string): T | null {
  const s = snapshot<T>(shop, type);
  return s ? s.payload : null;
}

export function metricValue(shop: Shop | undefined | null, name: string): number | null {
  if (!shop || !shop.metrics) return null;
  const m = shop.metrics[name];
  if (!m || m.value == null) return null;
  const n = Number(m.value);
  return Number.isFinite(n) ? n : null;
}

export function metricTs(shop: Shop | undefined | null, name: string): number {
  return Number(shop?.metrics?.[name]?.ts || 0);
}

export function shopChat(shop: Shop) {
  const p = snapPayload<any>(shop, 'chat.snapshot');
  if (p) return { total: Number(p.total) || 0, rows: Array.isArray(p.rows) ? p.rows : [], ts: snapshot(shop, 'chat.snapshot')!.ts };
  const v = metricValue(shop, 'chat.unread');
  return { total: v || 0, rows: [], ts: metricTs(shop, 'chat.unread') };
}

export function shopReturns(shop: Shop) {
  const p = snapPayload<any>(shop, 'returns.snapshot');
  if (p) {
    return {
      merchant: Number(p.merchant) || 0,
      platform: Number(p.platform) || 0,
      unread: Number(p.unread) || 0,
      merchantUnread: Number(p.merchantUnread) || 0,
      platformUnread: Number(p.platformUnread) || 0,
      merchantIds: Array.isArray(p.merchantIds) ? p.merchantIds : [],
      platformIds: Array.isArray(p.platformIds) ? p.platformIds : [],
      ts: snapshot(shop, 'returns.snapshot')!.ts,
    };
  }
  return {
    merchant: metricValue(shop, 'returns.merchant') || 0,
    platform: metricValue(shop, 'returns.platform') || 0,
    unread: metricValue(shop, 'returns.unread') || 0,
    merchantUnread: 0,
    platformUnread: 0,
    merchantIds: [],
    platformIds: [],
    ts: Math.max(metricTs(shop, 'returns.merchant'), metricTs(shop, 'returns.platform')),
  };
}

export function shopRatings(shop: Shop) {
  const p = snapPayload<any>(shop, 'ratings.snapshot');
  if (p) {
    return {
      count: Number(p.count) || 0,
      items: Array.isArray(p.items) ? p.items : [],
      ts: snapshot(shop, 'ratings.snapshot')!.ts,
    };
  }
  return { count: metricValue(shop, 'ratings.unreplied') || 0, items: [], ts: metricTs(shop, 'ratings.unreplied') };
}

export function shopDashboard(shop: Shop) {
  return snapPayload<any>(shop, 'dashboard.snapshot');
}

export function shopOrders(shop: Shop) {
  const p = snapPayload<any>(shop, 'orders.snapshot');
  return p && p.orders ? p.orders : null;
}

export function shopSettings(shop: Shop) {
  return snapPayload<any>(shop, 'settings.snapshot');
}

/* ---------------- GMV Max 广告组 ---------------- */

export interface GmvCampaign {
  id: string;
  name: string;
  status: string;
  statusRaw?: string;
  externalType?: string;
  budget: number;
  cost: number;
  billedCost?: number;
  orders: number;
  cpo: number;
  revenue: number;
  roi: number;
  /** 目标 ROI（template_ad_roas_bid；campaign_target_roi_budget 实际是预算，别用），抽屉头部用 */
  roiTarget?: number;
  gmaxMode?: number;
  eligible?: string;
}

export interface GmvListRow {
  id: string;
  name: string;
  cost: number;
  orders: number;
  cpo: number;
  revenue: number;
  roi: number;
  [key: string]: any;
}

export interface GmvMaxPayload {
  ok?: boolean;
  error?: string;
  range?: { start: string; end: string };
  currency?: string;
  timeZone?: string;
  overview?: {
    statistics: Record<string, string | number>;
    compare: { metric: Record<string, string | number>; rate: Record<string, string | number> };
    chart: { categories: string[]; series: Array<{ name: string; data: string[] }> };
  } | null;
  campaigns?: {
    product?: { total: number; items: GmvCampaign[]; truncated?: boolean; error?: string };
    live?: { total: number; items: GmvCampaign[]; truncated?: boolean; error?: string };
  };
  /** 「商品」维度列表（post_product_list_v2） */
  productList?: { total: number; items: GmvListRow[]; truncated?: boolean; error?: string };
  /** 「创意素材」维度列表（post_creative_list_v2） */
  creativeList?: { total: number; items: GmvListRow[]; truncated?: boolean; error?: string };
  at?: number;
}

export function shopGmvMax(shop: Shop | undefined | null): GmvMaxPayload | null {
  return snapPayload<GmvMaxPayload>(shop, 'gmvmax.snapshot');
}

export interface GmvMetric {
  key: string;
  label: string;
  unit: string;
  axis: 'left' | 'right';
  color: string;
  digits: number;
  hint?: string;
  /** 图例里带「（当前店铺）」后缀，与 TikTok 一致 */
  shopScoped?: boolean;
}

/** 概览 5 个指标，顺序与 TikTok 广告数据面板一致；axis 决定进左轴（金额）还是右轴（数量/倍数） */
export const GMV_METRICS: GmvMetric[] = [
  {
    key: 'cost',
    label: '成本',
    unit: 'USD',
    axis: 'left',
    color: '#7c3aed',
    digits: 2,
    hint: '所选时间段内的广告花费',
  },
  {
    key: 'onsite_roi2_shopping_sku',
    label: 'SKU 订单数',
    unit: '',
    axis: 'right',
    color: '#f59e0b',
    digits: 0,
    hint: '广告带来的 SKU 订单数',
    shopScoped: true,
  },
  {
    key: 'cost_per_onsite_roi2_shopping_sku',
    label: '平均下单成本',
    unit: 'USD',
    axis: 'left',
    color: '#16a34a',
    digits: 2,
    hint: '成本 ÷ SKU 订单数',
  },
  {
    key: 'onsite_roi2_shopping_value',
    label: '总收入',
    unit: 'USD',
    axis: 'left',
    color: '#1677ff',
    digits: 2,
    hint: '广告带来的总收入',
    shopScoped: true,
  },
  { key: 'onsite_roi2_shopping', label: 'ROI', unit: '', axis: 'right', color: '#eb2f96', digits: 2, hint: '总收入 ÷ 成本' },
];

export function gmvStatusMeta(status?: string) {
  const s = String(status || '');
  if (s === 'delivery_ok') return { color: 'success', label: '已生效' };
  if (s === 'disable') return { color: 'default', label: '已暂停' };
  if (!s) return { color: 'default', label: '—' };
  return { color: 'warning', label: s };
}

/** 环比文案：与 TikTok 广告数据面板保持一致（接口的 compare 恒为上一等长周期） */
export const GMV_COMPARE_LABEL = '较近 7 日';

/** 曼谷时区的今天（YYYY-MM-DD）——必须与扩展侧 lib/gmvmax.js 同源，否则范围永远对不上 */
export function todayInBangkok(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .replace(/\//g, '-');
}

/** 时区只显示接口给的 UTC 偏移（如 UTC+07:00），不自己加国家名 */
export function tzOffsetText(tz?: string): string {
  if (!tz) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(
      new Date()
    );
    const raw = (parts.find((p) => p.type === 'timeZoneName') || {}).value || '';
    return raw.replace('GMT', 'UTC') || 'UTC+00:00';
  } catch {
    return '';
  }
}

/** 日期快捷项（今天 / 昨天 / 前天 / 近七天 / 近 30 天），两个日期选择器和抽屉共用 */
export function gmvRangePresets(): Array<{ label: string; value: [any, any] }> {
  const today = dayjs(todayInBangkok());
  const d = (k: number) => today.subtract(k, 'day');
  return [
    { label: '今天', value: [today, today] },
    { label: '昨天', value: [d(1), d(1)] },
    { label: '前天', value: [d(2), d(2)] },
    { label: '近七天', value: [d(6), today] },
    { label: '近 30 天', value: [d(29), today] },
  ];
}

/** 「数据分析」抽屉的默认区间：今天往前 33 天（TikTok 实测 2026-11-14 ~ 2026-12-16） */
export function gmvDetailRange(): { start: string; end: string } {
  const end = todayInBangkok();
  const d = new Date(`${end}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 32);
  return { start: d.toISOString().slice(0, 10), end };
}

export interface GmvProduct {
  id: string;
  name: string;
  picture: string;
  status: string;
  bidType: string;
  roiTarget: string;
  roiMode: string;
  readiness: string;
  readinessAdvice: number;
  boostCount: number;
  availableCreatives: number;
  cost: number;
  orders: number;
  cpo: number;
  revenue: number;
  roi: number;
}

export interface GmvCampaignDetail {
  ok?: boolean;
  error?: string;
  campaignId: string;
  range: { start: string; end: string };
  key?: string;
  currency?: string;
  timeZone?: string;
  overview?: {
    statistics: Record<string, any>;
    compare: { metric: Record<string, any>; rate: Record<string, any> };
    chart: { categories: string[]; series: Array<{ name: string; data: string[] }> };
  };
  ecomm?: {
    statistics: Record<string, any>;
    chart: { categories: string[]; series: Array<{ name: string; data: string[] }> };
  } | null;
  meta?: { createTime: number; name: string; budgetMode?: number; gmvRoiMode?: number } | null;
  products?: { total: number; items: GmvProduct[]; error?: string };
  at?: number;
}

export function shopGmvCampaign(shop: Shop | undefined | null): GmvCampaignDetail | null {
  return snapPayload<GmvCampaignDetail>(shop, 'gmvmax.campaign.snapshot');
}

export function shopAds(shop: Shop) {
  const dash = shopDashboard(shop);
  if (dash && dash.ads) {
    if (dash.ads.error) return { error: dash.ads.error };
    return dash.ads;
  }
  const cost = metricValue(shop, 'ads.cost');
  if (cost == null) return null;
  return {
    cost,
    orders: metricValue(shop, 'ads.orders') || 0,
    revenue: metricValue(shop, 'ads.revenue') || 0,
    roi: metricValue(shop, 'ads.roi') || 0,
    cpo: metricValue(shop, 'ads.cpo') || 0,
  };
}

export function shopErp(shop: Shop) {
  const dash = shopDashboard(shop);
  if (dash && dash.erp && typeof dash.erp === 'object') return dash.erp;
  const wait = metricValue(shop, 'erp.waitProcess');
  if (wait == null) return null;
  return {
    待打单: wait,
    待发货: metricValue(shop, 'erp.waitShip') || 0,
    交运: metricValue(shop, 'erp.submitPlatform') || 0,
    已发货: metricValue(shop, 'erp.waitReceiverConfirm') || 0,
  };
}

export function shopWallet(shop: Shop): string {
  const dash = shopDashboard(shop);
  return dash && dash.wallet ? String(dash.wallet) : '';
}

export function fmtCronLabel(expr?: string): string {
  const e = expr || '0 8-23 * * *';
  if (e === '0 8-23 * * *') return '每天 8:00–23:00 整点';
  return e;
}

export const COMMAND_LABELS: Record<string, string> = {
  refresh: '刷新店铺数据',
  'gmvmax-fetch': '拉取 GMV Max 数据',
  'returns-ack': '售后标记已读',
  'report-now': '立即发送日报',
  'notify-test': '飞书测试消息',
  'ratings-test-card': '测试评价卡片',
  'check-update': '检查版本更新',
  'set-config': '修改插件配置',
  'open-url': '在店铺浏览器打开页面',
  'reload-extension': '重载本机插件',
};

export const COMMAND_STATUS: Record<string, { color: string; label: string }> = {
  pending: { color: 'gold', label: '等待插件拉取' },
  delivered: { color: 'blue', label: '插件执行中' },
  done: { color: 'green', label: '已完成' },
  failed: { color: 'red', label: '失败' },
};

export const DEFAULT_REGION_LABEL: Record<string, string> = {
  TH: '泰国',
  VN: '越南',
  MY: '马来西亚',
  PH: '菲律宾',
  ID: '印度尼西亚',
  SG: '新加坡',
  UK: '英国',
  US: '美国',
  SA: '沙特',
};

export function regionLabel(r?: string): string {
  if (!r) return '—';
  return DEFAULT_REGION_LABEL[String(r).toUpperCase()] || r;
}

export const API_ERROR_HINT: Record<string, string> = {
  NO_ADS: '需要先在店铺浏览器打开一次广告后台',
  NO_BC: '需要先打开一次 GMV Max 页面',
  NO_SHOP: '尚未识别到店铺',
  FAILED: '接口读取失败',
};

export function apiErrorHint(code?: string): string {
  if (!code) return '';
  return API_ERROR_HINT[code] || code;
}
