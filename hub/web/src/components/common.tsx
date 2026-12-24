import React from 'react';
import {
  Badge,
  Button,
  Col,
  Empty,
  Flex,
  Progress,
  Row,
  Space,
  Statistic,
  Tag,
  Tooltip,
  Typography,
  theme,
} from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import { StatisticCard } from '@ant-design/pro-components';
import { Line, Column, Pie } from '@ant-design/plots';
import { Link } from '@umijs/max';
import type { Shop, TrendPoint } from '@/types';
import { fmtNum, regionLabel, shopName } from '@/utils';

const { Text } = Typography;

export const SEVERITY_META: Record<string, { color: string; label: string }> = {
  high: { color: 'red', label: '紧急' },
  medium: { color: 'orange', label: '关注' },
  low: { color: 'blue', label: '提示' },
};

export function SeverityTag({ severity }: { severity: string }) {
  const meta = SEVERITY_META[severity] || { color: 'default', label: severity };
  return <Tag color={meta.color}>{meta.label}</Tag>;
}

export function OnlineBadge({ online, lastSeen }: { online: boolean; lastSeen?: number }) {
  return (
    <Tooltip title={lastSeen ? `最近上报：${new Date(lastSeen).toLocaleString('zh-CN', { hour12: false })}` : ''}>
      <Badge status={online ? 'success' : 'default'} text={online ? '在线' : '离线'} />
    </Tooltip>
  );
}

const SHOP_AVATAR_COLORS = ['#7c3aed', '#2563eb', '#0ea5e9', '#16a34a', '#f59e0b', '#ec4899', '#14b8a6', '#8b5cf6'];

function shopAvatarColor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return SHOP_AVATAR_COLORS[h % SHOP_AVATAR_COLORS.length];
}

/** 店铺头像：优先用卖家信息接口返回的 logo，加载不到再用首字兜底 */
export function ShopAvatar({ shop, size = 32 }: { shop?: Shop | null; size?: number }) {
  const [failed, setFailed] = React.useState(false);
  const name = shop ? shopName(shop) : '店铺';
  const url = String(shop?.profile?.avatar || '');
  const initial = (name || '店').trim().charAt(0).toUpperCase();
  const showImg = !!url && !failed;
  return (
    <span style={{ position: 'relative', width: size, height: size, flex: 'none', display: 'inline-block' }}>
      {showImg ? (
        <img
          src={url}
          alt={name}
          onError={() => setFailed(true)}
          style={{
            width: size,
            height: size,
            borderRadius: '50%',
            objectFit: 'cover',
            display: 'block',
            border: '1px solid #ece9f6',
            background: '#fff',
          }}
        />
      ) : (
        <span
          style={{
            width: size,
            height: size,
            borderRadius: '50%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontWeight: 700,
            fontSize: Math.max(12, Math.floor(size * 0.46)),
            background: `linear-gradient(135deg, ${shopAvatarColor(name)} 0%, ${shopAvatarColor(name + 'x')} 100%)`,
            boxShadow: '0 2px 6px rgba(124,58,237,0.18)',
          }}
        >
          {initial}
        </span>
      )}
      {shop ? (
        <span
          style={{
            position: 'absolute',
            right: -1,
            bottom: -1,
            width: Math.max(9, Math.round(size * 0.3)),
            height: Math.max(9, Math.round(size * 0.3)),
            borderRadius: '50%',
            background: shop.online ? '#16a34a' : '#9ca3af',
            border: '2px solid #fff',
          }}
        />
      ) : null}
    </span>
  );
}

export function ShopCell({ shop, showId = true }: { shop: Shop; showId?: boolean }) {
  return (
    <Space size={8} align="center">
      <ShopAvatar shop={shop} size={30} />
      <Space direction="vertical" size={0}>
        <Link to={`/shops/${encodeURIComponent(shop.shop_key)}`}>
          <Text strong>{shopName(shop)}</Text>
        </Link>
        {showId ? (
          <Text type="secondary" style={{ fontSize: 14 }}>
            {shop.region ? `${regionLabel(shop.region)} · ` : ''}
            Seller {shop.seller_id || shop.shop_key}
          </Text>
        ) : null}
      </Space>
    </Space>
  );
}

export function KpiGrid({
  children,
  cols,
  style,
}: {
  children: React.ReactNode;
  cols?: 2 | 4;
  style?: React.CSSProperties;
}) {
  const items = React.Children.toArray(children).filter(Boolean);
  const isTwo = cols === 2 || items.length === 2;
  return (
    <Row gutter={[12, 12]} style={{ marginBottom: 12, ...(style || {}) }}>
      {items.map((child, i) => (
        <Col key={i} xs={24} sm={isTwo ? 12 : 12} xl={isTwo ? 12 : 6}>
          {child}
        </Col>
      ))}
    </Row>
  );
}

export function StatCard(props: {
  title: string;
  value: React.ReactNode;
  suffix?: React.ReactNode;
  prefix?: React.ReactNode;
  icon?: React.ReactNode;
  accent?: string;
  footer?: React.ReactNode;
  extra?: React.ReactNode;
  onClick?: () => void;
  loading?: boolean;
}) {
  const { title, value, suffix, icon, accent, footer, extra, onClick, loading } = props;
  const { token } = theme.useToken();
  const iconNode = extra || icon;
  return (
    <StatisticCard
      loading={loading}
      onClick={onClick}
      hoverable={!!onClick}
      bordered
      style={{ height: '100%', cursor: onClick ? 'pointer' : 'default' }}
      bodyStyle={{ padding: '12px 14px' }}
      statistic={{
        title: (
          <Flex justify="space-between" align="center" style={{ width: '100%' }}>
            <span style={{ color: token.colorTextSecondary, fontSize: 16, fontWeight: 500 }}>{title}</span>
            {iconNode ? (
              <span style={{ color: accent || token.colorPrimary, fontSize: 22, lineHeight: 1 }}>{iconNode}</span>
            ) : null}
          </Flex>
        ),
        value: value as any,
        formatter: () => <span>{value as any}</span>,
        suffix: suffix ? (
          <span style={{ fontSize: 15, fontWeight: 500, color: token.colorTextSecondary, marginLeft: 4 }}>
            {suffix}
          </span>
        ) : undefined,
        valueStyle: {
          color: accent || token.colorText,
          fontWeight: 700,
          fontSize: 36,
          lineHeight: 1.15,
        },
      }}
      footer={
        footer ? (
          <Text type="secondary" style={{ fontSize: 14 }}>
            {footer}
          </Text>
        ) : null
      }
    />
  );
}

export function DeltaTag({ now, prev }: { now: number; prev: number }) {
  if (!Number.isFinite(now) || !Number.isFinite(prev)) return null;
  if (prev <= 0 && now <= 0) return null;
  const diff = prev > 0 ? ((now - prev) / prev) * 100 : 100;
  const up = diff >= 0;
  return (
    <Tag color={up ? 'success' : 'error'} icon={up ? <ArrowUpOutlined /> : <ArrowDownOutlined />}>
      {Math.abs(diff).toFixed(1)}% 较昨日
    </Tag>
  );
}

/** 妙手接口错误码 → 提示文案（NO_AUTH = 中台内存里没有插件上报的 Cookie，常见于中台重启后） */
export function erpErrorText(code: string): string {
  if (code === 'NO_AUTH') {
    return '妙手未连接：请在浏览器打开一次妙手 ERP 页面（插件会自动上报 Cookie），稍后自动恢复';
  }
  if (code === 'FAILED') {
    return '妙手数据读取失败，请确认已打开妙手页面（插件会上报 Cookie）';
  }
  return code;
}

export function EmptyBlock({ title, description }: { title?: string; description?: React.ReactNode }) {
  return (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        <Space direction="vertical" size={2}>
          <Text>{title || '暂无数据'}</Text>
          {description ? <Text type="secondary" style={{ fontSize: 14 }}>{description}</Text> : null}
        </Space>
      }
      style={{ padding: '24px 0' }}
    />
  );
}

const TOOLTIP_DOM_STYLES = {
  'g2-tooltip': {
    fontSize: '14px',
    lineHeight: '1.6',
    padding: '8px 12px',
    borderRadius: '8px',
    boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
  },
  'g2-tooltip-title': {
    fontSize: '14px',
    fontWeight: 600,
    marginBottom: '4px',
  },
  'g2-tooltip-list': {
    fontSize: '14px',
  },
  'g2-tooltip-list-item': {
    fontSize: '14px',
    marginBottom: '2px',
  },
  'g2-tooltip-name': {
    fontSize: '14px',
  },
  'g2-tooltip-value': {
    fontSize: '14px',
    fontWeight: 600,
  },
};

const AXIS_LABEL_STYLE = { fontSize: 13 };

export function TrendChart({
  series,
  height = 220,
  formatValue = (v: number) => fmtNum(v),
}: {
  series: Array<{ name: string; color: string; points: TrendPoint[] }>;
  height?: number;
  formatValue?: (v: number) => string;
}) {
  const all = series.flatMap((s) => s.points || []);
  if (!all.length) {
    return <EmptyBlock title="暂无趋势数据" description="等待扩展持续上报后自动生成" />;
  }
  const data = series.flatMap((s) =>
    (s.points || [])
      .slice()
      .sort((a, b) => a.ts - b.ts)
      .map((p) => ({
        time: new Date(p.ts).toLocaleString('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }),
        value: Number(p.value) || 0,
        name: s.name,
      }))
  );
  return (
    <Line
      data={data}
      xField="time"
      yField="value"
      seriesField="name"
      color={series.map((s) => s.color)}
      height={height}
      smooth
      xAxis={{ label: { autoHide: true, autoRotate: false, style: AXIS_LABEL_STYLE } }}
      yAxis={{ label: { formatter: (v: any) => formatValue(Number(v)), style: AXIS_LABEL_STYLE } }}
      legend={{ position: 'top-left', itemName: { style: { fontSize: 14 } } }}
      appendPadding={[16, 8, 0, 8]}
      label={{
        position: 'top',
        offsetY: 2,
        style: { fontSize: 13, fill: '#595959', fontWeight: 500 },
        formatter: (d: any) => formatValue(Number(d?.value ?? 0)),
      }}
      tooltip={{
        domStyles: TOOLTIP_DOM_STYLES,
        formatter: (d: any) => ({ name: d.name, value: formatValue(Number(d.value)) }),
      }}
    />
  );
}

export function HourlyChart({
  hourly,
  currency = '',
}: {
  hourly: Array<{ hour: number; gmv: number; orders: number }>;
  currency?: string;
}) {
  const data = Array.from({ length: 24 }, (_, hour) => {
    const found = (hourly || []).find((x) => Number(x.hour) === hour);
    return {
      hour: `${String(hour).padStart(2, '0')}:00`,
      gmv: Number(found?.gmv) || 0,
      orders: Number(found?.orders) || 0,
    };
  });
  if (!data.some((d) => d.gmv > 0 || d.orders > 0)) {
    return <EmptyBlock title="今日暂无订单数据" description="等待 10 分钟快照或手动刷新" />;
  }
  return (
    <Column
      data={data}
      xField="hour"
      yField="gmv"
      height={260}
      color="#7c3aed"
      xAxis={{ label: { autoHide: true, style: AXIS_LABEL_STYLE } }}
      yAxis={{ label: { formatter: (v: any) => fmtNum(v), style: AXIS_LABEL_STYLE } }}
      legend={false}
      appendPadding={[18, 0, 0, 0]}
      label={{
        position: 'top',
        offsetY: 2,
        style: { fontSize: 13, fill: '#595959', fontWeight: 500 },
        formatter: (d: any) => (Number(d?.gmv) > 0 ? fmtNum(d.gmv) : ''),
      }}
      tooltip={{
        domStyles: TOOLTIP_DOM_STYLES,
        formatter: (d: any) => ({
          name: `GMV ${currency}`,
          value: `${fmtNum(d.gmv)} / ${fmtNum(d.orders)} 单`,
        }),
      }}
    />
  );
}

export function MiniBars({
  values,
  labels,
  height = 120,
}: {
  values: number[];
  labels?: string[];
  color?: string;
  height?: number;
}) {
  const data = values.map((value, i) => ({ label: labels?.[i] || String(i), value: Number(value) || 0 }));
  return (
    <Column
      data={data}
      xField="label"
      yField="value"
      height={height}
      color="#ff4d4f"
      legend={false}
      xAxis={{ label: { autoHide: true, style: AXIS_LABEL_STYLE } }}
      yAxis={{ label: { formatter: (v: any) => fmtNum(v), style: AXIS_LABEL_STYLE } }}
      appendPadding={[16, 0, 0, 0]}
      label={{
        position: 'top',
        offsetY: 2,
        style: { fontSize: 13, fill: '#595959', fontWeight: 500 },
        formatter: (d: any) => fmtNum(d?.value),
      }}
      tooltip={{ domStyles: TOOLTIP_DOM_STYLES }}
    />
  );
}

export function StatusPie({
  data,
  height = 300,
}: {
  data: Array<{ name: string; count: number }>;
  height?: number;
}) {
  const rows = data.filter((d) => Number(d.count) > 0).map((d) => ({ type: d.name, value: Number(d.count) || 0 }));
  if (!rows.length) {
    return <EmptyBlock title="暂无订单状态数据" />;
  }
  const colors = ['#8c8c8c', '#1677ff', '#faad14', '#52c41a', '#ff4d4f', '#7c3aed', '#13c2c2'];
  return (
    <Pie
      data={rows}
      angleField="value"
      colorField="type"
      height={height}
      radius={0.9}
      color={colors}
      label={{
        type: 'outer',
        style: { fontSize: 13, fill: '#595959' },
        formatter: (d: any) => `${d?.type || ''} ${fmtNum(d?.value)}`.trim(),
      }}
      legend={false}
      tooltip={{
        domStyles: TOOLTIP_DOM_STYLES,
        formatter: (d: any) => ({ name: d.type, value: `${fmtNum(d.value)} 单` }),
      }}
    />
  );
}

export function Countdown({ endMs, expiredText = '已结束' }: { endMs: number; expiredText?: string }) {
  const { token } = theme.useToken();
  if (!Number.isFinite(endMs) || endMs <= Date.now()) {
    return <Text type="secondary">{expiredText}</Text>;
  }
  const days = Math.floor((endMs - Date.now()) / 86400000);
  return (
    <Statistic.Countdown
      value={endMs}
      format={days > 0 ? 'D 天 HH:mm:ss' : 'HH:mm:ss'}
      valueStyle={{
        fontSize: 14,
        fontWeight: 600,
        color: endMs - Date.now() < 24 * 3600 * 1000 ? token.colorError : token.colorSuccess,
      }}
    />
  );
}

export function MetricNum({
  value,
  danger,
  warning,
  suffix,
}: {
  value: any;
  danger?: boolean;
  warning?: boolean;
  suffix?: string;
}) {
  if (value == null) return <Text type="secondary">—</Text>;
  return (
    <Text strong type={danger ? 'danger' : warning ? 'warning' : undefined} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {fmtNum(value)}
      {suffix || ''}
    </Text>
  );
}

export function ProgressLine({ cur, total }: { cur: number; total: number }) {
  const t = Number(total) || 0;
  const c = Number(cur) || 0;
  const pct = t > 0 ? Math.min(100, Math.round((c / t) * 100)) : 0;
  return (
    <Flex align="center" gap={8}>
      <Progress percent={pct} size="small" showInfo={false} style={{ width: 100, margin: 0 }} />
      <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{c}/{t}</Text>
    </Flex>
  );
}
