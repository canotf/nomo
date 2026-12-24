import React, { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import {
  Affix,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Descriptions,
  FloatButton,
  Image,
  Input,
  message,
  Modal,
  Pagination,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileDoneOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SearchOutlined,
  VerticalAlignBottomOutlined,
  VerticalAlignTopOutlined,
} from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import {
  applyTrackingAll,
  applyTrackingNo,
  bigBagLabelUrl,
  exportOrders,
  fetchBigBagCounts,
  fetchBigBagList,
  fetchBigBags,
  fetchErpShops,
  fetchOrderCounts,
  fetchWaybillPdf,
  fetchWaybillPrintLogs,
  forecastOrders,
  moveWaitShip,
  searchOrders,
  shipOrders,
} from '@/services/api';
import { EmptyBlock, erpErrorText } from '@/components/common';
import LoadingSkeleton, { LoadingOverlay } from '@/components/LoadingSkeleton';
import { fmtNum } from '@/utils';
import type { ColumnsType } from 'antd/es/table';
import type { BigBagCounts, BigBagListParams, BigBagRow, ForecastResult } from '@/services/api';
import type { ErpShop, OrderRow } from '@/types';

const { Text, Link, Paragraph, Title } = Typography;
const { RangePicker } = DatePicker;

const SHOP_STORE = 'nomo.items.shops';
const FORECAST_STORE = 'nomo.orders.forecast';
const SORT_STORE = 'nomo.orders.sortType';
const FORECAST_TAB = 'bigBagForecast'; // 主 Tab「发货预报」= 妙手「TikTok 发货预报」大包列表
const PAGE_SIZES = [20, 50, 100, 200];
const HEADER_HEIGHT = 48; // 顶部 sticky Header 高度
const AREA_DIVIDER: React.CSSProperties = {
  borderLeft: '1px solid #ece9f6',
  paddingLeft: 10,
};

/** 中台面单文件代理地址（带包裹 ID，后端按同样顺序写面单标注） */
function waybillFileUrl(pdfUrl: string, ids: string[]) {
  const qs = new URLSearchParams({ url: pdfUrl });
  if (ids.length) qs.set('ids', ids.join(','));
  return `/api/orders/waybill-file?${qs.toString()}`;
}

/** 记住上次选择的排序方向（刷新后仍沿用） */
function readSortType(): 'asc' | 'desc' {
  try {
    const v = localStorage.getItem(SORT_STORE);
    return v === 'asc' || v === 'desc' ? v : 'desc';
  } catch (e) {
    return 'desc';
  }
}

/** 发货预报大包状态名 / 揽收方式（对齐妙手官方枚举；列表固定查全部状态） */
const BIG_BAG_STATUS_LABEL: Record<string, string> = {
  wait_submit: '未提交',
  submit_fail: '提交失败',
  wait_out_storage: '已提交',
  has_out_storage: '已出库',
};
const BIG_BAG_HANDOVER_LABEL: Record<string, string> = {
  '1': 'TikTok揽收',
  '2': '商家自寄（第三方物流）',
  '3': '商家自送/集货点',
};
/** 站点筛选值用官方国家码（sites 必须和 globalShopId 同传；实测 TH 命中，分组码 SG_MY_TH_PH_VN_JP 会返回 0） */
const BIG_BAG_SITES = [
  { key: 'TH', label: '泰国 TH' },
  { key: 'SG', label: '新加坡 SG' },
  { key: 'MY', label: '马来西亚 MY' },
  { key: 'PH', label: '菲律宾 PH' },
  { key: 'VN', label: '越南 VN' },
  { key: 'JP', label: '日本 JP' },
  { key: 'GB', label: '英国 GB' },
  { key: 'DE', label: '德国 DE' },
  { key: 'FR', label: '法国 FR' },
  { key: 'IT', label: '意大利 IT' },
  { key: 'ES', label: '西班牙 ES' },
];

/** 状态 Tab（chip 配色；appPackageTab 取值） */
const TAB_META: Record<string, { label: string; color: string }> = {
  waitProcess: { label: '待处理', color: 'orange' },
  waitShip: { label: '待打单发货', color: 'blue' },
  shipSuccess: { label: '交运平台', color: 'cyan' },
  submitPlatform: { label: '交运平台', color: 'cyan' },
  waitReceiverConfirm: { label: '已发货', color: 'green' },
  isolation: { label: '已搁置', color: 'default' },
  closed: { label: '平台售后', color: 'red' },
};

/** 发货方式三值（按顺序平铺） */
const SHIP_TYPES = [
  { key: 'domestic', label: '跨境店国内发货' },
  { key: 'overseas', label: '跨境店海外仓发货' },
  { key: 'local', label: '本土店' },
];

/** 发货方式（shippingMethod 枚举：0=自寄 Drop-off / 1=上门揽收 Pick-up，推断） */
function shipMethodText(v: string) {
  if (v === '0') return 'Drop-off';
  if (v === '1') return 'Pick-up';
  return v || '—';
}

/** 倒计时（妙手同款「X天X小时X分X秒」） */
function countdown(to: string, now: number): string | null {
  if (!to) return null;
  const end = new Date(to.replace(/-/g, '/')).getTime();
  if (Number.isNaN(end)) return to;
  let s = Math.floor((end - now) / 1000);
  if (s <= 0) return '已超时';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${d}天${h}小时${m}分${sec}秒`;
}

/** 倒计时秒针：直接改 span 文本，不触发 React 重渲染（否则整页每秒重渲染会打断选字和图片预览） */
function CountdownText({ to }: { to: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !to) return;
    const t = setInterval(() => {
      const text = countdown(to, Date.now()) || '';
      if (el.textContent !== text) el.textContent = text;
    }, 1000);
    return () => clearInterval(t);
  }, [to]);
  return <span ref={ref}>{countdown(to, Date.now()) || ''}</span>;
}

/** 金额展示：主币种 + CNY 对照 */
function amt(cur: string, v: number, cny?: number) {
  return (
    <span>
      {cur} {fmtNum(v)}
      {cny != null && cny > 0 ? <Text type="secondary">（CNY {fmtNum(cny)}）</Text> : null}
    </span>
  );
}

/** 选中统计（对齐插件 content-erp-batch.js 的「N 条多件；N 条多 SKU；N 条 SKU 不同」） */
function selectionStatsText(rows: OrderRow[], selectedIds: string[]) {
  const picked = new Set(selectedIds);
  const infos = rows
    .filter((r) => picked.has(r.packageId))
    .map((r) => {
      const items = Array.isArray(r.items) ? r.items : [];
      const skus = [...new Set(items.map((it) => String(it.platformSkuId || '')).filter(Boolean))];
      const qty = items.reduce((a, it) => a + (Number(it.quantity) || 0), 0);
      return { skus, qty };
    })
    .filter((info) => info.skus.length || info.qty);
  if (!infos.length) return '';
  const sets = infos.map((info) => info.skus).filter((set) => set.length);
  const multiItem = infos.filter((info) => Number(info.qty) > 1).length;
  const multiSku = sets.filter((set) => set.length > 1).length;

  // 「SKU 不同」= 与选中行里出现最多的那组 SKU 不一致的行数（同插件口径）
  const keys = sets.map((set) => [...set].sort().join(','));
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) || 0) + 1);
  let modeKey = '';
  let modeCount = 0;
  for (const [key, count] of counts) {
    if (count > modeCount) {
      modeKey = key;
      modeCount = count;
    }
  }
  const diff = keys.filter((key) => key !== modeKey).length;

  const parts: string[] = [];
  if (multiItem > 0) parts.push(`${multiItem} 条多件`);
  if (multiSku > 0) parts.push(`${multiSku} 条多 SKU`);
  if (diff > 0) parts.push(`${diff} 条 SKU 不同`);
  return parts.length ? `；${parts.join('；')}` : '';
}

export default function Orders() {
  const [shopsLoading, setShopsLoading] = useState(true);
  const [orderLoaded, setOrderLoaded] = useState(false); // 初次加载：只有首次出骨架屏
  const [orderFetching, setOrderFetching] = useState(false);
  const [bigBagLoaded, setBigBagLoaded] = useState(false);
  const [bigBagFetching, setBigBagFetching] = useState(false);
  const [actionCount, setActionCount] = useState(0); // 写操作 / 获取面单等遮罩计数
  const orderLoadedRef = useRef(false);
  const orderSeq = useRef(0);
  const [shops, setShops] = useState<ErpShop[]>([]);
  const [tabs, setTabs] = useState<Array<{ key: string; label: string }>>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [tab, setTab] = useState('waitProcess');
  const [shopId, setShopId] = useState(''); // '' = 全部（平铺单选）
  const [shipType, setShipType] = useState(''); // '' = 全部
  const [orderSns, setOrderSns] = useState('');
  const [platformItemId, setPlatformItemId] = useState('');
  const [platformSkuId, setPlatformSkuId] = useState('');
  const [range, setRange] = useState<[string, string] | null>(null);
  const [rows, setRows] = useState<OrderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sortType, setSortType] = useState<'asc' | 'desc'>(readSortType);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [showTop, setShowTop] = useState(false); // 返回顶部（渐显）
  const [showBottom, setShowBottom] = useState(false); // 去底部（渐显）
  const [barLeft, setBarLeft] = useState(208); // 底栏左缘 = 内容区左缘（兼容侧边栏折叠）
  // 动作栏吸顶（滚过原位置后由 antd Affix 自动固定在 Header 下方，滚回时还原）
  const [toolbarPinned, setToolbarPinned] = useState(false);
  const [forecast, setForecast] = useState<ForecastResult | null>(() => {
    try {
      const s = sessionStorage.getItem(FORECAST_STORE);
      return s ? JSON.parse(s) : null;
    } catch (e) {
      return null;
    }
  });
  const [forecasting, setForecasting] = useState(false);
  // 「发货预报」Tab（妙手 TikTok 发货预报大包列表）
  const [bigBagShopId, setBigBagShopId] = useState('');
  const [bigBagQuickDate, setBigBagQuickDate] = useState<'' | 'today' | '7' | '30' | 'custom'>('');
  const [bigBagRange, setBigBagRange] = useState<[string, string] | null>(null);
  const [bigBagHasPrint, setBigBagHasPrint] = useState('');
  const [bigBagSites, setBigBagSites] = useState<string[]>([]);
  const [bigBagText, setBigBagText] = useState({
    appBigBagSn: '',
    firstMileBundleId: '',
    trackingNumber: '',
    platformOrderSn: '',
    appPackageNo: '',
    logisticsNo: '',
    note: '',
  });
  const [bigBagRows, setBigBagRows] = useState<BigBagRow[]>([]);
  const [bigBagTotal, setBigBagTotal] = useState(0);
  const [bigBagPage, setBigBagPage] = useState(1);
  const [bigBagPageSize, setBigBagPageSize] = useState(20);
  const [bigBagSelected, setBigBagSelected] = useState<string[]>([]);
  const [bigBagCounts, setBigBagCounts] = useState<BigBagCounts | null>(null);
  const bigBagSeq = useRef(0);

  // 浮动按钮显隐 + 底栏左缘测量
  useEffect(() => {
    const THRESHOLD = 300; // 滚动超过 ~半屏才出现，页面短则两个按钮都不出现
    const update = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      const distBottom = document.documentElement.scrollHeight - y - window.innerHeight;
      setShowTop(y > THRESHOLD);
      setShowBottom(distBottom > THRESHOLD);
      const el = document.querySelector('.ant-layout-content') as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.left > 0) setBarLeft(r.left);
      }
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  // 切到发货预报 Tab 时动作栏会卸载，清掉吸顶阴影状态
  useEffect(() => {
    if (tab === FORECAST_TAB) setToolbarPinned(false);
  }, [tab]);

  // 店铺列表（复用商品页缓存）
  useEffect(() => {
    let alive = true;
    const cached = sessionStorage.getItem(SHOP_STORE);
    if (cached) {
      try {
        setShops(JSON.parse(cached));
      } catch (e) {
        /* ignore */
      }
    }
    fetchErpShops()
      .then((r) => {
        if (!alive) return;
        setShops(r.shops || []);
        sessionStorage.setItem(SHOP_STORE, JSON.stringify(r.shops || []));
      })
      .catch(() => {})
      .finally(() => alive && setShopsLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const filters = useMemo(
    () => ({
      shopIds: shopId ? [shopId] : [],
      platformOrderSns: orderSns,
      orderSnsRp: 'ss' as const, // 全部模糊匹配
      platformItemId,
      itemIdRp: 'ss' as const,
      platformSkuId,
      shipType,
      gmtStartFrom: range ? range[0] : '',
      gmtStartTo: range ? range[1] : '',
    }),
    [shopId, orderSns, platformItemId, platformSkuId, shipType, range]
  );
  const selectedStatsSuffix = useMemo(() => selectionStatsText(rows, selected), [rows, selected]);

  /** 操作期间给列表区域加遮罩（不切骨架屏、不整页刷新） */
  function runAction<T>(fn: () => Promise<T>): Promise<T> {
    setActionCount((c) => c + 1);
    return fn().finally(() => setActionCount((c) => Math.max(0, c - 1)));
  }

  /** 面单已打印：本地更新时间戳 */
  function markWaybillsPrinted(ids: string[]) {
    const set = new Set(ids.filter(Boolean));
    if (!set.size) return;
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss');
    setRows((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        if (!set.has(r.packageId)) return r;
        changed = true;
        return { ...r, gmtPrintWaybill: now };
      });
      return changed ? next : prev;
    });
  }

  /** 运单号已申请：本地写入 gmtApplyLogisticsNo（隐藏「申请运单号」按钮） */
  function markTrackingApplied(ids: string[]) {
    const set = new Set(ids.filter(Boolean));
    if (!set.size) return;
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss');
    setRows((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        if (!set.has(r.packageId) || r.gmtApplyLogisticsNo) return r;
        changed = true;
        return { ...r, gmtApplyLogisticsNo: now };
      });
      return changed ? next : prev;
    });
  }

  /** 移入待打单 / 发货：本地移除行并更新总数、Tab 计数；整页清空时再补拉 */
  function moveOutRows(ids: string[], countsDelta: Record<string, number>) {
    const set = new Set(ids.filter(Boolean));
    if (!set.size) return;
    const removed = rows.filter((r) => set.has(r.packageId)).length;
    if (!removed) return;
    const nextTotal = Math.max(0, total - removed);
    const remaining = rows.length - removed;
    setRows((prev) => prev.filter((r) => !set.has(r.packageId)));
    setTotal(nextTotal);
    setSelected((prev) => prev.filter((id) => !set.has(id)));
    setCounts((prev) => {
      const next = { ...prev };
      for (const [k, d] of Object.entries(countsDelta)) {
        if (typeof next[k] === 'number') next[k] = Math.max(0, next[k] + d * removed);
      }
      return next;
    });
    if (remaining === 0) {
      if (page > 1) load(page - 1);
      else if (nextTotal > 0) load(page);
    }
  }

  /** 大包交接单已打印：本地更新大包列表与预报结果（同步 sessionStorage） */
  function markBigBagPrinted(ids: string[]) {
    const set = new Set(ids.filter(Boolean));
    if (!set.size) return;
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss');
    const patch = (b: BigBagRow) => (set.has(b.id) ? { ...b, hasPrint: '1', gmtPrint: now } : b);
    setBigBagRows((prev) => {
      let changed = false;
      const next = prev.map((b) => {
        if (!set.has(b.id)) return b;
        changed = true;
        return patch(b);
      });
      return changed ? next : prev;
    });
    setForecast((prev) => {
      if (!prev) return prev;
      const next: ForecastResult = {
        ...prev,
        ...(prev.bigBags ? { bigBags: prev.bigBags.map(patch) } : {}),
        ...(prev.groups
          ? { groups: prev.groups.map((g) => ({ ...g, bigBags: g.bigBags.map(patch) })) }
          : {}),
      };
      try {
        sessionStorage.setItem(FORECAST_STORE, JSON.stringify(next));
      } catch (e) {
        /* ignore */
      }
      return next;
    });
  }

  async function load(nextPage = page, patch: Record<string, unknown> = {}, opts: { counts?: boolean } = {}) {
    const seq = ++orderSeq.current;
    const withCounts = opts.counts ?? !orderLoadedRef.current;
    setOrderFetching(true);
    setError('');
    try {
      const nextSortType =
        patch.sortType === 'asc' || patch.sortType === 'desc' ? patch.sortType : sortType;
      const r = await searchOrders({
        ...filters,
        ...patch,
        tab: String(patch.tab ?? tab),
        page: nextPage,
        pageSize,
        sortType: nextSortType,
      });
      if (seq !== orderSeq.current) return;
      setRows(r.rows || []);
      setTotal(r.total || 0);
      setPage(nextPage);
      setSelected([]);
      if (r.tabs && r.tabs.length) setTabs(r.tabs);
      if (r.error) setError(erpErrorText(r.error));
      orderLoadedRef.current = true;
      setOrderLoaded(true);
      if (withCounts) {
        fetchOrderCounts()
          .then((c) => c.ok && setCounts(c.counts || {}))
          .catch(() => {});
      }
    } catch (e) {
      if (seq !== orderSeq.current) return;
      setRows([]);
      setTotal(0);
      setError(erpErrorText(String((e as Error).message || e)));
      orderLoadedRef.current = true;
      setOrderLoaded(true);
    } finally {
      if (seq === orderSeq.current) setOrderFetching(false);
    }
  }

  useEffect(() => {
    if (!shopsLoading) {
      loadBigBagCounts();
      if (tab === FORECAST_TAB) loadBigBags(1);
      else load(1, {}, { counts: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopsLoading]);

  /** 发货预报状态 / 店铺计数 */
  async function loadBigBagCounts() {
    try {
      const r = await fetchBigBagCounts();
      if (r.ok) setBigBagCounts(r);
    } catch (e) {
      /* ignore */
    }
  }

  /** 发货预报列表（妙手「TikTok 发货预报」大包列表，服务端筛选 + 分页） */
  async function loadBigBags(nextPage = bigBagPage, patch: Record<string, unknown> = {}) {
    const seq = ++bigBagSeq.current;
    setBigBagFetching(true);
    setError('');
    const q: BigBagListParams = {
      page: nextPage,
      pageSize: bigBagPageSize,
      appStatus: '', // 发货预报 Tab 固定查全部大包
      hasPrint: bigBagHasPrint,
      globalShopId: bigBagShopId,
      gmtType: 'gmt_create',
      gmtFrom: '',
      gmtTo: '',
      sites: bigBagShopId ? bigBagSites : [],
      ...bigBagText,
      ...patch,
    };
    q.gmtFrom = patch.gmtFrom !== undefined ? String(patch.gmtFrom) : bigBagRange ? bigBagRange[0] : '';
    q.gmtTo = patch.gmtTo !== undefined ? String(patch.gmtTo) : bigBagRange ? bigBagRange[1] : '';
    try {
      const r = await fetchBigBagList(q);
      if (seq !== bigBagSeq.current) return;
      setBigBagRows(r.rows || []);
      setBigBagTotal(r.total || 0);
      setBigBagPage(nextPage);
      setBigBagSelected([]);
      if (r.error) setError(erpErrorText(r.error));
      setBigBagLoaded(true);
    } catch (e) {
      if (seq !== bigBagSeq.current) return;
      setBigBagRows([]);
      setBigBagTotal(0);
      setError(erpErrorText(String((e as Error).message || e)));
      setBigBagLoaded(true);
    } finally {
      if (seq === bigBagSeq.current) setBigBagFetching(false);
    }
  }

  /** 主 Tab 切换：发货预报 Tab 只拉大包列表，不触发订单查询 */
  function switchMainTab(next: string) {
    if (next !== FORECAST_TAB) bigBagSeq.current++;
    setTab(next);
    setError('');
    if (next === FORECAST_TAB) loadBigBags(1);
    else load(1, { tab: next });
  }

  /** 行内「搜索此 SKUID / 产品ID」：填筛选并立即搜索 */
  function searchBy(patch: { platformSkuId?: string; platformItemId?: string }) {
    if (patch.platformSkuId != null) setPlatformSkuId(patch.platformSkuId);
    if (patch.platformItemId != null) setPlatformItemId(patch.platformItemId);
    load(1, patch);
  }

  /** 当前页吊起系统打印窗口（隐藏 iframe + print()，不跳新页面） */
  function printBlobUrl(objUrl: string) {
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    iframe.src = objUrl;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      setTimeout(() => {
        try {
          (iframe.contentWindow as Window).focus();
          (iframe.contentWindow as Window).print();
        } catch (e) {
          window.open(objUrl, '_blank', 'noopener'); // 兜底：浏览器不允许 iframe 打印时退回新标签
        }
        setTimeout(() => {
          iframe.remove();
          URL.revokeObjectURL(objUrl);
        }, 60000);
      }, 350);
    };
  }

  /** 取 PDF 字节并直接吊起当前页打印预览（面单 / 交接单） */
  async function fetchPdfBlobUrl(apiUrl: string) {
    const resp = await fetch(apiUrl);
    if (!resp.ok) {
      let reason = '';
      try {
        reason = (await resp.json()).error || '';
      } catch (e) {
        /* ignore */
      }
      throw new Error(reason || 'PDF 文件获取失败');
    }
    return URL.createObjectURL(await resp.blob());
  }

  /** 打印面单（已打印过的先确认；生成 PDF 后在当前页吊起打印窗口） */
  async function showWaybill(ids: string[]) {
    if (!ids.length) return message.warning('请先勾选包裹');
    // 已打印过面单的，再次打印先确认是否继续
    const printed = rows.filter((x) => ids.includes(x.packageId) && x.gmtPrintWaybill);
    if (printed.length) {
      const logRes = await fetchWaybillPrintLogs(printed.map((x) => x.packageId)).catch(() => null);
      const lines = logRes?.lines || {};
      const history = printed.flatMap((x) => (lines[x.packageId] || []).slice(0, 10));
      const go = await new Promise<boolean>((resolve) => {
        Modal.confirm({
          title: '已打印过面单，是否继续打印？',
          content: (
            <div>
              <div>
                {printed.length} 个包裹已打印过面单{printed.length < ids.length ? `（本次共 ${ids.length} 个包裹）` : ''}，继续将重新生成并打印。
              </div>
              {history.length ? (
                <div style={{ marginTop: 8, maxHeight: 160, overflowY: 'auto', color: '#8c8c8c', fontSize: 12 }}>
                  {history.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              ) : null}
            </div>
          ),
          okText: '继续打印',
          cancelText: '取消',
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        });
      });
      if (!go) return;
    }
    message.loading({ content: '正在生成面单…', key: 'wb', duration: 0 });
    try {
      await runAction(async () => {
        const r = await fetchWaybillPdf(ids);
        message.destroy('wb');
        if (!r.ok || !r.url) {
          message.error(`打印面单失败：${r.error || '未知错误'}`);
          return;
        }
        const markerIds = r.successIds && r.successIds.length ? r.successIds : ids;
        const objUrl = await fetchPdfBlobUrl(waybillFileUrl(r.url, markerIds));
        printBlobUrl(objUrl);
        message.success(`打印面单已生成${r.filename ? `（${r.filename}）` : ''}，已吊起打印窗口`);
        markWaybillsPrinted(markerIds); // 本地写打印标记，不再整页刷新
      });
    } catch (e) {
      message.destroy('wb');
      message.error(String((e as Error).message || e));
    }
  }

  /** 申请运单号（写操作，强确认） */
  function confirmApply(ids: string[]) {
    if (!ids.length) return message.warning('请先勾选包裹');
    Modal.confirm({
      title: `为 ${ids.length} 个包裹申请运单号？`,
      content: '这会在妙手真实发起申请运单号操作（不可撤销），请确认勾选的包裹无误。',
      okText: '确认申请',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        await runAction(async () => {
          try {
            const r = await applyTrackingNo(ids).catch((e) => ({ ok: false, error: String(e) }));
            if (r.ok) {
              message.success('申请已提交');
              markTrackingApplied(ids); // 本地写申请标记，不再整页刷新
            } else {
              message.error(`申请失败：${(r as { message?: string }).message || r.error || '未知错误'}`);
            }
          } catch (e) {
            message.error(String((e as Error).message || e));
          }
        });
      },
    });
  }

  /** 全部申请运单号：对当前筛选命中的全部订单分批申请 */
  function confirmApplyAll() {
    Modal.confirm({
      title: '对当前筛选命中的全部订单申请运单号？',
      content: '这会在妙手真实批量发起申请运单号操作（不可撤销）。之后新进的单可再次点击补申请。',
      okText: '确认申请',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        await runAction(async () => {
          message.loading({ content: '正在批量申请运单号…', key: 'applyAll', duration: 0 });
          try {
            const r = await applyTrackingAll({ ...filters, tab }).catch((e) => ({
              ok: false,
              error: String(e),
              total: 0,
              applied: 0,
              failed: 0,
            }));
            message.destroy('applyAll');
            if (r.ok) {
              message.success(`批量申请完成：成功 ${r.applied} / 共 ${r.total}`);
              // 当前页还没运单号的都标记为已申请（其余页下次查询自然带上最新标记）
              const eligible = rows
                .filter((x) => !x.logisticsNo && !x.gmtApplyLogisticsNo)
                .map((x) => x.packageId);
              markTrackingApplied(eligible);
            } else {
              const msg = (r as { message?: string }).message;
              message.error(`批量申请异常${msg ? `：${msg}` : `（成功 ${r.applied}，失败 ${r.failed}）`}`);
              if (r.applied > 0) load(page); // 部分成功时同步真实状态
            }
          } catch (e) {
            message.destroy('applyAll');
            message.error(String((e as Error).message || e));
          }
        });
      },
    });
  }

  /** 移入待打单（写操作，强确认；支持批量或单行传入） */
  function confirmMove(ids: string[]) {
    if (!ids.length) return message.warning('请先勾选包裹');
    Modal.confirm({
      title: `把 ${ids.length} 个包裹移入待打单？`,
      content: '这会在妙手真实发起移入待打单操作（不可撤销）。',
      okText: '确认移入',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        await runAction(async () => {
          try {
            const r = await moveWaitShip(ids).catch((e) => ({ ok: false, error: String(e) }));
            if (r.ok) {
              message.success('已移入待打单');
              moveOutRows(ids, { waitProcess: -1, waitShip: 1 });
            } else {
              message.error(`移入失败：${(r as { message?: string }).message || r.error || '未知错误'}`);
            }
          } catch (e) {
            message.error(String((e as Error).message || e));
          }
        });
      },
    });
  }

  /** 发货（写操作，强确认；官方 /order/package/shipPackages） */
  function confirmShip(ids: string[]) {
    if (!ids.length) return message.warning('请先勾选包裹');
    Modal.confirm({
      title: `确认发货 ${ids.length} 个包裹？`,
      content: '这会在妙手真实提交发货（不可撤销），请确认包裹及运单信息无误。',
      okText: '确认发货',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        await runAction(async () => {
          try {
            const r = await shipOrders(ids).catch((e) => ({ ok: false, error: String(e) }));
            if (r.ok) {
              message.success('发货已提交');
              moveOutRows(ids, { waitShip: -1, shipSuccess: 1 });
            } else {
              message.error(`发货失败：${(r as { message?: string }).message || r.error || '未知错误'}`);
            }
          } catch (e) {
            message.error(String((e as Error).message || e));
          }
        });
      },
    });
  }

  /** 发货预报：mode=check 只核对（不消耗预报机会）；selected 勾选；all 跨页全量 */
  function confirmForecast(mode: 'check' | 'selected' | 'all') {
    if (mode === 'selected' && !selected.length) return message.warning('请先勾选包裹');
    const isAll = mode === 'all';
    const title =
      mode === 'check'
        ? `核对当前筛选的全部订单（不执行预报）？`
        : isAll
          ? '对当前筛选命中的全部订单执行发货预报？'
          : `对勾选的 ${selected.length} 个包裹执行发货预报？`;
    Modal.confirm({
      title,
      content: (
        <div>
          <div>
            {mode === 'check'
              ? '仅跨页收集并核对全部包裹是否齐全、满足组包条件，不会创建大包。'
              : '这会在妙手真实创建并提交「TikTok 发货预报」（商家自送/集货点），不可撤销。'}
          </div>
          {mode !== 'check' ? (
            <div style={{ marginTop: 8, color: '#8c8c8c' }}>
              提交前自动核对零遗漏；若有缺失或不合规包裹将直接中止，不消耗预报机会。
            </div>
          ) : null}
        </div>
      ),
      okText: mode === 'check' ? '开始核对' : '核对并执行预报',
      okButtonProps: mode === 'check' ? {} : { danger: true },
      cancelText: '取消',
      onOk: async () => {
        setForecasting(true);
        try {
          await runAction(async () => {
            message.loading({ content: mode === 'check' ? '正在核对…' : '正在核对并跨页收集…', key: 'fc', duration: 0 });
            try {
              const r = await forecastOrders({
                mode,
                packageIds: mode === 'selected' ? selected : undefined,
                ...filters,
                tab,
                sortType,
              });
              message.destroy('fc');
              if (!r.ok) {
                const detail = [
                  r.error && `原因：${r.error}`,
                  r.missing?.length ? `缺失 ${r.missing.length} 个包裹` : '',
                  r.invalid?.length ? `不合规 ${r.invalid.length} 个包裹` : '',
                ]
                  .filter(Boolean)
                  .join('；');
                message.error(`预报未执行：${detail || '未知错误'}`);
                return;
              }
              if (mode === 'check') {
                message.success(
                  `核对通过：共 ${r.targetCount ?? 0} 个包裹，将分为 ${r.bigBagList?.length ?? 0} 个大包（零遗漏）`
                );
                return;
              }
              const next: ForecastResult = { ...r, mode };
              setForecast(next);
              sessionStorage.setItem(FORECAST_STORE, JSON.stringify(next));
              message.success(
                `预报完成：${r.targetCount ?? 0} 个包裹，成功生成 ${r.bigBagSns?.length ?? r.addSuccessCount ?? 0} 个大包`
              );
              load(page); // 已加载过 → 走遮罩；大包已新建，顺手刷新发货预报计数
              loadBigBagCounts();
            } catch (e) {
              message.destroy('fc');
              message.error(String((e as Error).message || e));
            }
          });
        } finally {
          setForecasting(false);
        }
      },
    });
  }

  /** 按大包单号回查妙手「TikTok 发货预报」大包数据并更新结果 */
  async function refreshForecast() {
    const sns = forecast?.bigBagSns || [];
    if (!sns.length) return message.info('暂无预报结果');
    message.loading({ content: '正在刷新大包数据…', key: 'bb', duration: 0 });
    try {
      const r = await fetchBigBags(sns);
      message.destroy('bb');
      if (!r.ok) return message.error('刷新大包失败');
      const next: ForecastResult = { ...forecast!, bigBags: r.bigBags, groups: r.groups };
      setForecast(next);
      sessionStorage.setItem(FORECAST_STORE, JSON.stringify(next));
      message.success(`已刷新 ${r.bigBags.length} 个大包`);
    } catch (e) {
      message.destroy('bb');
      message.error(String((e as Error).message || e));
    }
  }

  /** 大包交接单：取字节后一键吊起当前页打印预览（可反复获取，不消耗预报机会） */
  function labelApiUrl(b: BigBagRow) {
    return bigBagLabelUrl([b.id], { [b.id]: b.waybillUrl });
  }
  async function printBigBagLabel(b: BigBagRow) {
    message.loading({ content: '正在获取交接单…', key: 'bbPrint', duration: 0 });
    try {
      await runAction(async () => {
        const objUrl = await fetchPdfBlobUrl(labelApiUrl(b));
        message.destroy('bbPrint');
        printBlobUrl(objUrl);
        markBigBagPrinted([b.id]); // 本地写打印标记，不再刷新大包列表
      });
    } catch (e) {
      message.destroy('bbPrint');
      message.error(`打印交接单失败：${String((e as Error).message || e)}`);
    }
  }

  /** 交运平台「全部预报」结果卡片内的大包包裹面单：一键吊起当前页打印预览 */
  async function showBigBagWaybills(b: BigBagRow) {
    const ids = b.packages.map((p) => p.packageId).filter(Boolean);
    if (!ids.length) return message.warning('该大包暂无包裹明细');
    message.loading({ content: '正在获取包裹面单…', key: 'bbWb', duration: 0 });
    try {
      await runAction(async () => {
        const r = await fetchWaybillPdf(ids);
        if (!r.ok || !r.url) {
          message.destroy('bbWb');
          message.error(`获取面单失败：${r.error || '未知错误'}`);
          return;
        }
        const markerIds = r.successIds && r.successIds.length ? r.successIds : ids;
        const objUrl = await fetchPdfBlobUrl(waybillFileUrl(r.url, markerIds));
        message.destroy('bbWb');
        printBlobUrl(objUrl);
        markWaybillsPrinted(markerIds);
      });
    } catch (e) {
      message.destroy('bbWb');
      message.error(String((e as Error).message || e));
    }
  }

  /** 创建时间快捷项（今天 / 近7天 / 近30天；与官方 gmtType=gmt_create 同口径） */
  function setBigBagDate(quick: 'today' | '7' | '30' | 'custom') {
    setBigBagQuickDate(quick);
    if (quick === 'custom') return;
    const end = new Date();
    const fmt = (d: Date) => {
      const p = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    };
    const start = new Date(end);
    start.setDate(end.getDate() - (quick === 'today' ? 0 : quick === '7' ? 6 : 29));
    const range: [string, string] = [`${fmt(start)} 00:00:00`, `${fmt(end)} 23:59:59`];
    setBigBagRange(range);
    loadBigBags(1, { gmtFrom: range[0], gmtTo: range[1] });
  }

  function resetBigBags() {
    setBigBagShopId('');
    setBigBagQuickDate('');
    setBigBagRange(null);
    setBigBagHasPrint('');
    setBigBagSites([]);
    const empty = { appBigBagSn: '', firstMileBundleId: '', trackingNumber: '', platformOrderSn: '', appPackageNo: '', logisticsNo: '', note: '' };
    setBigBagText(empty);
    loadBigBags(1, { appStatus: '', globalShopId: '', hasPrint: '', gmtFrom: '', gmtTo: '', sites: [], ...empty });
  }

  const selectAllBigBags = () => setBigBagSelected(bigBagRows.map((b) => b.id));
  const invertSelectBigBags = () => {
    const cur = new Set(bigBagSelected);
    setBigBagSelected(bigBagRows.map((b) => b.id).filter((id) => !cur.has(id)));
  };

  /** 批量打印已选大包交接单（中台代理字节，当前页吊起打印窗口） */
  async function printSelectedBigBagLabels() {
    const list = bigBagRows.filter((b) => bigBagSelected.includes(b.id));
    if (!list.length) return message.warning('请先勾选大包');
    const map: Record<string, string> = {};
    for (const b of list) if (b.waybillUrl) map[b.id] = b.waybillUrl;
    message.loading({ content: '正在获取交接单…', key: 'bbBatch', duration: 0 });
    try {
      await runAction(async () => {
        const objUrl = await fetchPdfBlobUrl(bigBagLabelUrl(list.map((b) => b.id), map));
        message.destroy('bbBatch');
        printBlobUrl(objUrl);
        markBigBagPrinted(list.map((b) => b.id));
      });
    } catch (e) {
      message.destroy('bbBatch');
      message.error(`打印交接单失败：${String((e as Error).message || e)}`);
    }
  }

  /** 导出 CSV（当前筛选，实时分页拉妙手） */
  async function doExport() {
    message.loading({ content: '正在导出…', key: 'exp', duration: 0 });
    try {
      const r = await exportOrders({ ...filters, tab, sortType });
      message.destroy('exp');
      if (!r.ok || !r.csv) return message.error(`导出失败：${r.error || '未知错误'}`);
      const blob = new Blob([r.csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `订单导出_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
      message.success(`已导出 ${r.total} 条`);
    } catch (e) {
      message.destroy('exp');
      message.error(String((e as Error).message || e));
    }
  }

  function resetAll() {
    setShopId('');
    setShipType('');
    setOrderSns('');
    setPlatformItemId('');
    setPlatformSkuId('');
    setRange(null);
    load(1, { shopIds: [], shipType: '', platformOrderSns: '', platformItemId: '', platformSkuId: '', gmtStartFrom: '', gmtStartTo: '' }, { counts: true });
  }

  const toggleSelect = (id: string, on: boolean) => {
    setSelected((prev) => (on ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)));
  };
  const selectAll = () => setSelected(rows.map((r) => r.packageId));
  const invertSelect = () => {
    const cur = new Set(selected);
    setSelected(rows.map((r) => r.packageId).filter((id) => !cur.has(id)));
  };

  /** 妙手式订单卡片（纯组件库 small 风格） */
  function OrderCard({ r }: { r: OrderRow }) {
    const tabMeta = TAB_META[r.appPackageTab] || { label: r.appPackageStatusText || r.appPackageStatus, color: 'default' };
    const canApplyTracking = tab === 'waitProcess' && !r.logisticsNo && !r.gmtApplyLogisticsNo; // 仅「待处理」且未申请运单号才显示
    return (
      <Card size="small">
        {/* 操作行（妙手同款：独立一行靠左，右侧打印标记） */}
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
          <Space size={8}>
            <Checkbox checked={selected.includes(r.packageId)} onChange={(e) => toggleSelect(r.packageId, e.target.checked)} />
            <Button size="small" onClick={() => showWaybill([r.packageId])}>
              打印面单
            </Button>
            {tab === 'waitShip' ? (
              <Button size="small" type="primary" onClick={() => confirmShip([r.packageId])}>
                发货
              </Button>
            ) : null}
            {canApplyTracking ? (
              <Button size="small" onClick={() => confirmApply([r.packageId])}>
                申请运单号
              </Button>
            ) : null}
            {tab === 'waitProcess' ? (
              <Button size="small" onClick={() => confirmMove([r.packageId])}>
                移入待打单
              </Button>
            ) : null}
          </Space>
          <Space size={8} style={{ marginLeft: 'auto' }}>
            {r.detailUrl ? (
              <Tooltip title="查看详情">
                <a
                  href={r.detailUrl}
                  target="_blank"
                  rel="noopener"
                  style={{ color: '#7c3aed', fontSize: 16, lineHeight: 1, display: 'inline-flex' }}
                >
                  <EyeOutlined />
                </a>
              </Tooltip>
            ) : null}
            <Tooltip title={r.gmtPrintWaybill ? `面单已打印 ${r.gmtPrintWaybill}` : '面单未打印'}>
              <PrinterOutlined style={{ color: r.gmtPrintWaybill ? '#7c3aed' : '#bfbfbf', fontSize: 16, cursor: 'default' }} />
            </Tooltip>
            <Tooltip title={r.gmtPrintPickingList ? `拣货单已打印 ${r.gmtPrintPickingList}` : '拣货单未打印'}>
              <FileDoneOutlined style={{ color: r.gmtPrintPickingList ? '#7c3aed' : '#bfbfbf', fontSize: 16, cursor: 'default' }} />
            </Tooltip>
          </Space>
        </div>

        {/* 订单抬头行 */}
        <Space size={4} wrap style={{ marginBottom: 8 }}>
          <Tag color={tabMeta.color}>{tabMeta.label}</Tag>
          <Text>
            [{r.platformName || 'TikTok'}全球-{r.siteName || '—'}]
          </Text>
          <Text strong>
            {r.shopName}
            {r.siteName ? ` - ${r.siteName}` : ''}
          </Text>
          <Text copyable={{ text: r.platformOrderSn, tooltips: ['复制订单号', '已复制'] }}>{r.platformOrderSn}</Text>
          <Text type="secondary">支付途径: {r.paymentMethod || '—'}</Text>
        </Space>

        {/* 数据五列 */}
        <Row gutter={12}>
          {/* 产品信息：占整行 60%，右侧四个功能区合计 40%（各 10%） */}
          <Col flex="0 0 60%">
            {r.items.map((it, i) => {
              const qty = Number(it.quantity) || 0;
              const multi = qty > 1;
              const specCn = it.skuSubCnName || '';
              const specOrig = it.skuSubName || '';
              const dualSpec = !!specCn && specCn !== specOrig;
              return (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    marginBottom: i < r.items.length - 1 ? 8 : 0,
                  }}
                >
                  <Image src={it.picUrl} width={48} height={48} fallback="" preview={{ mask: '查看' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Paragraph ellipsis={{ rows: 2, tooltip: it.title }} style={{ marginBottom: 0 }}>
                      {it.title}
                    </Paragraph>
                    {dualSpec ? (
                      <>
                        <div>
                          <Text type="secondary">产品规格(中): </Text>
                          {specCn}
                        </div>
                        {specOrig ? (
                          <div>
                            <Text type="secondary">产品规格(原): </Text>
                            {specOrig}
                          </div>
                        ) : null}
                      </>
                    ) : specOrig || specCn ? (
                      <div>
                        <Text type="secondary">产品规格: </Text>
                        {specOrig || specCn}
                      </div>
                    ) : null}
                    <div>
                      <Text type="secondary">产品单价: </Text>
                      {amt(r.currency, it.price)}
                    </div>
                    {it.platformSkuId ? (
                      <div>
                        SKU ID: {it.platformSkuId}{' '}
                        <Link onClick={() => searchBy({ platformSkuId: it.platformSkuId })}>搜索此SKUID</Link>
                      </div>
                    ) : null}
                    <div>
                      产品 ID: {it.platformItemId}{' '}
                      <Link onClick={() => searchBy({ platformItemId: it.platformItemId })}>搜索此产品ID</Link>
                    </div>
                  </div>
                  {/* 件数：右侧对齐；1 件黑色，多件红色加粗放大 */}
                  <div
                    style={{
                      flex: 'none',
                      textAlign: 'right',
                      lineHeight: '26px',
                      fontSize: multi ? 22 : 18,
                      fontWeight: multi ? 700 : 600,
                      color: multi ? '#cf1322' : '#000',
                    }}
                  >
                    ×{qty}
                  </div>
                </div>
              );
            })}
          </Col>

          {/* 订单金额 */}
          <Col flex="1 1 0" style={AREA_DIVIDER}>
            <Descriptions
              size="small"
              column={1}
              items={[
                { key: 'q', label: '产品数量', children: r.itemQuantity },
                { key: 'amt', label: '订单金额', children: amt(r.currency, r.orderAmount, r.cnyOrderAmount) },
                { key: 'dis', label: '优惠', children: amt(r.currency, r.discountAmount, r.cnyDiscountAmount) },
                { key: 'ship', label: '买家运费', children: amt(r.currency, r.buyerShippingFee, r.cnyBuyerShippingFee) },
                { key: 'fee', label: '平台佣金', children: amt(r.currency, r.commissionFee, r.cnyCommissionFee) },
                { key: 'tax', label: '税费', children: amt(r.currency, r.taxFee) },
                { key: 'settle', label: '预估结算金额', children: amt(r.currency, r.settleAmount, r.cnySettleAmount) },
                {
                  key: 'profit',
                  label: '预估利润',
                  children: amt(r.currency, r.exchangeRate > 0 ? r.profit * r.exchangeRate : 0, r.profit),
                },
              ]}
            />
          </Col>

          {/* 收件人 */}
          <Col flex="1 1 0" style={AREA_DIVIDER}>
            <Descriptions
              size="small"
              column={1}
              items={[
                { key: 'c', label: '收件地区', children: r.consigneeCountry || '—' },
                { key: 'n', label: '姓名', children: r.consigneeName || '—' },
                { key: 'p', label: '联系电话', children: r.consigneePhone || '—' },
                {
                  key: 'a',
                  label: '省州/邮编',
                  children: [r.consigneeState, r.consigneeZip].filter(Boolean).join(' / ') || '—',
                },
                { key: 'm', label: '买家留言', children: r.buyerMessage || '—' },
              ]}
            />
          </Col>

          {/* 包裹号 & 物流信息 */}
          <Col flex="1 1 0" style={AREA_DIVIDER}>
            <Descriptions
              size="small"
              column={1}
              items={[
                {
                  key: 'no',
                  label: '包裹号',
                  children: (
                    <Text copyable={{ text: r.appPackageNo, tooltips: ['复制包裹号', '已复制'] }}>{r.appPackageNo}</Text>
                  ),
                },
                { key: 'sm', label: '发货方式', children: shipMethodText(r.shippingMethod) },
                {
                  key: 'lm',
                  label: '物流方式',
                  children: [r.deliveryOptionName, r.logisticsCompany].filter(Boolean).join(' ') || '—',
                },
                {
                  key: 'tn',
                  label: '跟踪号',
                  children: r.logisticsNo ? (
                    <Text copyable={{ text: r.logisticsNo, tooltips: ['复制跟踪号', '已复制'] }}>{r.logisticsNo}</Text>
                  ) : (
                    '—'
                  ),
                },
              ]}
            />
          </Col>

          {/* 时间 */}
          <Col flex="1 1 0" style={AREA_DIVIDER}>
            <Descriptions
              size="small"
              column={1}
              items={[
                { key: 't1', label: '下单', children: r.gmtOrderStart || '—' },
                { key: 't2', label: '付款', children: r.gmtPay || '—' },
                {
                  key: 't3',
                  label: '发货',
                  children: r.gmtDelivery ? (
                    r.gmtDelivery
                  ) : r.gmtLastDelivery ? (
                    <Text type="danger">
                      <CountdownText to={r.gmtLastDelivery} />
                    </Text>
                  ) : (
                    '—'
                  ),
                },
                {
                  key: 't4',
                  label: '取消',
                  children: r.gmtLastCancel ? (
                    <Text type="danger">
                      <CountdownText to={r.gmtLastCancel} />
                    </Text>
                  ) : (
                    '—'
                  ),
                },
              ]}
            />
          </Col>
        </Row>
      </Card>
    );
  }

  /** 发货预报列表（对齐妙手「TikTok 发货预报」页布局） */
  function BigBagForecastView() {
    const columns: ColumnsType<BigBagRow> = [
      {
        title: '大包单号',
        dataIndex: 'sn',
        width: 210,
        render: (v: string, b) => (
          <div>
            <Text copyable={{ text: v, tooltips: ['复制大包单号', '已复制'] }}>{v}</Text>
            {b.note ? (
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  备注：{b.note}
                </Text>
              </div>
            ) : null}
          </div>
        ),
      },
      {
        title: '交接单信息',
        width: 190,
        render: (_, b) => (
          <div>
            <div>
              <Text type="secondary">大包ID：</Text>
              <Text copyable={{ text: b.firstMileBundleId, tooltips: ['复制大包ID', '已复制'] }}>
                {b.firstMileBundleId || '--'}
              </Text>
            </div>
            {b.handoverMethodDetail === '2' && b.trackingNumber ? (
              <div>
                <Text type="secondary">运单号：</Text>
                <Text>{b.trackingNumber}</Text>
              </div>
            ) : null}
          </div>
        ),
      },
      {
        title: '全球店铺/站点',
        width: 170,
        render: (_, b) => (
          <div>
            <div>{b.shopName || b.globalShopId}</div>
            <Tag style={{ marginTop: 2, marginBottom: 0 }}>{b.siteName || b.site}</Tag>
          </div>
        ),
      },
      {
        title: '揽收方式',
        width: 170,
        render: (_, b) => BIG_BAG_HANDOVER_LABEL[b.handoverMethodDetail] || b.shippingProviderName || '--',
      },
      {
        title: '总包裹数/已揽收',
        width: 130,
        align: 'center',
        render: (_, b) => (
          <span>
            {b.packageCount} <Text type="secondary">/</Text> {b.packageCountForShipped}
          </span>
        ),
      },
      {
        title: '状态',
        width: 110,
        render: (_, b) => (
          <div>
            <Tag color={b.appStatus === 'submit_fail' ? 'red' : b.appStatus === 'has_out_storage' ? 'green' : 'cyan'}>
              {BIG_BAG_STATUS_LABEL[b.appStatus] || b.appStatus}
            </Tag>
            {b.submitFailReason ? (
              <div style={{ color: '#cf1322', fontSize: 12 }}>失败原因：{b.submitFailReason}</div>
            ) : null}
          </div>
        ),
      },
      {
        title: '打印',
        width: 64,
        align: 'center',
        render: (_, b) => (
          <Tooltip title={b.gmtPrint ? `已打印交接单 ${b.gmtPrint}` : '未打印交接单（点击打印）'}>
            <PrinterOutlined
              onClick={() => printBigBagLabel(b)}
              style={{ color: b.hasPrint === '1' ? '#7c3aed' : '#bfbfbf', fontSize: 16, cursor: 'pointer' }}
            />
          </Tooltip>
        ),
      },
      {
        title: '时间',
        width: 200,
        render: (_, b) => (
          <div style={{ fontSize: 12 }}>
            <div>
              <Text type="secondary">创建：</Text>
              {b.gmtCreate || '--'}
            </div>
            {b.gmtSubmit ? (
              <div>
                <Text type="secondary">提交：</Text>
                {b.gmtSubmit}
              </div>
            ) : null}
            {b.gmtOutStorage ? (
              <div>
                <Text type="secondary">出库：</Text>
                {b.gmtOutStorage}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        title: '操作',
        width: 175,
        align: 'right',
        fixed: 'right',
        render: (_, b) => (
          <Button size="small" type="link" style={{ padding: 0 }} onClick={() => printBigBagLabel(b)}>
            打印交接单
          </Button>
        ),
      },
    ];

    return (
      <>
        {/* 标题与说明（妙手同款） */}
        <Card size="small">
          <Title level={5} style={{ marginBottom: 4 }}>
            TikTok发货预报
          </Title>
          <Text type="secondary" style={{ fontSize: 12 }}>
            TikTok平台，支持跨境店铺组包预报，且暂不支持 UK/LIS 站点订单组包预报。出库状态仅为妙手内区分大包是否已出库，与平台仓库是否揽收无关。
          </Text>
        </Card>

        <Card size="small">
          <Space direction="vertical" size="small" style={{ display: 'flex' }}>
            {/* 全球店铺快捷筛选（计数来自官方 getGlobalShopIdCountList） */}
            <Space size={4} wrap>
              <Text type="secondary">全球店铺：</Text>
              <Button
                size="small"
                type={!bigBagShopId ? 'primary' : 'default'}
                onClick={() => {
                  setBigBagShopId('');
                  setBigBagSites([]);
                  loadBigBags(1, { globalShopId: '', sites: [] });
                }}
              >
                全部 ({fmtNum(bigBagCounts?.total || 0)})
              </Button>
              {(bigBagCounts?.shopCounts || []).map((s) => (
                <Button
                  key={s.globalShopId}
                  size="small"
                  type={bigBagShopId === s.globalShopId ? 'primary' : 'default'}
                  onClick={() => {
                    const next = bigBagShopId === s.globalShopId ? '' : s.globalShopId;
                    setBigBagShopId(next);
                    setBigBagSites([]);
                    loadBigBags(1, { globalShopId: next, sites: [] });
                  }}
                >
                  {s.shopNick || s.platformShopName} ({fmtNum(Number(s.count) || 0)})
                </Button>
              ))}
            </Space>

            {/* 创建时间 + 文本/下拉筛选 */}
            <Space size={8} wrap>
              <Text type="secondary">创建时间：</Text>
              {(
                [
                  { key: 'today', label: '今天' },
                  { key: '7', label: '近7天' },
                  { key: '30', label: '近30天' },
                  { key: 'custom', label: '自定义' },
                ] as const
              ).map((q) => (
                <Button
                  key={q.key}
                  size="small"
                  type={bigBagQuickDate === q.key ? 'primary' : 'default'}
                  onClick={() => setBigBagDate(q.key)}
                >
                  {q.label}
                </Button>
              ))}
              <RangePicker
                size="small"
                format="YYYY-MM-DD HH:mm:ss"
                placeholder={['开始时间', '结束时间']}
                value={bigBagRange ? [dayjs(bigBagRange[0]), dayjs(bigBagRange[1])] : null}
                onChange={(_v, strs) => {
                  const r = strs && strs[0] && strs[1] ? ([strs[0], strs[1]] as [string, string]) : null;
                  setBigBagRange(r);
                  setBigBagQuickDate(r ? 'custom' : '');
                  loadBigBags(1, { gmtFrom: r ? r[0] : '', gmtTo: r ? r[1] : '' });
                }}
              />
              <Select
                size="small"
                style={{ width: 130 }}
                placeholder="交接单打印状态"
                allowClear
                value={bigBagHasPrint || undefined}
                onChange={(v) => {
                  setBigBagHasPrint(v || '');
                  loadBigBags(1, { hasPrint: v || '' });
                }}
                options={[
                  { label: '已打印', value: '1' },
                  { label: '未打印', value: '0' },
                ]}
              />
              <Select
                size="small"
                mode="multiple"
                maxTagCount="responsive"
                style={{ width: 190 }}
                placeholder="站点：全部"
                disabled={!bigBagShopId}
                value={bigBagSites}
                onChange={(v) => {
                  setBigBagSites(v);
                  loadBigBags(1, { sites: v });
                }}
                options={BIG_BAG_SITES.map((s) => ({ label: s.label, value: s.key }))}
              />
            </Space>

            <Space size={8} wrap>
              {(
                [
                  ['appBigBagSn', '大包单号'],
                  ['firstMileBundleId', '大包ID'],
                  ['trackingNumber', '运单号'],
                  ['platformOrderSn', '订单号'],
                  ['appPackageNo', '包裹号'],
                  ['logisticsNo', '小包运单号'],
                  ['note', '备注'],
                ] as const
              ).map(([k, label]) => (
                <Input.Search
                  key={k}
                  size="small"
                  placeholder={label}
                  allowClear
                  style={{ width: 160 }}
                  value={bigBagText[k]}
                  onChange={(e) => setBigBagText((prev) => ({ ...prev, [k]: e.target.value }))}
                  onSearch={() => loadBigBags(1, { [k]: bigBagText[k] })}
                />
              ))}
            </Space>
          </Space>
        </Card>

        {/* 操作栏（只读查看 + 打印，不做发货/出库写操作） */}
        <Card size="small">
          <Space size={8} wrap>
            <Button size="small" disabled={!bigBagSelected.length} onClick={printSelectedBigBagLabels}>
              打印交接单
            </Button>
            <Button size="small" type="primary" icon={<SearchOutlined />} loading={bigBagFetching} onClick={() => loadBigBags(1)}>
              搜索
            </Button>
            <Button size="small" icon={<ReloadOutlined />} onClick={resetBigBags}>
              重置
            </Button>
          </Space>
        </Card>

        {error ? <Text type="danger">{error}</Text> : null}

        {!bigBagLoaded ? (
          <LoadingSkeleton loading variant="table" rows={5} />
        ) : (
          <LoadingOverlay loading={bigBagFetching || actionCount > 0}>
            {bigBagRows.length === 0 ? (
              <EmptyBlock title="暂无发货预报大包" />
            ) : (
              <Table<BigBagRow>
                size="small"
                rowKey="id"
                columns={columns}
                dataSource={bigBagRows}
                pagination={false}
                scroll={{ x: 1520 }}
                rowSelection={{
                  selectedRowKeys: bigBagSelected,
                  onChange: (keys) => setBigBagSelected(keys.map(String)),
                  columnWidth: 36,
                }}
              />
            )}
          </LoadingOverlay>
        )}
      </>
    );
  }

  return (
    /* 字号 / 圆角 / 控件高度统一走中台全局主题（app.tsx，跟 Button 的紧凑规格一致） */
    <PageContainer title="订单处理">
      <div className="nomo-orders-page">
      <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
        {/* 筛选区 */}
        <Card size="small">
          <Space direction="vertical" size="small" style={{ display: 'flex' }}>
            {/* 状态 Tab（计数来自本地库） */}
            <Space size={4} wrap>
              {(tabs.length
                ? tabs
                : [
                    { key: 'waitProcess', label: '待处理' },
                    { key: 'waitShip', label: '待打单发货' },
                    { key: 'shipSuccess', label: '交运平台' },
                    { key: 'waitReceiverConfirm', label: '已发货' },
                    { key: 'isolation', label: '已搁置' },
                    { key: 'closed', label: '平台售后' },
                    { key: 'all', label: '全部' },
                  ]
              ).map((t) => {
                const on = tab === t.key;
                const cnt = counts[t.key];
                return (
                  <Button
                    key={t.key}
                    type={on ? 'primary' : 'text'}
                    size="small"
                    onClick={() => {
                      setTab(t.key);
                      load(1, { tab: t.key });
                    }}
                  >
                    {t.label}
                    {cnt != null ? ` (${fmtNum(cnt)})` : ''}
                  </Button>
                );
              })}
              <Button
                key={FORECAST_TAB}
                type={tab === FORECAST_TAB ? 'primary' : 'text'}
                size="small"
                onClick={() => switchMainTab(FORECAST_TAB)}
              >
                发货预报{bigBagCounts ? ` (${fmtNum(bigBagCounts.total)})` : ''}
              </Button>
            </Space>
          </Space>
        </Card>

        {/* 发货预报 Tab 只显示大包列表；其余 Tab 显示订单筛选与卡片 */}
        {tab === FORECAST_TAB ? (
          <BigBagForecastView />
        ) : (
          <>
            {/* 筛选店铺（平铺单选） */}
            <Space size={4} wrap>
              <Text type="secondary">筛选店铺：</Text>
              <Button size="small" type={!shopId ? 'primary' : 'default'} onClick={() => { setShopId(''); load(1, { shopIds: [] }); }}>
                全部
              </Button>
              {shops.map((s) => (
                <Button
                  key={s.msShopId}
                  size="small"
                  type={shopId === s.msShopId ? 'primary' : 'default'}
                  onClick={() => {
                    const v = shopId === s.msShopId ? '' : s.msShopId;
                    setShopId(v);
                    load(1, { shopIds: v ? [v] : [] });
                  }}
                >
                  {s.ourShopName ? `${s.name}（${s.ourShopName}）` : s.name}
                </Button>
              ))}
            </Space>

            {/* 发货方式（平铺单选） */}
            <Space size={4} wrap>
              <Text type="secondary">发货方式：</Text>
              <Button size="small" type={!shipType ? 'primary' : 'default'} onClick={() => setShipType('')}>
                全部
              </Button>
              {SHIP_TYPES.map((s) => (
                <Button
                  key={s.key}
                  size="small"
                  type={shipType === s.key ? 'primary' : 'default'}
                  onClick={() => setShipType(shipType === s.key ? '' : s.key)}
                >
                  {s.label}
                </Button>
              ))}
            </Space>

            {/* 搜索条件（全部模糊匹配） */}
            <Space size={8} wrap>
              <Input.Search
                size="small"
                placeholder="订单编号（多个用逗号分隔）"
                allowClear
                style={{ width: 220 }}
                value={orderSns}
                onChange={(e) => setOrderSns(e.target.value)}
                onSearch={() => load(1)}
              />
              <Input.Search
                size="small"
                placeholder="产品ID（模糊匹配）"
                allowClear
                style={{ width: 180 }}
                value={platformItemId}
                onChange={(e) => setPlatformItemId(e.target.value)}
                onSearch={() => load(1)}
              />
              <Input.Search
                size="small"
                placeholder="SKU id"
                allowClear
                style={{ width: 180 }}
                value={platformSkuId}
                onChange={(e) => setPlatformSkuId(e.target.value)}
                onSearch={() => load(1)}
              />
              <RangePicker
                size="small"
                showTime={{ format: 'HH:mm:ss' }}
                format="YYYY-MM-DD HH:mm:ss"
                placeholder={['下单时间开始', '下单时间结束']}
                onChange={(_v, strs) => setRange(strs && strs[0] && strs[1] ? [strs[0], strs[1]] : null)}
              />
            </Space>

        {/* 动作栏（左侧操作，右侧排序/导出；antd Affix 滚过原位置后自动吸顶） */}
        <Affix
          offsetTop={HEADER_HEIGHT}
          onChange={setToolbarPinned}
          rootClassName="nomo-orders-toolbar-affix"
        >
          <Card
            size="small"
            style={toolbarPinned ? { boxShadow: '0 6px 16px rgba(31, 35, 48, 0.12)' } : undefined}
          >
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <Space size={8} wrap>
              {tab === 'waitProcess' ? (
                <>
                  <Button size="small" type="primary" disabled={!rows.length} onClick={confirmApplyAll}>
                    全部申请运单号
                  </Button>
                  <Button size="small" disabled={!selected.length} onClick={() => confirmMove(selected)}>
                    移入待打单
                  </Button>
                </>
              ) : null}
              {tab === 'waitShip' ? (
                <Button size="small" type="primary" disabled={!selected.length} onClick={() => confirmShip(selected)}>
                  发货
                </Button>
              ) : null}
              {tab === 'waitProcess' ? (
                <Button size="small" disabled={!selected.length} onClick={() => confirmApply(selected)}>
                  申请运单号
                </Button>
              ) : null}
              {tab === 'shipSuccess' || tab === 'submitPlatform' ? (
                <>
                  <Button
                    size="small"
                    icon={<CheckCircleOutlined />}
                    loading={forecasting}
                    onClick={() => confirmForecast('check')}
                  >
                    核对预报范围
                  </Button>
                  <Button
                    size="small"
                    type="primary"
                    loading={forecasting}
                    disabled={!selected.length}
                    onClick={() => confirmForecast('selected')}
                  >
                    发货预报
                  </Button>
                  <Button
                    size="small"
                    type="primary"
                    loading={forecasting}
                    disabled={!total}
                    onClick={() => confirmForecast('all')}
                  >
                    全部预报
                  </Button>
                </>
              ) : null}
              <Button size="small" disabled={!selected.length} onClick={() => showWaybill(selected)}>
                打印面单
              </Button>
              <Button size="small" type="primary" icon={<SearchOutlined />} loading={orderFetching} onClick={() => load(1, {}, { counts: true })}>
                搜索
              </Button>
              <Button size="small" onClick={resetAll}>
                重置
              </Button>
            </Space>
            <Space size={8} style={{ marginLeft: 'auto' }}>
              <Select
                size="small"
                value={sortType}
                style={{ width: 116 }}
                onChange={(v) => {
                  setSortType(v);
                  try {
                    localStorage.setItem(SORT_STORE, v);
                  } catch (e) {
                    /* ignore */
                  }
                  load(1, { sortType: v });
                }}
                options={[
                  { label: '下单时间 ↓', value: 'desc' },
                  { label: '下单时间 ↑', value: 'asc' },
                ]}
              />
              <Button size="small" icon={<DownloadOutlined />} onClick={doExport}>
                导出
              </Button>
            </Space>
          </div>
          </Card>
        </Affix>

        {error ? <Text type="danger">{error}</Text> : null}

        {/* 发货预报结果（按店铺分组展示大包单号，面单/交接单可反复查看与打印） */}
        {(tab === 'shipSuccess' || tab === 'submitPlatform') && forecast ? (
          <Card
            size="small"
            title="发货预报结果"
            extra={
              <Space size={8}>
                <Button size="small" icon={<ReloadOutlined />} loading={forecasting} onClick={refreshForecast}>
                  刷新大包
                </Button>
                <Button
                  size="small"
                  onClick={() => {
                    setForecast(null);
                    sessionStorage.removeItem(FORECAST_STORE);
                  }}
                >
                  收起
                </Button>
              </Space>
            }
          >
            <Space size={16} wrap style={{ marginBottom: 8 }}>
              <Text>
                预报包裹 <Text strong>{forecast.targetCount ?? 0}</Text> 个
              </Text>
              <Text>
                大包 <Text strong>{forecast.bigBagSns?.length ?? 0}</Text> 个
              </Text>
              <Text>
                店铺分组 <Text strong>{forecast.groups?.length ?? forecast.bigBagList?.length ?? 0}</Text> 个
              </Text>
              {forecast.uniqueTaskId ? <Text type="secondary">任务 {forecast.uniqueTaskId}</Text> : null}
            </Space>
            {forecast.resultList?.some((x) => x.errorMsg) ? (
              <div style={{ marginBottom: 8, color: '#cf1322' }}>
                {(forecast.resultList || [])
                  .filter((x) => x.errorMsg)
                  .map((x, i) => (
                    <div key={i}>
                      预报 {Number(x.index ?? i) + 1}：{x.errorMsg}
                    </div>
                  ))}
              </div>
            ) : null}
            {(forecast.groups || []).length ? (
              <Space direction="vertical" size="small" style={{ display: 'flex' }}>
                {forecast.groups!.map((g) => (
                  <div key={g.globalShopId} style={{ border: '1px solid #f0f0f0', borderRadius: 4, padding: 8 }}>
                    <Text strong>{g.shopName || g.globalShopId}</Text>
                    <Text type="secondary"> · {g.bigBags.length} 个大包</Text>
                    {g.bigBags.map((b) => (
                      <div
                        key={b.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                          padding: '6px 0',
                          borderTop: '1px dashed #f0f0f0',
                        }}
                      >
                        <Text copyable={{ text: b.sn, tooltips: ['复制大包单号', '已复制'] }}>{b.sn}</Text>
                        <Text type="secondary">ID: {b.firstMileBundleId || b.id}</Text>
                        <Text type="secondary">
                          {b.siteName || b.site} · {b.packageCount} 包裹
                        </Text>
                        <Tag
                          color={
                            b.appStatus === 'wait_out_storage' ? 'cyan' : b.appStatus === 'submit_fail' ? 'red' : 'default'
                          }
                        >
                          {b.appStatus === 'wait_out_storage'
                            ? '已提交'
                            : b.appStatus === 'submit_fail'
                              ? '提交失败'
                              : b.appStatus}
                        </Tag>
                        {b.gmtPrint ? <Text type="secondary">交接单打印 {b.gmtPrint}</Text> : null}
                        <Space size={4} style={{ marginLeft: 'auto' }}>
                          <Button size="small" onClick={() => printBigBagLabel(b)}>
                            打印交接单
                          </Button>
                          <Button size="small" onClick={() => showBigBagWaybills(b)}>
                            面单
                          </Button>
                        </Space>
                      </div>
                    ))}
                  </div>
                ))}
              </Space>
            ) : (
              <Text type="secondary">预报已提交，点「刷新大包」按大包单号回查面单与交接单。</Text>
            )}
          </Card>
        ) : null}

        {!orderLoaded ? (
          <LoadingSkeleton loading variant="table" rows={5} />
        ) : (
          <LoadingOverlay loading={orderFetching || actionCount > 0}>
            {rows.length === 0 ? (
              <EmptyBlock title="暂无订单" />
            ) : (
              <>
                {/* 列头（表头字号用组件库 Title level5；产品信息左侧全选 checkbox，部分选中为半选态） */}
                <Row gutter={12} align="middle">
                  <Col flex="0 0 60%">
                    <Space size={8}>
                      <Checkbox
                        checked={rows.length > 0 && selected.length === rows.length}
                        indeterminate={selected.length > 0 && selected.length < rows.length}
                        onChange={(e) => (e.target.checked ? selectAll() : setSelected([]))}
                      />
                      <Title level={5} style={{ marginBottom: 0 }}>
                        产品信息
                      </Title>
                    </Space>
                  </Col>
                  <Col flex="1 1 0" style={AREA_DIVIDER}>
                    <Title level={5} style={{ marginBottom: 0 }}>
                      订单金额
                    </Title>
                  </Col>
                  <Col flex="1 1 0" style={AREA_DIVIDER}>
                    <Title level={5} style={{ marginBottom: 0 }}>
                      收件人
                    </Title>
                  </Col>
                  <Col flex="1 1 0" style={AREA_DIVIDER}>
                    <Title level={5} style={{ marginBottom: 0 }}>
                      包裹号&amp;物流信息
                    </Title>
                  </Col>
                  <Col flex="1 1 0" style={AREA_DIVIDER}>
                    <Title level={5} style={{ marginBottom: 0 }}>
                      时间
                    </Title>
                  </Col>
                </Row>
                <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
                  {rows.map((r) => (
                    <OrderCard key={r.packageId} r={r} />
                  ))}
                </Space>
              </>
            )}
          </LoadingOverlay>
        )}
          </>
        )}

      </Space>

      {/* 安全区：避免最后一单被底栏遮挡（底栏 ~52px + 12px 间隙） */}
      <div style={{ height: 64 }} />

      {/* 底部固定栏（fixed 钉在屏幕底端；left = 内容区左缘，兼容侧边栏折叠） */}
      <div
        style={{
          position: 'fixed',
          bottom: 0,
          left: barLeft,
          right: 0,
          zIndex: 100,
          background: '#fff',
          borderTop: '1px solid #f0f0f0',
          padding: '8px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Button
          size="small"
          onClick={tab === FORECAST_TAB ? selectAllBigBags : selectAll}
          disabled={!(tab === FORECAST_TAB ? bigBagRows : rows).length}
        >
          全选
        </Button>
        <Button
          size="small"
          onClick={tab === FORECAST_TAB ? invertSelectBigBags : invertSelect}
          disabled={!(tab === FORECAST_TAB ? bigBagRows : rows).length}
        >
          反选
        </Button>
        <Text type="secondary">
          {`已选 ${tab === FORECAST_TAB ? bigBagSelected.length : selected.length}/${
            tab === FORECAST_TAB ? bigBagRows.length : rows.length
          } 条`}
        </Text>
        {tab !== FORECAST_TAB && selectedStatsSuffix ? (
          <Text style={{ color: '#7c3aed', fontWeight: 700 }}>{selectedStatsSuffix}</Text>
        ) : null}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Pagination
            size="small"
            current={tab === FORECAST_TAB ? bigBagPage : page}
            total={tab === FORECAST_TAB ? bigBagTotal : total}
            pageSize={tab === FORECAST_TAB ? bigBagPageSize : pageSize}
            showQuickJumper
            showSizeChanger={false}
            onChange={(p) => (tab === FORECAST_TAB ? loadBigBags(p) : load(p))}
          />
          <Select
            size="small"
            value={tab === FORECAST_TAB ? bigBagPageSize : pageSize}
            style={{ width: 104 }}
            onChange={(v) => {
              if (tab === FORECAST_TAB) {
                setBigBagPageSize(v);
                loadBigBags(1, { pageSize: v });
              } else {
                setPageSize(v);
                load(1, { pageSize: v });
              }
            }}
            options={PAGE_SIZES.map((n) => ({ label: `${n}条/页`, value: n }))}
          />
        </div>
      </div>

      {/* 返回顶部 / 去底部（渐显渐隐；bottom 72 = 底栏 52 + 16 间隙安全区，right 24 不贴边） */}
      <div
        style={{
          position: 'fixed',
          right: 24,
          bottom: 72,
          zIndex: 101,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <FloatButton
          icon={<VerticalAlignTopOutlined />}
          tooltip="返回顶部"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          style={{
            position: 'static',
            opacity: showTop ? 1 : 0,
            visibility: showTop ? 'visible' : 'hidden',
            transition: 'opacity .25s ease, visibility .25s ease',
          }}
        />
        <FloatButton
          icon={<VerticalAlignBottomOutlined />}
          tooltip="去底部"
          onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })}
          style={{
            position: 'static',
            opacity: showBottom ? 1 : 0,
            visibility: showBottom ? 'visible' : 'hidden',
            transition: 'opacity .25s ease, visibility .25s ease',
          }}
        />
      </div>

      </div>
      </PageContainer>
  );
}
