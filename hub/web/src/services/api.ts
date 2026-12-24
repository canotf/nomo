import type {
  CommandRecord,
  ErpShop,
  Health,
  HubEvent,
  ItemRow,
  NewOrderTip,
  OrderRow,
  OverviewData,
  Shop,
  ShopDetailResponse,
  TrendPoint,
} from '@/types';

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...(init || {}) });
  const text = await r.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!r.ok || (data && data.ok === false)) {
    throw new Error((data && (data.message || data.error)) || `HTTP ${r.status}`);
  }
  return data as T;
}

export function fetchHealth() {
  return getJson<Health>('/api/health');
}

export function fetchOverview(shopKey?: string) {
  const qs = shopKey ? `?shopKey=${encodeURIComponent(shopKey)}` : '';
  return getJson<OverviewData>(`/api/overview${qs}`);
}

/** 一次请求拿齐页面状态（overview + shops + health），避免刷新时并发三个接口 */
export function fetchHubState(shopKey?: string) {
  const qs = shopKey ? `?shopKey=${encodeURIComponent(shopKey)}` : '';
  return getJson<{ ok: boolean; at: number; health: Health; overview: OverviewData; shops: Shop[] }>(
    `/api/state${qs}`
  );
}

export function fetchShops() {
  return getJson<{ ok: boolean; shops: Shop[]; at: number }>('/api/shops');
}

export function fetchShopDetail(shopKey: string) {
  return getJson<ShopDetailResponse>(`/api/shops/${encodeURIComponent(shopKey)}`);
}

export function fetchEvents(params: { shopKey?: string; type?: string; limit?: number } = {}) {
  const qs = new URLSearchParams();
  if (params.shopKey) qs.set('shopKey', params.shopKey);
  if (params.type) qs.set('type', params.type);
  if (params.limit) qs.set('limit', String(params.limit));
  return getJson<{ ok: boolean; events: HubEvent[] }>(`/api/events?${qs.toString()}`);
}

export function fetchTrends(params: {
  names: string[];
  shopKey?: string;
  from?: number;
  to?: number;
  bucketMs?: number;
}) {
  const qs = new URLSearchParams();
  qs.set('names', params.names.join(','));
  if (params.shopKey) qs.set('shopKey', params.shopKey);
  if (params.from) qs.set('from', String(params.from));
  if (params.to) qs.set('to', String(params.to));
  if (params.bucketMs) qs.set('bucketMs', String(params.bucketMs));
  return getJson<{ ok: boolean; series: Record<string, TrendPoint[]> }>(`/api/trends?${qs.toString()}`);
}

export function fetchCommands(params: { shopKey?: string; limit?: number } = {}) {
  const qs = new URLSearchParams();
  if (params.shopKey) qs.set('shopKey', params.shopKey);
  if (params.limit) qs.set('limit', String(params.limit));
  return getJson<{ ok: boolean; commands: CommandRecord[] }>(`/api/commands?${qs.toString()}`);
}

/** GMV Max：中台用插件上报的 Cookie 直连平台接口，拿到后直接写入快照 */
export function fetchGmvMaxDirect(input: { shopKey: string; start: string; end: string }) {
  return getJson<{ ok: boolean; data: any; saved?: number }>('/api/gmvmax/fetch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

/** GMV Max「商品数据分析」弹窗：中台直连单个商品 */
export function fetchGmvProductDirect(input: {
  shopKey: string;
  productId: string;
  start: string;
  end: string;
}) {
  return getJson<{ ok: boolean; data: any }>('/api/gmvmax/product', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

/** GMV Max「数据分析」抽屉：中台直连单个广告计划 */
export function fetchGmvCampaignDirect(input: {
  shopKey: string;
  campaignId: string;
  start: string;
  end: string;
}) {
  return getJson<{ ok: boolean; data: any; saved?: number }>('/api/gmvmax/campaign', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function sendCommand(input: {
  shopKey?: string;
  shopKeys?: string[];
  all?: boolean;
  type: string;
  payload?: any;
}) {
  return getJson<{ ok: boolean; created: CommandRecord[] }>('/api/commands', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function ackAlerts(keys: string[]) {
  return getJson<{ ok: boolean; acked: number }>('/api/alerts/ack', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ keys }),
  });
}

export function fetchSettings() {
  return getJson<{ ok: boolean; settings: Record<string, any> }>('/api/settings');
}

export function saveSettings(patch: Record<string, any>) {
  return getJson<{ ok: boolean; settings: Record<string, any> }>('/api/settings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  });
}

export function checkExtensionUpdate() {
  return getJson<any>('/api/extension/update/check');
}

export function applyExtensionUpdate() {
  return getJson<any>('/api/extension/update/apply', { method: 'POST' });
}

export function fetchMetrics(params: { shopKey: string; name: string; from?: number; to?: number }) {
  const qs = new URLSearchParams();
  qs.set('shopKey', params.shopKey);
  qs.set('name', params.name);
  if (params.from) qs.set('from', String(params.from));
  if (params.to) qs.set('to', String(params.to));
  return getJson<{ ok: boolean; rows: Array<{ ts: number; value: number }> }>(`/api/metrics?${qs.toString()}`);
}

/* ---------------- ���ֵ��̲�Ʒ ---------------- */

export interface ItemSearchParams {
  shopIds?: string[];
  title?: string;
  platformItemId?: string;
  skuNum?: string;
  skuNumRp?: 'eq' | 'like';
  sortField?: string;
  sortType?: 'asc' | 'desc';  shipType?: string;

  status?: string;
  page?: number;
  pageSize?: number;
}

/** ��Ʒ����������ʵʱ�ӿڣ����˳����⣩ */
export function searchItems(input: ItemSearchParams) {
  return getJson<{ ok: boolean; rows: ItemRow[]; total: number; page: number; error?: string }>(
    '/api/items/search',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
}

/** ��״̬������Tab�� */
export function fetchItemCounts(input: Omit<ItemSearchParams, 'page' | 'pageSize' | 'status'>) {
  return getJson<{ ok: boolean; counts: Record<string, number> }>('/api/items/counts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

/** ���ְ󶨵��̣���������ϵͳ���̵�ƥ�䣩 */
export function fetchErpShops() {
  return getJson<{ ok: boolean; shops: ErpShop[]; matched: number; error?: string }>('/api/erp/shops');
}

/* ---------------- ���ֶ������� ---------------- */

export interface OrderSearchParams {
  tab?: string;
  shopIds?: string[];
  platformOrderSns?: string;
  orderSnsRp?: 'eq' | 'ss';
  platformItemId?: string;
  itemIdRp?: 'eq' | 'ss';
  platformSkuId?: string;
  appPackageNos?: string;
  gmtStartFrom?: string;
  gmtStartTo?: string;
  sortType?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

/** ������������������ʵʱ�ӿڣ����˳����⣩ */
export function searchOrders(input: OrderSearchParams) {
  return getJson<{ ok: boolean; rows: OrderRow[]; total: number; page: number; tabs: Array<{ key: string; label: string }>; error?: string }>(
    '/api/orders/search',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
}

/** 各状态 Tab 数量 */
export function fetchOrderCounts() {
  return getJson<{ ok: boolean; counts: Record<string, number> }>('/api/orders/counts');
}

/** 面单打印记录（妙手同款「第N次打印: 时间」） */
export function fetchWaybillPrintLogs(packageIds: string[]) {
  return getJson<{ ok: boolean; lines?: Record<string, string[]> }>('/api/orders/print-logs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ packageIds }),
  });
}

/** 获取面单 PDF（只获取，不触发打印） */
export function fetchWaybillPdf(packageIds: string[]) {
  return getJson<{ ok: boolean; url?: string; filename?: string; successIds?: string[]; error?: string }>(
    '/api/orders/waybill',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ packageIds }),
    }
  );
}

/** �����˵��ţ�д�������û���ʽȷ�Ϻ���ã� */
export function applyTrackingNo(packageIds: string[]) {
  return getJson<{ ok: boolean; result?: string; message?: string; error?: string }>('/api/orders/apply-tracking', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ packageIds }),
  });
}

/* ---------------- 订单：导出 / 批量写 ---------------- */

/** 发货（写操作，由页面用户显式确认后触发） */
export function shipOrders(packageIds: string[]) {
  return getJson<{ ok: boolean; result?: string; message?: string; taskId?: string; error?: string }>(
    '/api/orders/ship',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ packageIds }),
    }
  );
}

/** 全部申请运单号：对当前筛选命中的全部订单分批申请 */
export function applyTrackingAll(input: OrderSearchParams) {
  return getJson<{ ok: boolean; total: number; applied: number; failed: number; message?: string; error?: string }>(
    '/api/orders/apply-tracking-all',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
}

/** 移入待打单（妙手无公开接口时回 NOT_SUPPORTED） */
export function moveWaitShip(packageIds: string[]) {
  return getJson<{ ok: boolean; message?: string; error?: string }>('/api/orders/move-waitship', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ packageIds }),
  });
}

/** 导出当前筛选结果（CSV 文本） */
export function exportOrders(input: OrderSearchParams) {
  return getJson<{ ok: boolean; total: number; csv?: string; error?: string }>('/api/orders/export', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

/* ---------------- 订单：发货预报 / 大包（TikTok 发货预报） ---------------- */

export interface BigBagRow {
  id: string;
  sn: string;
  firstMileBundleId: string;
  globalShopId: string;
  shopName: string;
  site: string;
  siteName: string;
  appStatus: string;
  handoverMethodDetail: string;
  shippingProviderName: string;
  packageCount: number;
  packageCountForShipped: number;
  trackingNumber: string;
  hasPrint: string;
  gmtSubmit: string;
  gmtPrint: string;
  gmtOutStorage: string;
  gmtCreate: string;
  note: string;
  waybillUrl: string;
  submitFailReason: string;
  packages: Array<{
    packageId: string;
    appPackageNo: string;
    platformOrderSn: string;
    logisticsNo: string;
    isShipped: string;
  }>;
}

export interface BigBagShopGroup {
  globalShopId: string;
  shopName: string;
  bigBags: BigBagRow[];
}

export interface ForecastResult {
  ok: boolean;
  error?: string;
  mode?: string;
  targetCount?: number;
  foundCount?: number;
  missing?: string[];
  invalid?: Array<{ opOrderPackageId: string; appPackageNo: string; platformOrderSn: string; reason: string }>;
  bigBagList?: Array<{ globalShopId: string; site: string; opOrderPackageIds: string[]; shippingProviderId: string }>;
  uniqueTaskId?: string;
  resultList?: Array<{ index?: number; addResult?: boolean; submitResult?: boolean; appBigBagSn?: string; errorMsg?: string }>;
  bigBagSns?: string[];
  bigBags?: BigBagRow[];
  groups?: BigBagShopGroup[];
  addSuccessCount?: number;
  submitSuccessCount?: number;
  submitFailCount?: number;
  totalCount?: number;
  process?: number;
}

/** mode=check 只核对零遗漏（不写数据）；selected=勾选预报；all=当前筛选跨页全量预报 */
export function forecastOrders(input: { mode: 'check' | 'selected' | 'all'; packageIds?: string[]; all?: boolean } & OrderSearchParams) {
  return getJson<ForecastResult>('/api/orders/forecast', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}

/** 按大包单号查回妙手「TikTok 发货预报」大包数据（按店铺分组） */
export function fetchBigBags(bigBagSns: string[]) {
  return getJson<{ ok: boolean; bigBags: BigBagRow[]; groups: BigBagShopGroup[] }>('/api/orders/big-bags', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ bigBagSns }),
  });
}

export interface BigBagListParams {
  page?: number;
  pageSize?: number;
  appStatus?: string;
  hasPrint?: string;
  globalShopId?: string;
  gmtType?: string;
  gmtFrom?: string;
  gmtTo?: string;
  appBigBagSn?: string;
  firstMileBundleId?: string;
  trackingNumber?: string;
  platformOrderSn?: string;
  appPackageNo?: string;
  logisticsNo?: string;
  note?: string;
  sites?: string[];
  sortField?: string;
  sortType?: string;
}

export interface BigBagCounts {
  ok: boolean;
  statusCounts: Record<string, number>;
  total: number;
  shopCounts: Array<{ globalShopId: string; shopNick?: string | null; platformShopName: string; count: string | number }>;
  shopIdAndAppStatusCountMap?: Record<string, Record<string, number>>;
}

/** 发货预报列表（妙手「TikTok 发货预报」页大包列表） */
export function fetchBigBagList(params: BigBagListParams) {
  return getJson<{ ok: boolean; rows: BigBagRow[]; total: number; error?: string }>('/api/orders/big-bag-list', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
  });
}

/** 发货预报状态 / 全球店铺计数 */
export function fetchBigBagCounts() {
  return getJson<BigBagCounts>('/api/orders/big-bag-counts');
}

/** 大包交接单 PDF 代理地址（可重复获取，用于内联展示 / 当前页打印） */
export function bigBagLabelUrl(ids: string[], waybillUrls: Record<string, string> = {}) {
  const qs = new URLSearchParams({ ids: ids.join(',') });
  for (const [id, u] of Object.entries(waybillUrls)) {
    if (u) qs.set(`u_${id}`, u);
  }
  return `/api/orders/big-bag-label?${qs.toString()}`;
}

/** 新订单提醒（不传 since 只返回当前序号基线，不返回历史） */
export function fetchNewOrderTips(since?: number) {
  const qs = since != null && Number.isFinite(since) ? `?since=${encodeURIComponent(String(since))}` : '';
  return getJson<{ ok: boolean; tips: NewOrderTip[]; seq: number; bootId?: string; at: number }>(
    `/api/orders/new-tips${qs}`,
  );
}
