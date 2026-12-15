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
    throw new Error((data && (data.error || data.message)) || `HTTP ${r.status}`);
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

export function fetchMetrics(params: { shopKey: string; name: string; from?: number; to?: number }) {
  const qs = new URLSearchParams();
  qs.set('shopKey', params.shopKey);
  qs.set('name', params.name);
  if (params.from) qs.set('from', String(params.from));
  if (params.to) qs.set('to', String(params.to));
  return getJson<{ ok: boolean; rows: Array<{ ts: number; value: number }> }>(`/api/metrics?${qs.toString()}`);
}
