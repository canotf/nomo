import React from 'react';
import { Checkbox, Col, Row, Space, Tooltip, Typography } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { fmtNum, GMV_COMPARE_LABEL, GMV_METRICS } from '@/utils';

const { Text } = Typography;

/** 指标环比方向：成本 / 下单成本越低越好，其余越高越好 */
const HIGHER_IS_BETTER: Record<string, boolean> = {
  cost: false,
  onsite_roi2_shopping_sku: true,
  cost_per_onsite_roi2_shopping_sku: false,
  onsite_roi2_shopping_value: true,
  onsite_roi2_shopping: true,
};

export function Delta({ rate, metricKey }: { rate: number | null; metricKey: string }) {
  if (rate == null || !Number.isFinite(rate)) {
    return (
      <Text type="secondary" style={{ fontSize: 14 }}>
        —
      </Text>
    );
  }
  const good = HIGHER_IS_BETTER[metricKey] ? rate >= 0 : rate <= 0;
  return (
    <span style={{ fontSize: 14, color: good ? '#16a34a' : '#dc2626' }}>
      {rate >= 0 ? '+' : ''}
      {rate.toFixed(2)}%
    </span>
  );
}

/** 金额统一两位小数，与 TikTok 页面的「200.00 USD」一致 */
export function money(v: any): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 概览 5 张指标卡（可勾选进图），样式对齐 TikTok 广告数据面板 */
export function GmvMetricCards({
  statistics,
  rates,
  checked,
  onToggle,
  compareLabel = GMV_COMPARE_LABEL,
}: {
  statistics: Record<string, any>;
  rates: Record<string, number | null>;
  checked: string[];
  onToggle: (key: string, on: boolean) => void;
  compareLabel?: string;
}) {
  return (
    <Row gutter={[12, 12]}>
      {GMV_METRICS.map((m) => {
        const on = checked.includes(m.key);
        const value = statistics[m.key];
        const rate = rates[m.key];
        return (
          <Col key={m.key} xs={24} sm={12} md={8} xl={Math.floor(24 / GMV_METRICS.length)}>
            <div
              style={{
                height: '100%',
                padding: 16,
                borderRadius: 4,
                border: `1px solid ${on ? m.color : '#e5e7eb'}`,
                background: on ? `${m.color}1f` : '#fff',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Space size={4}>
                  <Text style={{ fontSize: 15, color: '#4b5563' }}>{m.label}</Text>
                  <Tooltip title={m.hint || m.label}>
                    <InfoCircleOutlined style={{ color: '#c0c4cc', fontSize: 13 }} />
                  </Tooltip>
                </Space>
                <Checkbox checked={on} onChange={(e) => onToggle(m.key, e.target.checked)} />
              </div>
              <div style={{ fontSize: 20, fontWeight: 500, lineHeight: '30px', marginTop: 4 }}>
                {value == null ? '—' : m.unit === 'USD' ? money(value) : fmtNum(value, m.digits)}
                {m.unit ? ` ${m.unit}` : ''}
              </div>
              <div style={{ marginTop: 2 }}>
                <Text type="secondary" style={{ fontSize: 14 }}>
                  {compareLabel}{' '}
                </Text>
                <Delta rate={rate} metricKey={m.key} />
              </div>
            </div>
          </Col>
        );
      })}
    </Row>
  );
}

/** 图例：色点 + 指标名（店铺口径的指标带「（当前店铺）」后缀） */
export function GmvLegend({
  items,
  emptyText = '勾选上方指标即可在图表中查看',
}: {
  items: Array<{ key: string; label: string; color: string; shopScoped?: boolean }>;
  emptyText?: string;
}) {
  return (
    <div style={{ display: 'flex', gap: 18, margin: '14px 0 4px', flexWrap: 'wrap' }}>
      {items.map((s) => (
        <span key={s.key} style={{ fontSize: 14, color: '#4b5563' }}>
          <span
            style={{
              display: 'inline-block',
              width: 8,
              height: 8,
              borderRadius: 4,
              background: s.color,
              marginRight: 6,
            }}
          />
          {s.label}
          {s.shopScoped ? '（当前店铺）' : ''}
        </span>
      ))}
      {!items.length ? (
        <Text type="secondary" style={{ fontSize: 14 }}>
          {emptyText}
        </Text>
      ) : null}
    </div>
  );
}
