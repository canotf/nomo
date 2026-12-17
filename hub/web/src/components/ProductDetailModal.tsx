import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, DatePicker, Modal, Space, Tag, Tooltip, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { ProTable } from '@ant-design/pro-components';
import dayjs, { Dayjs } from 'dayjs';
import { fetchGmvProductDirect } from '@/services/api';
import GmvChart, { GmvChartSeries } from '@/components/GmvChart';
import { GmvLegend, GmvMetricCards, money } from '@/components/GmvOverview';
import LoadingSkeleton, { LoadingOverlay } from '@/components/LoadingSkeleton';
import type { GmvProduct } from '@/utils';
import {
  fmtNum,
  gmvRangePresets,
  GMV_METRICS,
  timeAgo,
  todayInBangkok,
  tzOffsetText,
} from '@/utils';

const { Text, Paragraph } = Typography;

interface ProductCreative {
  id: string;
  name: string;
  poster: string;
  videoUrl?: string;
  videoId?: string;
  videoDuration?: number;
  account: string;
  avatar: string;
  createTime: string;
  contentType?: string;
  publicStatus?: string;
  deliveryStatus: string;
  deliveryCategory: string;
  creativeSource: string;
  authorizationType?: string;
  authorizationPriority?: string;
  cost: number;
  orders: number;
  cpo: number;
  revenue: number;
  roi: number;
  showCnt: number;
  clickCnt: number;
  ctr: number;
  cvr: number;
  play2sRate?: number;
  play6sRate?: number;
  playFirstQuartileRate?: number;
  playMidpointRate?: number;
  playThirdQuartileRate?: number;
  playOverRate?: number;
}

const AUTH_TYPE_LABEL: Record<string, string> = {
  '9': '联盟批量授权',
};

function isProductCard(r: ProductCreative) {
  return String(r.id) === '-1' || String(r.contentType || '') === 'product_card';
}

function exploreMeta(r: ProductCreative): { color: string; label: string; sub?: string; subColor?: string } {
  if (isProductCard(r)) return { color: 'default', label: '探索中' };
  const c = String(r.deliveryCategory || '');
  if (c === '3') {
    const st = String(r.deliveryStatus || '');
    if (st === '16') return { color: 'success', label: '已探索', sub: '表现出色', subColor: 'success' };
    if (st === '15' || st === '18') return { color: 'success', label: '已探索', sub: '表现稳定', subColor: 'processing' };
    return { color: 'success', label: '已探索' };
  }
  if (c === '2') return { color: 'default', label: '探索中' };
  return { color: 'default', label: '—' };
}

function authTypeLabel(r: ProductCreative) {
  if (isProductCard(r)) return 'N/A';
  const t = String(r.authorizationType || '');
  if (!t) return 'N/A';
  return AUTH_TYPE_LABEL[t] || t;
}

function rateText(r: ProductCreative, value?: number) {
  if (isProductCard(r)) return 'N/A';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${n.toFixed(2)}%`;
}

export interface GmvProductDetail {
  ok?: boolean;
  error?: string;
  productId: string;
  range: { start: string; end: string };
  currency?: string;
  timeZone?: string;
  overview?: {
    statistics: Record<string, any>;
    compare: { metric: Record<string, any>; rate: Record<string, any> };
    chart: { categories: string[]; series: Array<{ name: string; data: string[] }> };
  } | null;
  creatives?: {
    total: number;
    items: ProductCreative[];
    truncated?: boolean;
    error?: string;
  };
  at?: number;
}

const BID_TYPE_LABEL: Record<string, string> = {
  '1': '目标投资回报率 (ROI)',
  '2': '无目标（自动出价）',
  '3': '创意作品加热',
  '-1': '促销日投放',
};

function statusMeta(s?: string) {
  const v = String(s || '').toLowerCase();
  if (v === 'available' || v === 'active') return { color: 'success', label: '可用' };
  if (!v) return { color: 'default', label: '—' };
  if (v.includes('unavailable') || v.includes('remove') || v.includes('delete')) return { color: 'default', label: '已下架' };
  return { color: 'warning', label: s || '—' };
}

export default function ProductDetailModal({
  open,
  onClose,
  shopKey,
  product,
  initialRange,
}: {
  open: boolean;
  onClose: () => void;
  shopKey: string;
  product: GmvProduct | null;
  initialRange: { start: string; end: string };
}) {
  const baseRange = (): [Dayjs, Dayjs] => {
    const start = initialRange?.start || todayInBangkok();
    const end = initialRange?.end || start;
    return [dayjs(start), dayjs(end)];
  };
  const [picked, setPicked] = useState<[Dayjs, Dayjs] | null>(() => baseRange());
  const [checked, setChecked] = useState<string[]>([
    'onsite_roi2_shopping_sku',
    'onsite_roi2_shopping_value',
  ]);
  const [cache, setCache] = useState<Record<string, GmvProductDetail>>({});
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState('');
  const [tick, setTick] = useState(0);
  const [preview, setPreview] = useState<ProductCreative | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window === 'undefined' ? 1920 : window.innerWidth
  );
  const rangePresets = useMemo(() => gmvRangePresets(), []);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (open) setPicked(baseRange());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id, open]);

  const fullWidth = viewportWidth < 1920;
  const range = useMemo(() => {
    if (picked) return { start: picked[0].format('YYYY-MM-DD'), end: picked[1].format('YYYY-MM-DD') };
    const start = initialRange?.start || todayInBangkok();
    const end = initialRange?.end || start;
    return { start, end };
  }, [picked, initialRange]);
  const pid = product?.id || '';
  const key = open && pid ? `${shopKey}|${pid}|${range.start}|${range.end}` : '';
  const data: GmvProductDetail | null = key ? cache[key] || null : null;

  useEffect(() => {
    if (!open || !pid || !key) return;
    let alive = true;
    setLoading(true);
    setFailed('');
    fetchGmvProductDirect({ shopKey, productId: pid, start: range.start, end: range.end })
      .then((res) => {
        if (!alive) return;
        if (res && res.data) {
          setCache((c) => ({ ...c, [key]: res.data as GmvProductDetail }));
        }
        setLoading(false);
      })
      .catch((e) => {
        if (!alive) return;
        setLoading(false);
        setFailed(String((e && e.message) || 'FAILED'));
      });
    return () => {
      alive = false;
    };
  }, [open, pid, shopKey, key, range.start, range.end, tick]);

  const retry = () => {
    if (loading) return;
    setFailed('');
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

  const categories = data?.overview?.chart.categories || [];
  const chartSeries: GmvChartSeries[] = useMemo(() => {
    if (!data) return [];
    const series = data.overview?.chart.series || [];
    return GMV_METRICS.filter((m) => checked.includes(m.key)).map((m) => {
      const s = series.find((x) => x.name === m.key);
      const vals = (s?.data || []).map((raw) => {
        if (raw == null || raw === '' || raw === '-') return 0;
        const n = Number(raw);
        return Number.isFinite(n) ? n : 0;
      });
      return {
        key: m.key,
        label: m.label,
        color: m.color,
        axis: m.axis,
        digits: m.digits,
        unit: m.unit,
        data: categories.map((_, i) => vals[i] ?? 0),
      };
    });
  }, [data, checked, categories]);

  const legendItems = useMemo(
    () =>
      chartSeries.map((s) => ({
        key: s.key,
        label: GMV_METRICS.find((m) => m.key === s.key)?.label || s.label,
        color: s.color,
      })),
    [chartSeries]
  );

  const toggle = (k: string, on: boolean) =>
    setChecked((cur) => (on ? (cur.includes(k) ? cur : [...cur, k]) : cur.filter((x) => x !== k)));

  const creatives: ProductCreative[] = data?.creatives?.items || [];
  const showOverlay = loading && !!data;
  const status = statusMeta(product?.status);
  const creativeSummary = useMemo(() => {
    if (!data?.creatives) {
      return { available: Number(product?.availableCreatives) || 0, explored: 0, exploredPct: 0, quality: 0, qualityPct: 0 };
    }
    const availableList = creatives.filter((r) => !isProductCard(r) && String(r.deliveryCategory) !== '1');
    const exploredList = availableList.filter((r) => String(r.deliveryCategory) === '3');
    const qualityList = exploredList.filter((r) => String(r.deliveryStatus) === '16');
    const available = availableList.length;
    return {
      available,
      explored: exploredList.length,
      exploredPct: available > 0 ? (exploredList.length / available) * 100 : 0,
      quality: qualityList.length,
      qualityPct: exploredList.length > 0 ? (qualityList.length / exploredList.length) * 100 : 0,
    };
  }, [creatives, data, product]);

  const creativeColumns: any[] = [
    {
      title: '创意素材',
      key: 'name',
      width: 330,
      render: (_: any, r: ProductCreative) => {
        if (isProductCard(r)) {
          return (
            <Space size={8} align="center">
              {product?.picture ? (
                <img
                  src={product.picture}
                  alt=""
                  style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6, border: '1px solid #f0edf8' }}
                />
              ) : (
                <span
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 6,
                    background: '#f5f3ff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 20,
                  }}
                >
                  🛍
                </span>
              )}
              <Text strong>商品卡</Text>
            </Space>
          );
        }
        return (
          <button
            type="button"
            onClick={() => {
              setVideoFailed(false);
              setPreview(r);
            }}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              border: 0,
              background: 'transparent',
              padding: 0,
              textAlign: 'left',
              cursor: 'pointer',
              fontFamily: 'inherit',
              width: '100%',
            }}
          >
            <span
              style={{
                position: 'relative',
                width: 44,
                height: 44,
                flex: 'none',
                borderRadius: 6,
                overflow: 'hidden',
                background: '#f5f3ff',
                border: '1px solid #f0edf8',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {r.poster ? (
                <img src={r.poster} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : null}
              <span
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  fontSize: 15,
                  textShadow: '0 1px 4px rgba(0,0,0,0.65)',
                  background: r.poster ? 'rgba(0,0,0,0.14)' : 'transparent',
                }}
              >
                ▶
              </span>
            </span>
            <span style={{ minWidth: 0 }}>
              <Text style={{ maxWidth: 260, lineHeight: 1.45 }} ellipsis={{ tooltip: r.name }}>
                {r.name || r.id}
              </Text>
              <span style={{ display: 'block', marginTop: 3, fontSize: 12, color: '#1677ff' }}>
                ▶ 播放视频
              </span>
            </span>
          </button>
        );
      },
    },
    {
      title: '作品 ID',
      key: 'id',
      width: 170,
      render: (_: any, r: ProductCreative) =>
        isProductCard(r) ? (
          <Text type="secondary">N/A</Text>
        ) : (
          <Text type="secondary" copyable={{ text: r.id }} style={{ fontSize: 13 }}>
            {r.id}
          </Text>
        ),
    },
    {
      title: 'TikTok 账号',
      key: 'account',
      width: 180,
      render: (_: any, r: ProductCreative) =>
        isProductCard(r) ? (
          <Text type="secondary">N/A</Text>
        ) : r.account ? (
          <Space size={6}>
            {r.avatar ? <img src={r.avatar} alt="" style={{ width: 22, height: 22, borderRadius: 11 }} /> : null}
            <Text ellipsis={{ tooltip: r.account }} style={{ maxWidth: 130 }}>
              {r.account}
            </Text>
          </Space>
        ) : (
          <Text type="secondary">N/A</Text>
        ),
    },
    {
      title: '授权类型',
      key: 'authType',
      width: 150,
      render: (_: any, r: ProductCreative) =>
        authTypeLabel(r) === 'N/A' ? (
          <Text type="secondary">N/A</Text>
        ) : (
          <Text>{authTypeLabel(r)}</Text>
        ),
    },
    {
      title: '探索状态',
      key: 'explore',
      width: 150,
      render: (_: any, r: ProductCreative) => {
        const m = exploreMeta(r);
        if (m.label === '—') return <Text type="secondary">—</Text>;
        return (
          <Space direction="vertical" size={2}>
            <Text>{m.label}</Text>
            {m.sub ? (
              <Tag color={m.subColor || 'default'} style={{ margin: 0, fontSize: 12 }}>
                {m.sub}
              </Tag>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: '发布时间',
      key: 'createTime',
      width: 150,
      render: (_: any, r: ProductCreative) =>
        isProductCard(r) || !r.createTime ? (
          <Text type="secondary">N/A</Text>
        ) : (
          <Text type="secondary">{r.createTime}</Text>
        ),
    },
    {
      title: '成本',
      key: 'cost',
      width: 110,
      align: 'right',
      render: (_: any, r: ProductCreative) => <Text strong>{money(r.cost)}</Text>,
    },
    {
      title: '投资回报 (ROI)',
      key: 'roi',
      width: 130,
      align: 'right',
      render: (_: any, r: ProductCreative) => <Text strong>{fmtNum(r.roi)}</Text>,
    },
    {
      title: '6秒播放率',
      key: 'play6sRate',
      width: 110,
      align: 'right',
      render: (_: any, r: ProductCreative) => rateText(r, r.play6sRate),
    },
    {
      title: '25%播放率',
      key: 'playFirstQuartileRate',
      width: 110,
      align: 'right',
      render: (_: any, r: ProductCreative) => rateText(r, r.playFirstQuartileRate),
    },
    {
      title: '50%播放率',
      key: 'playMidpointRate',
      width: 110,
      align: 'right',
      render: (_: any, r: ProductCreative) => rateText(r, r.playMidpointRate),
    },
    {
      title: '75%播放率',
      key: 'playThirdQuartileRate',
      width: 110,
      align: 'right',
      render: (_: any, r: ProductCreative) => rateText(r, r.playThirdQuartileRate),
    },
    {
      title: '完播率',
      key: 'playOverRate',
      width: 100,
      align: 'right',
      render: (_: any, r: ProductCreative) => rateText(r, r.playOverRate),
    },
  ];

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={fullWidth ? '100vw' : '80vw'}
      title="商品数据分析"
      footer={null}
      zIndex={1100}
      style={{
        top: 12,
        ...(fullWidth ? { maxWidth: 'none', margin: 0, paddingBottom: 0 } : {}),
      }}
      styles={{ body: { background: '#f5f4fa', padding: 16, maxHeight: 'calc(100vh - 120px)', overflowY: 'auto' } }}
      destroyOnClose={false}
    >
      {product ? (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div style={{ background: '#fff', border: '1px solid #ece9f6', borderRadius: 10, padding: 14 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              {product.picture ? (
                <img
                  src={product.picture}
                  alt=""
                  style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8, border: '1px solid #f0edf8' }}
                />
              ) : null}
              <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                <Space size={8} align="center" wrap>
                  <Text strong style={{ fontSize: 16 }}>
                    {product.name || product.id}
                  </Text>
                  <Tag color={status.color}>{status.label}</Tag>
                </Space>
                <div style={{ marginTop: 4, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    商品 ID：<Text copyable={{ text: product.id }}>{product.id}</Text>
                  </Text>
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    优化模式：{BID_TYPE_LABEL[product.bidType] || '—'}
                  </Text>
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    目标 ROI：{product.roiTarget || '—'}
                  </Text>
                  {product.readiness ? (
                    <Text type="secondary" style={{ fontSize: 13 }}>
                      创意就绪度：{product.readiness}
                      {product.readinessAdvice ? `（${product.readinessAdvice} 条建议）` : ''}
                    </Text>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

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
              <Space size={10} align="center">
                <Text strong style={{ fontSize: 16 }}>
                  概览
                </Text>
                {data?.at ? (
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    {timeAgo(data.at)}更新
                  </Text>
                ) : null}
              </Space>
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
                <Tooltip title="重新拉取该商品的数据">
                  <Button icon={<ReloadOutlined />} onClick={retry} size="small" loading={loading}>
                    刷新
                  </Button>
                </Tooltip>
              </Space>
            </div>

            <LoadingOverlay loading={showOverlay}>
              {!data ? (
                loading ? (
                  <LoadingSkeleton loading variants={['cards', 'chart']} height={220} />
                ) : failed ? (
                  <div style={{ padding: '32px 0', textAlign: 'center' }}>
                    <Text type="secondary">加载失败：{failed}</Text>
                  </div>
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
                flexWrap: 'wrap',
              }}
            >
              <Text strong style={{ fontSize: 16 }}>
                创意素材
              </Text>
              <Text type="secondary" style={{ fontSize: 14 }}>
                {data ? `总计：${data.creatives?.total ?? creatives.length} 条记录` : ''}
              </Text>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 12,
                marginBottom: 12,
              }}
            >
              <div style={{ background: '#f7f8fa', borderRadius: 6, padding: '10px 14px' }}>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  可用创意作品
                </Text>
                <div style={{ fontSize: 20, fontWeight: 700, lineHeight: '28px' }}>{fmtNum(creativeSummary.available, 0)}</div>
              </div>
              <div style={{ background: '#f7f8fa', borderRadius: 6, padding: '10px 14px' }}>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  已探索创意作品
                </Text>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span style={{ fontSize: 20, fontWeight: 700, lineHeight: '28px' }}>
                    {creativeSummary.exploredPct.toFixed(2)}%
                  </span>
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    ({creativeSummary.explored}/{creativeSummary.available})
                  </Text>
                </div>
              </div>
              <div style={{ background: '#f7f8fa', borderRadius: 6, padding: '10px 14px' }}>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  优质创意作品
                </Text>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span style={{ fontSize: 20, fontWeight: 700, lineHeight: '28px' }}>
                    {creativeSummary.qualityPct.toFixed(2)}%
                  </span>
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    ({creativeSummary.quality}/{creativeSummary.explored})
                  </Text>
                </div>
              </div>
            </div>
            <LoadingOverlay loading={showOverlay}>
              <ProTable
                rowKey={(r: ProductCreative) => r.id}
                columns={creativeColumns}
                dataSource={creatives}
                search={false}
                options={false}
                toolBarRender={false}
                pagination={{ pageSize: 10, showSizeChanger: false }}
                scroll={{ x: 1800, y: 520 }}
                locale={{
                  emptyText: loading ? <LoadingSkeleton loading variant="table" rows={3} /> : '该商品暂无创意素材数据',
                }}
              />
            </LoadingOverlay>
          </div>

          <Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 0 }}>
            数据来源：post_overview_stat / post_creative_list_v2，由中台使用插件同步的 Cookie 直连读取。
          </Paragraph>
        </Space>
      ) : null}
      <Modal
        open={!!preview}
        onCancel={() => setPreview(null)}
        title={preview?.name || '素材视频'}
        footer={null}
        width={760}
        centered
        zIndex={1200}
        destroyOnClose
      >
        {preview ? (
          <div>
            {preview.videoUrl && !videoFailed ? (
              <video
                key={preview.id}
                src={preview.videoUrl}
                poster={preview.poster || undefined}
                controls
                autoPlay
                playsInline
                onError={() => setVideoFailed(true)}
                style={{ width: '100%', maxHeight: '70vh', background: '#000', borderRadius: 8 }}
              />
            ) : (
              <div style={{ padding: '32px 0', textAlign: 'center', background: '#fafafa', borderRadius: 8 }}>
                <Text type="secondary">
                  {preview.videoUrl ? '视频加载失败' : '未获取到视频地址'}
                  {preview.poster ? (
                    <div style={{ marginTop: 10 }}>
                      <img
                        src={preview.poster}
                        alt=""
                        style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 6 }}
                      />
                    </div>
                  ) : null}
                </Text>
              </div>
            )}
            <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <Text type="secondary" style={{ fontSize: 13 }}>
                作品 ID：{preview.id}
                {preview.videoDuration ? ` · ${Number(preview.videoDuration).toFixed(1)} 秒` : ''}
              </Text>
              {preview.account ? (
                <a
                  href={`https://www.tiktok.com/@${encodeURIComponent(preview.account)}/video/${encodeURIComponent(
                    preview.id
                  )}`}
                  target="_blank"
                  rel="noopener"
                >
                  在 TikTok 打开
                </a>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </Modal>
  );
}
