import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, DatePicker, Modal, Space, Tag, Tooltip, Typography } from 'antd';
import { InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { ProTable } from '@ant-design/pro-components';
import dayjs, { Dayjs } from 'dayjs';
import { useHub } from '@/context';
import { fetchGmvCampaignDirect, sendCommand } from '@/services/api';
import GmvChart, { GmvChartSeries } from '@/components/GmvChart';
import { GmvLegend, GmvMetricCards, money } from '@/components/GmvOverview';
import LoadingSkeleton, { LoadingOverlay } from '@/components/LoadingSkeleton';
import ProductDetailModal from '@/components/ProductDetailModal';
import type { GmvCampaignDetail, GmvProduct } from '@/utils';
import { fmtNum, gmvRangePresets, GMV_METRICS, shopGmvCampaign, timeAgo, todayInBangkok, tzOffsetText } from '@/utils';

const { Text, Paragraph } = Typography;

export interface DrawerCampaign {
  id: string;
  name: string;
  budget: number;
  /** 目标 ROI（campaign_target_roi_budget） */
  roiTarget: number;
  status?: string;
}

/** 抽屉图表走 eomm 口径（「当前店铺」），缺的指标回落到概览接口的图 */
const ECOMM_KEY: Record<string, string> = {
  cost: 'cost',
  onsite_roi2_shopping_sku: 'overall_onsite_shopping_sku',
  onsite_roi2_shopping_value: 'overall_onsite_shopping_value',
  onsite_roi2_shopping: 'overall_onsite_shopping_roas_usd',
};

const BID_TYPE_LABEL: Record<string, string> = {
  '1': '目标投资回报率 (ROI)',
  '2': '无目标（自动出价）',
  '3': '创意作品加热',
  '-1': '促销日投放',
};

function statusMeta(s: string) {
  const v = String(s || '').toLowerCase();
  if (v === 'available' || v === 'active') return { color: 'success', label: '可用' };
  if (!v) return { color: 'default', label: '—' };
  if (v.includes('unavailable') || v.includes('remove') || v.includes('delete')) return { color: 'default', label: '已下架' };
  return { color: 'warning', label: s };
}

function readinessMeta(s: string) {
  const v = String(s || '');
  if (!v) return { color: 'default', label: '—' };
  if (/good|良好/i.test(v)) return { color: 'success', label: v };
  if (/none|暂无|无创意/i.test(v)) return { color: 'error', label: v };
  if (/insufficient|不足/i.test(v)) return { color: 'warning', label: v };
  return { color: 'default', label: v };
}

function scheduleText(createTime?: number) {
  if (!createTime) return '—';
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .format(new Date(createTime * 1000))
      .replace(/\//g, '-');
  } catch {
    return '—';
  }
}

/**
 * 广告计划「数据分析」抽屉：对齐 TikTok GMV Max 页面的同名抽屉
 * 概览（5 指标 + 图表）+ 商品明细；数据由插件按需拉取后上报
 */
export default function CampaignDrawer({
  open,
  onClose,
  shopKey,
  campaign,
}: {
  open: boolean;
  onClose: () => void;
  shopKey: string;
  campaign: DrawerCampaign | null;
}) {
  const { shops, refresh } = useHub();
  const todayRange = (): [Dayjs, Dayjs] => {
    const t = dayjs(todayInBangkok());
    return [t, t];
  };
  const [picked, setPicked] = useState<[Dayjs, Dayjs] | null>(() => todayRange());
  const [checked, setChecked] = useState<string[]>([
    'onsite_roi2_shopping_sku',
    'onsite_roi2_shopping_value',
  ]);
  const [cache, setCache] = useState<Record<string, GmvCampaignDetail>>({});
  const [productDetail, setProductDetail] = useState<GmvProduct | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState('');
  const [tick, setTick] = useState(0);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window === 'undefined' ? 1920 : window.innerWidth
  );
  const sentRef = useRef<Record<string, boolean>>({});
  const forceRef = useRef(false);
  const pollRef = useRef<number | null>(null);
  const stopRef = useRef<number | null>(null);
  const waitingRef = useRef<{ key: string; at: number } | null>(null);
  const rangePresets = React.useMemo(() => gmvRangePresets(), []);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const fullWidth = viewportWidth < 1920;

  const shop = shops.find((s) => s.shop_key === shopKey) || null;
  const range = useMemo(() => {
    if (picked) return { start: picked[0].format('YYYY-MM-DD'), end: picked[1].format('YYYY-MM-DD') };
    const today = todayInBangkok();
    return { start: today, end: today };
  }, [picked]);

  const cid = campaign ? campaign.id : '';
  const key = cid ? `${cid}|${range.start}|${range.end}` : '';

  // 插件上报的最新一条按 key 进缓存，同一广告计划第二次打开秒开
  const snap = open ? shopGmvCampaign(shop) : null;
  const snapKey = snap ? snap.key || `${snap.campaignId}|${snap.range?.start}|${snap.range?.end}` : '';
  // 已上报的这条正好就是要看的 → 直接用，避免每次打开都白下发一次指令
  const data: GmvCampaignDetail | null = (key && cache[key]) || (key && snapKey === key ? snap : null);

  useEffect(() => {
    if (!snap || !snapKey) return;
    setCache((c) => {
      const prev = c[snapKey];
      // 只接受更新的快照，避免刷新期间被上下文里旧快照覆盖
      if (prev && Number(prev.at || 0) >= Number(snap.at || 0)) return c;
      return { ...c, [snapKey]: snap };
    });
  }, [snap, snapKey]);

  // 切换计划或重新打开抽屉时，日期默认回到今天
  useEffect(() => {
    if (open) setPicked(todayRange());
  }, [cid, open]);

  // 没有数据就向中台要（中台直连平台）；点「刷新」时即使已有数据也强制重新请求
  useEffect(() => {
    if (!open || !key) return;
    const force = forceRef.current;
    if (sentRef.current[key + tick]) return;
    if (data && !force) return;
    forceRef.current = false;
    sentRef.current[key + tick] = true;
    let alive = true;
    const requestedAt = Date.now();
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (stopRef.current) {
      window.clearTimeout(stopRef.current);
      stopRef.current = null;
    }
    waitingRef.current = null;
    setLoading(true);
    setFailed('');

    const startFallback = () => {
      if (!alive) return;
      waitingRef.current = { key, at: requestedAt };
      sendCommand({
        shopKeys: [shopKey],
        type: 'gmvmax-campaign',
        payload: { campaignId: cid, start: range.start, end: range.end },
      })
        .then((res) => {
          if (alive && (!res.created || !res.created.length)) {
            waitingRef.current = null;
            setLoading(false);
            setFailed('NO_RECEIVER');
          }
        })
        .catch(() => {
          if (alive) {
            waitingRef.current = null;
            setLoading(false);
            setFailed('SEND_FAILED');
          }
        });
      pollRef.current = window.setInterval(() => {
        if (alive) refresh();
      }, 4000);
      stopRef.current = window.setTimeout(() => {
        if (alive) {
          waitingRef.current = null;
          setLoading(false);
          setFailed((f) => f || 'TIMEOUT');
        }
      }, 120000);
    };

    fetchGmvCampaignDirect({ shopKey, campaignId: cid, start: range.start, end: range.end })
      .then((res) => {
        if (!alive) return;
        if (res && res.data) {
          setCache((c) => ({ ...c, [key]: res.data as GmvCampaignDetail }));
        }
        setLoading(false);
        refresh();
      })
      .catch(() => {
        startFallback();
      });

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
  }, [open, key, !!data, tick]);

  // 插件指令回退路径：新的快照到达后结束 loading 并停掉轮询
  useEffect(() => {
    const w = waitingRef.current;
    if (!w || w.key !== key) return;
    if (data && Number(data.at || 0) >= w.at) {
      waitingRef.current = null;
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      if (stopRef.current) {
        window.clearTimeout(stopRef.current);
        stopRef.current = null;
      }
      setLoading(false);
    }
  }, [data, key]);

  const retry = () => {
    if (loading) return;
    setFailed('');
    forceRef.current = true;
    setTick((n) => n + 1);
  };

  const rates: Record<string, number | null> = useMemo(() => {
    const out: Record<string, number | null> = {};
    const rm = (data?.overview?.compare && data.overview.compare.rate) || {};
    for (const m of GMV_METRICS) {
      const v = Number(rm[m.key]);
      out[m.key] = Number.isFinite(v) ? v : null;
    }
    return out;
  }, [data]);

  const chartSeries: GmvChartSeries[] = useMemo(() => {
    if (!data) return [];
    const ovCats = data.overview?.chart.categories || [];
    const ecCats = data.ecomm?.chart.categories || [];
    const cats = ovCats.length ? ovCats : ecCats;
    const pick = (series: Array<{ name: string; data: string[] }> | undefined, name: string, catList: string[]) => {
      const s = (series || []).find((x) => x.name === name);
      if (!s) return null;
      // 平台在「今天」的 eomm 图表里会返回 "-" 表示暂无小时数据；
      // 之前 Number('-') || 0 全变成 0，导致误判为有数据而不再回落到概览图
      let hasValue = false;
      const values = cats.map((c) => {
        const i = catList.indexOf(c);
        if (i < 0) return 0;
        const raw = s.data ? s.data[i] : undefined;
        if (raw == null || raw === '' || raw === '-') return 0;
        const n = Number(raw);
        if (!Number.isFinite(n)) return 0;
        hasValue = true;
        return n;
      });
      return hasValue ? values : null;
    };
    return GMV_METRICS.filter((m) => checked.includes(m.key)).map((m) => {
      const ecName = ECOMM_KEY[m.key];
      const fromEcomm = ecName ? pick(data.ecomm?.chart.series, ecName, ecCats) : null;
      const fromOv = pick(data.overview?.chart.series, m.key, ovCats);
      const values = fromEcomm || fromOv || cats.map(() => 0);
      return {
        key: m.key,
        label: m.label,
        color: m.color,
        axis: m.axis,
        digits: m.digits,
        unit: m.unit,
        shopScoped: !!fromEcomm && !!m.shopScoped,
        data: values,
      } as GmvChartSeries & { shopScoped?: boolean };
    });
  }, [data, checked]);

  const legendItems = useMemo(
    () =>
      chartSeries.map((s) => ({
        key: s.key,
        label: GMV_METRICS.find((m) => m.key === s.key)?.label || s.label,
        color: s.color,
        shopScoped: (s as any).shopScoped,
      })),
    [chartSeries]
  );

  const categories = useMemo(() => {
    if (!data) return [];
    const ov = data.overview?.chart.categories || [];
    return ov.length ? ov : data.ecomm?.chart.categories || [];
  }, [data]);

  const products: GmvProduct[] = data?.products?.items || [];
  const toggle = (k: string, on: boolean) =>
    setChecked((cur) => (on ? (cur.includes(k) ? cur : [...cur, k]) : cur.filter((x) => x !== k)));

  const productColumns: any[] = [
    {
      title: '商品名称',
      key: 'name',
      width: 280,
      render: (_: any, r: GmvProduct) => (
        <Space size={8} align="start">
          {r.picture ? (
            <img
              src={r.picture}
              alt=""
              style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4, border: '1px solid #f0edf8' }}
            />
          ) : null}
          <Text style={{ maxWidth: 210 }} ellipsis={{ tooltip: r.name }}>
            {r.name || r.id}
          </Text>
        </Space>
      ),
    },
    {
      title: '商品 ID',
      key: 'id',
      width: 180,
      render: (_: any, r: GmvProduct) => (
        <Text type="secondary" copyable={{ text: r.id }} style={{ fontSize: 13 }}>
          {r.id}
        </Text>
      ),
    },
    {
      title: '状态',
      key: 'status',
      width: 96,
      render: (_: any, r: GmvProduct) => {
        const m = statusMeta(r.status);
        return <Tag color={m.color}>{m.label}</Tag>;
      },
    },
    {
      title: '优化模式',
      key: 'bid',
      width: 160,
      render: (_: any, r: GmvProduct) => BID_TYPE_LABEL[r.bidType] || '—',
    },
    {
      title: '创意作品就绪度',
      key: 'readiness',
      width: 190,
      render: (_: any, r: GmvProduct) => {
        const m = readinessMeta(r.readiness);
        if (m.label === '—') return <Text type="secondary">—</Text>;
        return (
          <Space size={4}>
            <Tag color={m.color}>{m.label}</Tag>
            {r.readinessAdvice > 0 ? (
              <Tooltip title={`有 ${r.readinessAdvice} 条优化建议`}>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  {r.readinessAdvice} 条建议
                </Text>
              </Tooltip>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: '正在加热的创意作品数',
      key: 'boost',
      width: 150,
      align: 'right',
      render: (_: any, r: GmvProduct) => fmtNum(r.boostCount, 0),
    },
    {
      title: '成本',
      key: 'cost',
      width: 110,
      align: 'right',
      render: (_: any, r: GmvProduct) => <Text strong>{money(r.cost)}</Text>,
    },
    {
      title: 'SKU 订单数',
      key: 'orders',
      width: 110,
      align: 'right',
      render: (_: any, r: GmvProduct) => fmtNum(r.orders, 0),
    },
    {
      title: '平均下单成本',
      key: 'cpo',
      width: 130,
      align: 'right',
      render: (_: any, r: GmvProduct) => money(r.cpo),
    },
    {
      title: '总收入',
      key: 'revenue',
      width: 110,
      align: 'right',
      render: (_: any, r: GmvProduct) => money(r.revenue),
    },
    {
      title: 'ROI',
      key: 'roi',
      width: 90,
      align: 'right',
      render: (_: any, r: GmvProduct) => <Text strong>{fmtNum(r.roi)}</Text>,
    },
    {
      title: '操作',
      key: 'action',
      width: 80,
      fixed: 'right' as const,
      render: (_: any, r: GmvProduct) => (
        <Button type="link" size="small" style={{ padding: 0, height: 'auto' }} onClick={() => setProductDetail(r)}>
          详情
        </Button>
      ),
    },
  ];

  const hint = {
    NO_RECEIVER: '没有可接收指令的店铺，请确认店铺浏览器里的插件已开启并连接到本机中台。',
    TIMEOUT: '等待超时，插件可能不在线；可点「重试」重新下发指令。',
    SEND_FAILED: '下发指令失败，请稍后重试。',
  }[failed];

  return (
    <>
    <Modal
      open={open}
      onCancel={() => {
        setProductDetail(null);
        onClose();
      }}
      width={fullWidth ? '100vw' : '80vw'}
      title="广告计划数据分析"
      footer={null}
      style={{
        top: 12,
        ...(fullWidth ? { maxWidth: 'none', margin: 0, paddingBottom: 0 } : {}),
      }}
      styles={{ body: { background: '#f5f4fa', padding: 16, maxHeight: 'calc(100vh - 120px)', overflowY: 'auto' } }}
      destroyOnClose={false}
    >
      {campaign ? (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          {/* 抽屉头：计划名 + ID + 目标 ROI / 预算 / 排期 */}
          <div>
            <Text strong style={{ fontSize: 16 }}>
              {campaign.name}
            </Text>
            <Text type="secondary" style={{ marginLeft: 8 }}>
              (ID: {campaign.id})
            </Text>
            <div style={{ marginTop: 6, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
              <Text type="secondary">
                目标 ROI：<Text strong>{campaign.roiTarget ? campaign.roiTarget.toFixed(2) : '—'}</Text>
              </Text>
              <Text type="secondary">
                广告计划预算：<Text strong>{money(campaign.budget)} USD</Text>
              </Text>
              <Text type="secondary">
                排期时间：<Text strong>{scheduleText(data?.meta?.createTime)}</Text>
              </Text>
              {data?.at ? (
                <Text type="secondary" style={{ fontSize: 13 }}>
                  {timeAgo(data.at)}更新
                </Text>
              ) : null}
            </div>
          </div>

          {failed && hint ? (
            <Alert
              type="warning"
              showIcon
              message={hint}
              action={
                <Button size="small" onClick={retry}>
                  重试
                </Button>
              }
            />
          ) : null}

          <div style={{ background: '#fff', border: '1px solid #ece9f6', borderRadius: 10, padding: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
                marginBottom: 14,
              }}
            >
              <Text strong style={{ fontSize: 16 }}>
                概览
              </Text>
              <Space size={10}>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  {tzOffsetText(data?.timeZone)}
                </Text>
                <DatePicker.RangePicker
                  value={picked}
                  presets={rangePresets}
                  allowClear={false}
                  format="YYYY-MM-DD"
                  allowEmpty={[false, false]}
                  onChange={(v) => {
                    if (v && v[0] && v[1]) setPicked([v[0], v[1]]);
                  }}
                  style={{ width: 260 }}
                />
                <Tooltip title="重新拉取该广告计划的数据">
                  <Button icon={<ReloadOutlined />} onClick={retry} size="small" loading={loading}>
                    刷新
                  </Button>
                </Tooltip>
              </Space>
            </div>

            <LoadingOverlay loading={loading && !!data}>
              {!data ? (
                loading ? (
                  <LoadingSkeleton loading variants={['cards', 'chart']} height={220} />
                ) : (
                  <div style={{ padding: '48px 0', textAlign: 'center' }}>
                    <Text type="secondary">暂无数据</Text>
                  </div>
                )
              ) : (
                <>
                  <GmvMetricCards
                    statistics={data.overview?.statistics || {}}
                    rates={rates}
                    checked={checked}
                    onToggle={toggle}
                  />
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginTop: 12 }}
                    message="比较广告计划运行期间前后合计最多 30 天的订单和总收入数据。其他指标将在广告计划开始日期之后提供。"
                  />
                  <GmvLegend items={legendItems} emptyText="勾选上方指标即可在图表中查看" />
                  <GmvChart categories={categories} series={chartSeries} height={300} emptyText="勾选指标后展示趋势" />
                </>
              )}
            </LoadingOverlay>
          </div>

          <div style={{ background: '#fff', border: '1px solid #ece9f6', borderRadius: 10, padding: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
                gap: 12,
              }}
            >
              <Text strong style={{ fontSize: 16 }}>
                商品
              </Text>
              <Text type="secondary" style={{ fontSize: 14 }}>
                {data ? `总计：${data.products?.total ?? products.length} 条记录` : ''}
              </Text>
            </div>
            <LoadingOverlay loading={loading && !!data}>
              <ProTable
                rowKey={(r: GmvProduct) => r.id}
                columns={productColumns}
                dataSource={products}
                search={false}
                options={false}
                toolBarRender={false}
                pagination={false}
                scroll={{ x: 1680 }}
                locale={{
                  emptyText: loading ? <LoadingSkeleton loading variant="table" rows={3} /> : '该广告计划暂无商品数据',
                }}
              />
            </LoadingOverlay>
          </div>

          <Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 0 }}>
            数据来源：post_overview_stat / post_ecomm_overview_stat / post_product_list，由店铺浏览器插件用本机 Cookie
            直连读取后上报。
          </Paragraph>
        </Space>
      ) : null}
    </Modal>
    <ProductDetailModal
      open={!!productDetail}
      onClose={() => setProductDetail(null)}
      shopKey={shopKey}
      product={productDetail}
      initialRange={range}
    />
    </>
  );
}
