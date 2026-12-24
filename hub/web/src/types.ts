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
  globalShopName?: string;
  region?: string;
  sellerRegion?: string;
  regionName?: string;
  timezone?: string;
  timeZone?: string;
  shopCode?: string;
  avatar?: string;
  accountId?: string;
  adsAccountId?: string;
  adsSource?: string;
  bcId?: string;
  managed?: boolean;
  sellerType?: string;
  businessType?: string;
  status?: string;
  shopStatus?: string;
  sellerCondition?: string;
  verifiedDocuments?: string;
  isSubAccount?: boolean;
  phoneVerified?: boolean;
  emailVerified?: boolean;
  conflict?: boolean;
  testFlag?: string;
  globalSellerId?: string;
  sellerMap?: Array<{
    seller_id?: string;
    region?: string;
    region_name?: string;
    is_new?: boolean;
    shop_status?: string;
  }>;
  profileVersion?: number;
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
  last_ip?: string;
  is_local?: number;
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
  lanUrls?: string[];
}

export interface AlertItem {
  key?: string;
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

/** ���ֵ��̲�Ʒ�����̲�Ʒ�б��� */
export interface ItemRow {
  itemId: string;
  platformItemId: string;
  msShopId: string;
  sellerId: string;
  shopName: string;
  site: string;
  title: string;
  picUrl: string;
  currency: string;
  originalPrice: number;
  stock: number;
  skuCount: number;
  sellCnt: number;
  status: string;
  itemUrl: string;
  breadcrumb: string;
  weight: number;
  gmtCreate: string;
  gmtModified: string;
  gmtPlatformCreate: string;
  gmtPlatformModified: string;
}

/** ���ְ󶨵��̣�platformShopId = TikTok sellerId��������ϵͳ����ƥ�䣩 */
export interface ErpShop {
  msShopId: string;
  sellerId: string;
  name: string;
  site: string;
  authStatus: string;
  status: string;
  itemTotal: number;
  /** ƥ�䵽������ϵͳ�ĵ��̣���ƥ��Ϊ�գ� */
  shopKey: string;
  ourShopName: string;
}

/** ���ֶ������������������� */
export interface OrderRow {
  packageId: string;
  msShopId: string;
  appPackageNo: string;
  platformPackageNo: string;
  platformOrderSn: string;
  appPackageStatus: string;
  appPackageStatusText: string;
  platformPackageStatus: string;
  logisticsNo: string;
  logisticsCompany: string;
  fulfillmentType: string;
  itemQuantity: number;
  orderAmount: number;
  payAmount: number;
  currency: string;
  paymentMethod: string;
  isCod: boolean;
  consigneeCountry: string;
  consigneeState: string;
  consigneeCity: string;
  gmtOrderStart: string;
  gmtLastDelivery: string;
  gmtDelivery: string;
  gmtCreate: string;
  gmtModified: string;
  detailUrl: string;
  gmtPrintWaybill: string;
  gmtPrintPickingList: string;  gmtApplyLogisticsNo: string;

  shipType: string;
  appPackageTab: string;
  cnyOrderAmount: number;
  discountAmount: number;
  cnyDiscountAmount: number;
  buyerShippingFee: number;
  cnyBuyerShippingFee: number;
  commissionFee: number;
  cnyCommissionFee: number;
  taxFee: number;
  settleAmount: number;
  cnySettleAmount: number;
  profit: number;
  exchangeRate: number;
  consigneeName: string;
  consigneePhone: string;
  consigneeZip: string;
  buyerMessage: string;
  shippingMethod: string;
  deliveryOptionName: string;
  gmtPay: string;
  gmtLastCancel: string;
  shopName: string;
  platformName: string;
  siteName: string;
  items: Array<{
    platformItemId: string;
    platformSkuId: string;
    title: string;
    skuSubName: string;
    skuSubCnName?: string;
    quantity: number;
    price: number;
    originalPrice: number;
    picUrl: string;
  }>;
}

/** 新订单提醒（中台服务端轮询妙手消息提醒接口） */
export interface NewOrderTip {
  seq: number;
  id: string;
  shopName: string;
  orderSn: string;
  gmtCreate: string;
  siteName: string;
  platform: string;
  detailUrl: string;
  at: number;
}
