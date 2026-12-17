import type {
  CommandRecord,
  Health,
  HubEvent,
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
