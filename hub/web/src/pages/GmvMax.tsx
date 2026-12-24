import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, DatePicker, Select, Space, Tag, Tooltip, Typography } from 'antd';
import { ExportOutlined } from '@ant-design/icons';
import { PageContainer, ProCard, ProTable } from '@ant-design/pro-components';
import dayjs, { Dayjs } from 'dayjs';
import { Link } from '@umijs/max';
import { useHub } from '@/context';
import { fetchGmvMaxDirect, sendCommand } from '@/services/api';
import { EmptyBlock, ShopAvatar } from '@/components/common';
import GmvChart, { GmvChartSeries } from '@/components/GmvChart';
import { GmvLegend, GmvMetricCards, money } from '@/components/GmvOverview';
import CampaignDrawer, { DrawerCampaign } from '@/components/CampaignDrawer';
import LoadingSkeleton, { LoadingOverlay } from '@/components/LoadingSkeleton';
import type { GmvCampaign } from '@/utils';
import {
  fmtNum,
  gmvRangePresets,
  GMV_METRICS,
  gmvStatusMeta,
  regionLabel,
  shopGmvMax,
  shopName,
  shopWallet,
  todayInBangkok,
  tzOffsetText,
} from '@/utils';
import type { Shop } from '@/types';

const { Text } = Typography;

type Range = { start: string; end: string };
type CampaignRow = GmvCampaign & { shopKey: string; shopLabel: string };

/** 商品状态：服务端返回什么就显示什么，只做已知值的翻译 */
function listStatus(s?: string) {
  const v = String(s || '').toLowerCase();
  if (v === 'available' || v === 'active') return { color: 'success', label: '可用' };
  if (!v) return { color: 'default', label: '—' };
  return { color: 'default', label: s };
}

function GmvShopDisplay({
  shop,
  fallback,
  size = 30,
}: {
  shop?: Shop;
  fallback?: string;
  size?: number;
}) {
  const name = shop ? shopName(shop) : fallback || '—';
  const region = shop ? regionLabel(shop.region) : '';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      <ShopAvatar shop={shop} size={size} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        {region ? (
          <Tag
            bordered={false}
            style={{
              margin: 0,
              padding: '0 6px',
              fontSize: 12,
              lineHeight: '20px',
              borderRadius: 4,
              background: '#f3edff',
              color: '#7c3aed',
              flex: 'none',
            }}
          >
            {region}
          </Tag>
        ) : null}
        <Text strong ellipsis={{ tooltip: name }} style={{ maxWidth: 120 }}>
          {name}
        </Text>
      </div>
    </div>
  );
}

function campaignStatusKey(status?: string) {
  const s = String(status || '').toLowerCase();
  if (s === 'delivery_ok') return 'active';
  if (s === 'disable') return 'paused';
  return '';
}

function productStatusKey(status?: string) {
  const s = String(status || '').toLowerCase();
  return s === 'available' || s === 'active' ? 'active' : 'paused';
}

function creativeStatusKey(item: any) {
  const s = String(item?.deliveryStatus || '');
  if (!s) return '';
  return ['16', '15', '14', '17', '18', '5'].includes(s) ? 'active' : 'paused';
}

export default function GmvMax() {
  const { scopedShops, selectedShopKey, refresh } = useHub();

  // 进入页面默认选今天（曼谷时区）
  const [picked, setPicked] = useState<[Dayjs, Dayjs] | null>(() => {
    const t = dayjs(todayInBangkok());
    return [t, t];
  });
  const [activeShop, setActiveShop] = useState('');
  const [checked, setChecked] = useState<string[]>([GMV_METRICS[0].key, GMV_METRICS[1].key]);
  const [subTab, setSubTab] = useState<'product' | 'live'>('product');
  const [listShop, setListShop] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused'>('active');
  const [level, setLevel] = useState<'campaign' | 'product' | 'creative'>('campaign');
  const [retry, setRetry] = useState(0);
  const [fetching, setFetching] = useState(false);
  const [noReceiver, setNoReceiver] = useState(false);
  const rangePresets = useMemo(() => gmvRangePresets(), []);

  /* ---------------- 数据 ---------------- */
  const rows = useMemo(
    () =>
      scopedShops.map((s: Shop) => ({
        shop: s,
        gmv: shopGmvMax(s),
        ts: Number(s.snapshots?.['gmvmax.snapshot']?.ts || 0),
      })),
    [scopedShops]
  );

  const displayRows = useMemo(
    () => (activeShop ? rows.filter((r) => r.shop.shop_key === activeShop) : rows),
    [rows, activeShop]
  );

  // 展示的时间范围：默认今天，用户改了日期才跟随用户选择
  const range: Range = useMemo(() => {
    if (picked) return { start: picked[0].format('YYYY-MM-DD'), end: picked[1].format('YYYY-MM-DD') };
    const today = todayInBangkok();
    return { start: today, end: today };
  }, [picked]);

  // 需要补数据的店铺：从没拉过；或用户选了新日期范围
  const pendingKeys = useMemo(
    () =>
      scopedShops
        .filter((s: Shop) => {
          const g = shopGmvMax(s);
          if (!g || !g.range?.start) return true;
          if (picked) return g.range.start !== range.start || g.range.end !== range.end;
          return false;
        })
        .map((s: Shop) => s.shop_key),
    [scopedShops, picked, range.start, range.end]
  );

  const readyRows = useMemo(
    () =>
      displayRows.filter(
        (r) =>
          r.gmv &&
          r.gmv.overview &&
          r.gmv.range &&
          r.gmv.range.start === range.start &&
          r.gmv.range.end === range.end
      ),
    [displayRows, range.start, range.end]
  );

  /* ---------------- 进页面 / 换区间时主动拉一次（不做定时轮询） ---------------- */
  const allKeys = scopedShops.map((s: Shop) => s.shop_key);
  // /api/shops 按接入顺序（first_seen）稳定排序；签名仍用排序后的店铺集合，
  // 不依赖返回顺序，避免顺序变化引发重新下发一轮 gmvmax-fetch（死循环）
  const sendSig = `${range.start}|${range.end}|${[...allKeys].sort().join(',')}|${retry}`;
  const sendRef = useRef('');
  const pollRef = useRef<number | null>(null);
  const stopRef = useRef<number | null>(null);
  useEffect(() => {
    if (!allKeys.length) {
      setFetching(false);
      return;
    }
    if (sendRef.current === sendSig) return;
    sendRef.current = sendSig;

    let alive = true;
    setFetching(true);
    setNoReceiver(false);

    // 没有 Cookie 凭证时退回插件指令通道（旧路径需要等插件拉指令）
    const startFallback = (keys: string[]) => {
      if (!alive || !keys.length) return;
      sendCommand({ shopKeys: keys, type: 'gmvmax-fetch', payload: { start: range.start, end: range.end } })
        .then((res) => {
          if (alive && (!res.created || !res.created.length)) {
            setFetching(false);
            setNoReceiver(true);
          }
        })
        .catch(() => {
          if (alive) setFetching(false);
        });
      pollRef.current = window.setInterval(() => {
        if (alive) refresh();
      }, 3000);
      stopRef.current = window.setTimeout(() => {
        if (alive) {
          setFetching(false);
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
        }
      }, 90000);
    };

    (async () => {
      const failed: string[] = [];
      // 各店并行直连中台接口，不再经过「中台指令 -> 插件 -> 平台 -> 上报快照」链路
      await Promise.all(
        allKeys.map(async (shopKey) => {
          try {
            await fetchGmvMaxDirect({ shopKey, start: range.start, end: range.end });
          } catch (e) {
            failed.push(shopKey);
          }
        })
      );
      if (!alive) return;
      if (failed.length) {
        startFallback(failed);
        return;
      }
      await refresh().catch(() => {});
      if (alive) setFetching(false);
    })();

    return () => {
      alive = false;
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      if (stopRef.current) {
        window.clearTimeout(stopRef.current);
        stopRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendSig]);

  // 各店都拿到这个区间的数据就收工，不再轮询
  useEffect(() => {
    if (!pendingKeys.length) {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
        setFetching(false);
      }
      if (stopRef.current) {
        window.clearTimeout(stopRef.current);
        stopRef.current = null;
      }
    }
  }, [pendingKeys.length]);

  useEffect(() => {
    if (activeShop && !scopedShops.some((s: Shop) => s.shop_key === activeShop)) setActiveShop('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedShops]);

  useEffect(() => {
    if (listShop && !scopedShops.some((s: Shop) => s.shop_key === listShop)) setListShop('');
  }, [scopedShops, listShop]);

  /* ---------------- 聚合 ---------------- */
  const agg = useMemo(() => {
    const stats: Record<string, number> = {};
    const prev: Record<string, number> = {};
    const seriesMap: Record<string, Record<string, number>> = {};
    const cats: string[] = [];
    const seen = new Set<string>();
    const campaigns: CampaignRow[] = [];

    // 汇总基数：ROI / 平均下单成本是比值，多店时必须用总额重算，不能直接相加
    const base = { cost: 0, orders: 0, revenue: 0, pCost: 0, pOrders: 0, pRevenue: 0 };
    const pick = (v: any) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };

    for (const r of readyRows) {
      const o = r.gmv!.overview!;
      const s = o.statistics || {};
      const cm = (o.compare && o.compare.metric) || {};

      if (readyRows.length === 1) {
        for (const m of GMV_METRICS) {
          stats[m.key] = pick(s[m.key]);
          prev[m.key] = pick(cm[m.key]);
        }
      } else {
        base.cost += pick(s.cost);
        base.orders += pick(s.onsite_roi2_shopping_sku);
        base.revenue += pick(s.onsite_roi2_shopping_value);
        base.pCost += pick(cm.cost);
        base.pOrders += pick(cm.onsite_roi2_shopping_sku);
        base.pRevenue += pick(cm.onsite_roi2_shopping_value);
      }

      const ch = o.chart || { categories: [], series: [] };
      (ch.categories || []).forEach((c) => {
        if (!seen.has(c)) {
          seen.add(c);
          cats.push(c);
        }
      });
      (ch.series || []).forEach((srs) => {
        const mm = seriesMap[srs.name] || (seriesMap[srs.name] = {});
        (ch.categories || []).forEach((c, i) => {
          mm[c] = (mm[c] || 0) + (Number(srs.data[i]) || 0);
        });
      });

      const list = r.gmv!.campaigns?.[subTab]?.items || [];
      list.forEach((c) => campaigns.push({ ...c, shopKey: r.shop.shop_key, shopLabel: shopName(r.shop) }));
    }

    if (readyRows.length > 1) {
      const build = (cost: number, orders: number, revenue: number) => ({
        cost,
        onsite_roi2_shopping_sku: orders,
        onsite_roi2_shopping_value: revenue,
        cost_per_onsite_roi2_shopping_sku: orders > 0 ? cost / orders : 0,
        onsite_roi2_shopping: cost > 0 ? revenue / cost : 0,
      });
      Object.assign(stats, build(base.cost, base.orders, base.revenue));
      Object.assign(prev, build(base.pCost, base.pOrders, base.pRevenue));
    }

    const rates: Record<string, number | null> = {};
    if (readyRows.length === 1) {
      const rm = (readyRows[0].gmv!.overview!.compare && readyRows[0].gmv!.overview!.compare.rate) || {};
      for (const m of GMV_METRICS) {
        const v = Number(rm[m.key]);
        rates[m.key] = Number.isFinite(v) ? v : null;
      }
    } else {
      for (const m of GMV_METRICS) {
        const now = stats[m.key] || 0;
        const before = prev[m.key] || 0;
        rates[m.key] = before > 0 ? ((now - before) / before) * 100 : null;
      }
    }

    return { stats, rates, cats, seriesMap, campaigns };
  }, [readyRows, subTab]);

  const chartSeries: GmvChartSeries[] = useMemo(
    () =>
      GMV_METRICS.filter((m) => checked.includes(m.key)).map((m) => ({
        key: m.key,
        label: m.label,
        color: m.color,
        axis: m.axis,
        digits: m.digits,
        unit: m.unit,
        data: agg.cats.map((c) => agg.seriesMap[m.key]?.[c] ?? 0),
      })),
    [checked, agg]
  );

  const visibleCampaigns = useMemo(() => {
    return agg.campaigns
      .filter((c) => !listShop || c.shopKey === listShop)
      .filter((c) => statusFilter === 'all' || campaignStatusKey(c.status) === statusFilter)
      .sort((a, b) => (b.cost || 0) - (a.cost || 0));
  }, [agg.campaigns, listShop, statusFilter]);

  /* ---------------- 广告计划 / 商品 / 创意素材 三个维度 ---------------- */
  const levelRows = useMemo(() => {
    const out: any[] = [];
    for (const r of readyRows) {
      if (listShop && r.shop.shop_key !== listShop) continue;
      const src = level === 'product' ? r.gmv!.productList : level === 'creative' ? r.gmv!.creativeList : null;
      if (!src) continue;
      (src.items || []).forEach((it: any) => {
        if (statusFilter !== 'all') {
          const bucket = level === 'product' ? productStatusKey(it.status) : creativeStatusKey(it);
          if (bucket !== statusFilter) return;
        }
        out.push({ ...it, shopKey: r.shop.shop_key, shopLabel: shopName(r.shop) });
      });
    }
    return out.sort((a, b) => (b.cost || 0) - (a.cost || 0));
  }, [readyRows, level, listShop, statusFilter]);

  const visibleRows: any[] = level === 'campaign' ? visibleCampaigns : levelRows;

  const allShops = activeShop === '';
  const errorRows = displayRows.filter((r) => r.gmv && r.gmv.error && !r.gmv.overview);
  const singleRow = displayRows.length === 1 ? displayRows[0] : null;
  const activeShopObj = activeShop ? scopedShops.find((s: Shop) => s.shop_key === activeShop) : null;
  const tzSource = singleRow?.gmv || readyRows[0]?.gmv || null;
  const tz = tzOffsetText(tzSource?.timeZone);

  /* ---------------- 数据分析抽屉 ---------------- */
  const [detail, setDetail] = useState<{
    open: boolean;
    campaign: DrawerCampaign | null;
    shopKey: string;
  }>({ open: false, campaign: null, shopKey: '' });
  const openDetail = (r: CampaignRow) =>
    setDetail({
      open: true,
      campaign: { id: r.id, name: r.name, budget: r.budget, roiTarget: r.roiTarget || 0, status: r.status },
      shopKey: r.shopKey,
    });

  /* ---------------- 操作 ---------------- */
  // 只在起止日期都选完时才切换范围，避免选择过程中把范围重置回默认值
  const onRangeChange = (v: [Dayjs | null, Dayjs | null] | null) => {
    if (v && v[0] && v[1]) setPicked([v[0], v[1]]);
  };

  const exportCsv = () => {
    const rows: any[] = visibleRows;
    const cols: Array<[string, string | ((r: any) => any)]> =
      level === 'campaign'
        ? [
            ['店铺', 'shopLabel'],
            ['广告计划名称', 'name'],
            ['SKU 订单数', 'orders'],
            ['ROI', 'roi'],
            ['平均下单成本', 'cpo'],
            ['总收入', 'revenue'],
            ['广告计划预算', 'budget'],
            ['状态', (r: any) => gmvStatusMeta(r.status).label],
          ]
        : level === 'product'
          ? [
              ['店铺', 'shopLabel'],
              ['商品', 'name'],
              ['商品 ID', 'id'],
              ['SKU 订单数', 'orders'],
              ['ROI', 'roi'],
              ['平均下单成本', 'cpo'],
              ['总收入', 'revenue'],
              ['创意作品就绪度', 'readiness'],
              ['状态', (r: any) => listStatus(r.status).label],
            ]
          : [
              ['店铺', 'shopLabel'],
              ['创意素材', 'name'],
              ['达人账号', 'account'],
              ['SKU 订单数', 'orders'],
              ['ROI', 'roi'],
              ['平均下单成本', 'cpo'],
              ['总收入', 'revenue'],
              ['创建时间', 'createTime'],
              ['投放状态', 'deliveryStatus'],
              ['曝光', 'showCnt'],
              ['点击', 'clickCnt'],
            ];
    const head = cols.map((c) => c[0]);
    const body = rows.map((r) => cols.map((c) => (typeof c[1] === 'function' ? String(c[1](r) ?? '') : String(r[c[1]] ?? ''))));
    const csv = [head, ...body]
      .map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gmvmax_${range.start}_${range.end}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  };

  const toggleMetric = (key: string, on: boolean) =>
    setChecked((cur) => (on ? (cur.includes(key) ? cur : [...cur, key]) : cur.filter((k) => k !== key)));

  /* ---------------- 表格 ---------------- */
  const columns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 230,
      render: (_: any, r: CampaignRow) => {
        const shop = scopedShops.find((s: Shop) => s.shop_key === r.shopKey);
        return <GmvShopDisplay shop={shop} fallback={r.shopLabel} />;
      },
    },
    {
      title: '广告计划名称',
      key: 'name',
      width: 240,
      render: (_: any, r: CampaignRow) => (
        <Text strong ellipsis={{ tooltip: r.name }} style={{ maxWidth: 210 }}>
          {r.name || r.id}
        </Text>
      ),
    },
    {
      title: 'SKU 订单数',
      key: 'orders',
      width: 110,
      align: 'right',
      render: (_: any, r: CampaignRow) => fmtNum(r.orders, 0),
    },
    {
      title: 'ROI',
      key: 'roi',
      width: 90,
      align: 'right',
      render: (_: any, r: CampaignRow) => <Text strong>{fmtNum(r.roi)}</Text>,
    },
    {
      title: '平均下单成本',
      key: 'cpo',
      width: 130,
      align: 'right',
      render: (_: any, r: CampaignRow) => money(r.cpo),
    },
    {
      title: '总收入',
      key: 'revenue',
      width: 120,
      align: 'right',
      render: (_: any, r: CampaignRow) => money(r.revenue),
    },
    {
      title: '广告计划预算',
      key: 'budget',
      width: 150,
      align: 'right',
      render: (_: any, r: CampaignRow) =>
        r.budget ? (
          <Space direction="vertical" size={0} align="end">
            <Text strong>{money(r.budget)} USD</Text>
            <Text type="secondary" style={{ fontSize: 13 }}>
              日预算：{money(r.budget)} USD
            </Text>
          </Space>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: '状态',
      key: 'status',
      width: 100,
      render: (_: any, r: CampaignRow) => {
        const meta = gmvStatusMeta(r.status);
        return (
          <Tooltip title={`campaign_status: ${r.statusRaw || '—'}`}>
            <Tag color={meta.color}>{meta.label}</Tag>
          </Tooltip>
        );
      },
    },
    {
      title: '操作',
      key: 'action',
      width: 90,
      fixed: 'right' as const,
      render: (_: any, r: CampaignRow) => (
        <Button type="link" size="small" style={{ padding: 0, height: 'auto' }} onClick={() => openDetail(r)}>
          详情
        </Button>
      ),
    },
  ];

  // 商品 / 创意素材维度：列顺序与广告计划一致（店铺 → 名称 → SKU 订单数 → ROI → 平均下单成本 → 总收入）
  const shopCol = {
    title: '店铺',
    key: 'shop',
    width: 230,
    render: (_: any, r: any) => {
      const shop = scopedShops.find((s: Shop) => s.shop_key === r.shopKey);
      return <GmvShopDisplay shop={shop} fallback={r.shopLabel} />;
    },
  };
  const ordersCol = {
    title: 'SKU 订单数',
    key: 'orders',
    width: 110,
    align: 'right',
    render: (_: any, r: any) => fmtNum(r.orders, 0),
  };
  const roiCol = {
    title: 'ROI',
    key: 'roi',
    width: 90,
    align: 'right',
    render: (_: any, r: any) => <Text strong>{fmtNum(r.roi)}</Text>,
  };
  const cpoCol = {
    title: '平均下单成本',
    key: 'cpo',
    width: 130,
    align: 'right',
    render: (_: any, r: any) => money(r.cpo),
  };
  const revenueCol = {
    title: '总收入',
    key: 'revenue',
    width: 120,
    align: 'right',
    render: (_: any, r: any) => money(r.revenue),
  };

  const productColumns: any[] = [
    shopCol,
    {
      title: '商品',
      key: 'name',
      width: 240,
      render: (_: any, r: any) => (
        <Space size={8} align="start">
          {r.picture ? (
            <img
              src={r.picture}
              alt=""
              style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4, border: '1px solid #f0edf8' }}
            />
          ) : null}
          <Text strong ellipsis={{ tooltip: r.name }} style={{ maxWidth: 176 }}>
            {r.name || r.id}
          </Text>
        </Space>
      ),
    },
    {
      title: '商品 ID',
      key: 'id',
      width: 170,
      render: (_: any, r: any) => (
        <Text type="secondary" style={{ fontSize: 13 }} copyable={{ text: r.id }}>
          {r.id}
        </Text>
      ),
    },
    ordersCol,
    roiCol,
    cpoCol,
    revenueCol,
    {
      title: '创意作品就绪度',
      key: 'readiness',
      width: 170,
      render: (_: any, r: any) =>
        r.readiness ? (
          <Tooltip title={r.readinessAdvice ? `有 ${r.readinessAdvice} 条优化建议` : ''}>
            <Tag>{r.readiness}</Tag>
          </Tooltip>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: '状态',
      key: 'status',
      width: 100,
      render: (_: any, r: any) => <Tag color={listStatus(r.status).color}>{listStatus(r.status).label}</Tag>,
    },
  ];

  const creativeColumns: any[] = [
    shopCol,
    {
      title: '创意素材',
      key: 'name',
      width: 240,
      render: (_: any, r: any) => (
        <Space size={8} align="start">
          {r.poster ? (
            <img
              src={r.poster}
              alt=""
              style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4, border: '1px solid #f0edf8' }}
            />
          ) : null}
          <Text strong ellipsis={{ tooltip: r.name }} style={{ maxWidth: 176 }}>
            {r.name || r.id}
          </Text>
        </Space>
      ),
    },
    {
      title: '达人账号',
      key: 'account',
      width: 170,
      render: (_: any, r: any) =>
        r.account ? (
          <Space size={6}>
            {r.avatar ? <img src={r.avatar} alt="" style={{ width: 22, height: 22, borderRadius: 11 }} /> : null}
            <Text ellipsis={{ tooltip: r.account }} style={{ maxWidth: 120 }}>
              {r.account}
            </Text>
          </Space>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    ordersCol,
    roiCol,
    cpoCol,
    revenueCol,
    {
      title: '创建时间',
      key: 'createTime',
      width: 150,
      render: (_: any, r: any) =>
        r.createTime ? <Text type="secondary">{r.createTime}</Text> : <Text type="secondary">—</Text>,
    },
    {
      title: '投放状态',
      key: 'deliveryStatus',
      width: 110,
      render: (_: any, r: any) => (r.deliveryStatus ? <Tag>{r.deliveryStatus}</Tag> : <Text type="secondary">—</Text>),
    },
    {
      title: '曝光',
      key: 'showCnt',
      width: 100,
      align: 'right',
      render: (_: any, r: any) => fmtNum(r.showCnt, 0),
    },
    {
      title: '点击',
      key: 'clickCnt',
      width: 100,
      align: 'right',
      render: (_: any, r: any) => fmtNum(r.clickCnt, 0),
    },
  ];

  const levelColumns = level === 'campaign' ? columns : level === 'product' ? productColumns : creativeColumns;
  const levelScrollX = level === 'campaign' ? 1140 : 1420;
  const levelEmptyTitle =
    level === 'product'
      ? '暂无商品数据'
      : level === 'creative'
        ? '暂无创意素材数据'
        : subTab === 'live'
          ? '暂无直播 GMV Max 广告计划'
          : '暂无商品 GMV Max 广告计划';

  const tabs = [
    { key: '', label: '全部店铺' },
    ...scopedShops.map((s: Shop) => ({ key: s.shop_key, label: shopName(s) })),
  ];

  const shopFilterOptions = [
    { value: '', label: <Text type="secondary">全部店铺</Text> },
    ...scopedShops.map((s: Shop) => ({
      value: s.shop_key,
      label: <GmvShopDisplay shop={s} size={22} />,
    })),
  ];
  const statusFilterOptions = [
    { value: 'all', label: '全部状态' },
    { value: 'active', label: '已生效' },
    { value: 'paused', label: '已暂停' },
  ];

  const pendingAlert = pendingKeys.length ? (
    <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
      <LoadingSkeleton loading={fetching} variant="inline" />
      {!fetching ? (
        <Alert
          type="warning"
          showIcon
          style={{ flex: 1 }}
          message={`${pendingKeys.length} 家店铺还没有这段时间的 GMV Max 数据`}
          description={
            noReceiver ? '没有可接收指令的店铺，请确认店铺浏览器里的插件已开启并连接到本机中台。' : ''
          }
          action={
            <Button size="small" onClick={() => setRetry((n) => n + 1)}>
              重试
            </Button>
          }
        />
      ) : null}
    </div>
  ) : null;

  const showRefreshOverlay = fetching && readyRows.length > 0;

  return (
    <PageContainer title={false}>
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        {/* 页头：对应 TikTok「广告数据面板」标题区 */}
        <ProCard bordered bodyStyle={{ padding: '14px 16px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
            <div>
              <Text strong style={{ fontSize: 18 }}>
                广告数据面板
              </Text>
              <div>
                <Text type="secondary" style={{ fontSize: 14 }}>
                  GMV Max 广告组数据由店铺浏览器插件实时同步，仅存储在本机
                </Text>
              </div>
            </div>
          </div>

          {/* 店铺 Tab（对应 TikTok 的账号切换） + 日期范围 */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 16,
              marginTop: 10,
              borderBottom: '1px solid #ece9f6',
              flexWrap: 'wrap',
            }}
          >
            <div className="gmv-tabstrip" style={{ display: 'flex', overflowX: 'auto', maxWidth: '100%' }}>
              {tabs.map((t) => {
                const on = activeShop === t.key;
                return (
                  <button
                    key={t.key || '__all__'}
                    type="button"
                    onClick={() => setActiveShop(t.key)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      padding: '8px 16px',
                      fontSize: 15,
                      whiteSpace: 'nowrap',
                      color: on ? '#7c3aed' : '#6b7280',
                      fontWeight: on ? 600 : 400,
                      borderBottom: `2px solid ${on ? '#7c3aed' : 'transparent'}`,
                      marginBottom: -1,
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 6 }}>
              {tz ? (
                <Text type="secondary" style={{ fontSize: 13 }}>
                  {tz}
                </Text>
              ) : null}
              <DatePicker.RangePicker
                value={picked}
                presets={rangePresets}
                allowClear={false}
                format="YYYY-MM-DD"
                allowEmpty={[false, false]}
                onChange={onRangeChange}
                style={{ width: 260 }}
              />
            </div>
          </div>

          {/* 选中店铺的信息条（对应 TikTok 的账号名 + 主要账号 + 余额） */}
          {activeShopObj ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0 4px' }}>
              <GmvShopDisplay shop={activeShopObj} size={28} />
              <Link to={`/shops/${encodeURIComponent(activeShopObj.shop_key)}`}>店铺详情</Link>
              <Tooltip title="广告账户现金余额，由店铺浏览器插件随上报同步">
                <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6 }}>
                  <Text type="secondary" style={{ fontSize: 13 }}>广告余额</Text>
                  {shopWallet(activeShopObj) ? (
                    <Text strong style={{ fontSize: 14 }}>{shopWallet(activeShopObj)}</Text>
                  ) : (
                    <Text type="secondary" style={{ fontSize: 13 }}>未上报</Text>
                  )}
                </span>
              </Tooltip>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0 4px', flexWrap: 'wrap' }}>
              <Text type="secondary" style={{ fontSize: 14 }}>
                共 {scopedShops.length} 家店铺 · 当前汇总 {readyRows.length} 家
              </Text>
              {scopedShops.map((s: Shop) => (
                <span key={s.shop_key} style={{ display: 'inline-flex', alignItems: 'baseline', gap: 4 }}>
                  <Text type="secondary" style={{ fontSize: 13 }}>{shopName(s)}</Text>
                  {shopWallet(s) ? (
                    <Text strong style={{ fontSize: 13 }}>{shopWallet(s)}</Text>
                  ) : (
                    <Text type="secondary" style={{ fontSize: 13 }}>未上报</Text>
                  )}
                </span>
              ))}
            </div>
          )}
        </ProCard>

        {pendingAlert}

        {errorRows.length && !readyRows.length ? (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 0 }}
            message="GMV Max 数据读取失败"
            description={errorRows.map((r) => `${shopName(r.shop)}：${r.gmv!.error}`).join('；')}
          />
        ) : null}

        {/* 概览：5 个指标卡 + 折线图 */}
        <ProCard
          bordered
          title="概览"
          bodyStyle={{ padding: '14px 16px 16px' }}
          extra={
            <Text type="secondary" style={{ fontSize: 14 }}>
              {range.start} ~ {range.end}
              {readyRows.length > 1 ? ` · 已汇总 ${readyRows.length} 家店铺` : ''}
            </Text>
          }
        >
          <LoadingOverlay loading={showRefreshOverlay}>
            {!readyRows.length ? (
              fetching ? (
                <LoadingSkeleton loading variants={['cards', 'chart']} height={280} />
              ) : (
                <EmptyBlock title="暂无概览数据" />
              )
            ) : (
              <>
                <GmvMetricCards
                  statistics={agg.stats}
                  rates={agg.rates}
                  checked={checked}
                  onToggle={toggleMetric}
                />
                <GmvLegend items={chartSeries.map((s) => ({ key: s.key, label: s.label, color: s.color }))} />
                <GmvChart categories={agg.cats} series={chartSeries} height={300} emptyText="勾选指标后展示趋势" />
              </>
            )}
          </LoadingOverlay>
        </ProCard>

        {/* 广告计划列表 */}
        <ProCard bordered bodyStyle={{ padding: 0 }}>
          <div style={{ padding: '14px 16px 0' }}>
            <Text strong style={{ fontSize: 16 }}>
              广告计划列表
            </Text>

            {/* 商品 / 直播 GMV Max（只在广告计划维度） */}
            {level === 'campaign' ? (
              <div style={{ display: 'flex', gap: 4, marginTop: 12, borderBottom: '1px solid #ece9f6' }}>
                {([
                  { key: 'product', label: '商品 GMV Max' },
                  { key: 'live', label: '直播 GMV Max' },
                ] as const).map((t) => {
                  const on = subTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setSubTab(t.key)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        padding: '8px 16px',
                        fontSize: 15,
                        color: on ? '#7c3aed' : '#6b7280',
                        fontWeight: on ? 600 : 400,
                        borderBottom: `2px solid ${on ? '#7c3aed' : 'transparent'}`,
                        marginBottom: -1,
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {/* 列表筛选：只筛选下方列表数据，不切换全局店铺或本页店铺范围 */}
            <div style={{ display: 'flex', gap: 12, padding: '12px 0', flexWrap: 'wrap', alignItems: 'center' }}>
              <Space size={8}>
                <Text type="secondary" style={{ fontSize: 14 }}>
                  店铺
                </Text>
                <Select
                  value={listShop}
                  options={shopFilterOptions}
                  onChange={(v) => setListShop(String(v || ''))}
                  style={{ width: 220 }}
                  popupMatchSelectWidth={260}
                />
              </Space>
              <Space size={8}>
                <Text type="secondary" style={{ fontSize: 14 }}>
                  状态
                </Text>
                <Select
                  value={statusFilter}
                  options={statusFilterOptions}
                  onChange={(v) => setStatusFilter(v as 'all' | 'active' | 'paused')}
                  style={{ width: 130 }}
                />
              </Space>
            </div>

            {/* 层级 Tab + 导出 */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                borderTop: '1px solid #f0edf8',
                paddingTop: 10,
                flexWrap: 'wrap',
              }}
            >
              <Space size={4}>
                {([
                  { key: 'campaign', label: '广告计划' },
                  { key: 'product', label: '商品' },
                  { key: 'creative', label: '创意素材' },
                ] as const).map((t) => {
                  const on = level === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setLevel(t.key)}
                      style={{
                        border: 'none',
                        background: on ? '#f3edff' : 'transparent',
                        cursor: 'pointer',
                        padding: '5px 14px',
                        borderRadius: 6,
                        fontSize: 14,
                        color: on ? '#7c3aed' : '#6b7280',
                        fontWeight: on ? 600 : 400,
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </Space>
              <Space size={12}>
                <Text type="secondary" style={{ fontSize: 14 }}>
                  总计：{visibleRows.length} 条记录
                  {level === 'campaign' && (agg.campaigns.length || 0) !== visibleRows.length
                    ? `（共 ${agg.campaigns.length} 条）`
                    : ''}
                </Text>
                <Button size="small" icon={<ExportOutlined />} onClick={exportCsv} disabled={!visibleRows.length}>
                  导出
                </Button>
              </Space>
            </div>
          </div>

          <LoadingOverlay loading={showRefreshOverlay} style={{ padding: '0 16px 16px' }}>
            <ProTable
              rowKey={(r: any) => `${r.shopKey}:${r.id}`}
              columns={levelColumns}
              dataSource={visibleRows}
              search={false}
              options={false}
              toolBarRender={false}
              loading={false}
              pagination={{
                pageSize: 20,
                showSizeChanger: false,
                showTotal: (t) => `共 ${t} 条`,
                style: { marginTop: 12 },
              }}
              scroll={{ x: levelScrollX, y: 1000 }}
              locale={{
                emptyText: fetching ? (
                  <LoadingSkeleton loading variant="table" rows={5} />
                ) : (
                  <EmptyBlock title={levelEmptyTitle} />
                ),
              }}
            />
          </LoadingOverlay>
        </ProCard>
      </Space>

      <CampaignDrawer
        open={detail.open}
        shopKey={detail.shopKey}
        campaign={detail.campaign}
        onClose={() => setDetail((d) => ({ ...d, open: false }))}
      />
    </PageContainer>
  );
}
