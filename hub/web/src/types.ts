export interface MetricPoint {
  value: number;
  ts: number;
}

export interface Snapshot<T = any> {
  ts: number;
  payload: T;
}

export interface ShopProfile {
  sellerId?: string;
  shopName?: string;
  region?: string;
  shopCode?: string;
  adsAccountId?: string;
  adsSource?: string;
  bcId?: string;
  managed?: boolean;
  at?: number;
}

export interface Shop {
  shop_key: string;
  app: string;
  seller_id: string;
  shop_name: string;
  region: string;
  profile_label: string;
  last_seen: number;
  shop_code?: string;
  ads_account_id?: string;
  ads_source?: string;
  bc_id?: string;
  managed?: number;
  version?: string;
  profile?: ShopProfile | null;
  metrics: Record<string, MetricPoint>;
  snapshots: Record<string, Snapshot>;
  online: boolean;
  status: string;
  latestAt: number;
}

export interface Health {
  ok: boolean;
  app: string;
  version: string;
  pid: number;
  port: number;
  hubUrl: string;
  dataDir: string;
  now: number;
  shops: number;
  events: number;
  metrics: number;
  pendingCommands: number;
  onlineWindowMs: number;
}

export interface AlertItem {
  shopKey: string;
  shopName: string;
  type: string;
  severity: 'high' | 'medium' | 'low';
  count: number;
  title: string;
  detail?: string;
  link?: string;
  ts?: number;
}

export interface OverviewTotals {
  shops: number;
  online: number;
  offline: number;
  chatUnread: number;
  chatShops: number;
  returnsMerchant: number;
  returnsPlatform: number;
  returnsUnread: number;
  returnsShops: number;
  ratingsUnreplied: number;
  ratingsShops: number;
  adsCost: number;
  adsOrders: number;
  adsRevenue: number;
  adsRoas: number | null;
  adsShops: number;
  erpWaitProcess: number;
  erpWaitShip: number;
  erpSubmitPlatform: number;
  erpWaitReceiverConfirm: number;
  erpShops: number;
  ordersTodayGmv: number;
  ordersTodayCount: number;
  ordersYesterdayGmv: number;
  ordersYesterdayCount: number;
  ordersCurrencies: string[];
  ordersByCurrency: Array<{
    currency: string;
    todayGmv: number;
    todayCount: number;
    yesterdayGmv: number;
    yesterdayCount: number;
    shops: number;
  }>;
  missions: number;
  missionClaims: number;
  seckillActive: number;
  seckillSoon: number;
  wallets: Array<{ shopKey: string; shopName: string; wallet: string; balance: number | null; currency: string }>;
}

export interface OverviewData {
  ok: boolean;
  at: number;
  totals: OverviewTotals;
  alerts: AlertItem[];
  shops: any[];
}

export interface CommandRecord {
  id: string;
  shopKey: string;
  type: string;
  payload: any;
  status: 'pending' | 'delivered' | 'done' | 'failed';
  createdAt: number;
  deliveredAt?: number;
  doneAt?: number;
  result?: any;
}

export interface HubEvent {
  id: string;
  shop_key: string;
  app: string;
  type: string;
  ts: number;
  schema_ver: number;
  payload: any;
}

export interface TrendPoint {
  ts: number;
  value: number;
  shops?: number;
}

export interface ShopDetailResponse {
  ok: boolean;
  shop: Shop;
  events: HubEvent[];
  commands: CommandRecord[];
  at: number;
}
