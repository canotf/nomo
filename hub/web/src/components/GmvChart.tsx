import React, { useLayoutEffect, useRef, useState } from 'react';
import { Empty, Typography } from 'antd';

const { Text } = Typography;

export interface GmvChartSeries {
  key: string;
  label: string;
  color: string;
  axis: 'left' | 'right';
  digits: number;
  unit?: string;
  data: number[];
}

const PAD = { top: 22, right: 16, bottom: 30, left: 60 };
const AXIS_W = 56;

function niceMax(max: number, count = 4): { max: number; ticks: number[] } {
  if (!Number.isFinite(max) || max <= 0) return { max: 1, ticks: [0, 0.5, 1] };
  const step0 = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const nice = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= nice + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return { max: nice, ticks };
}

function fmtTick(v: number) {
  if (Math.abs(v) >= 10000) return `${(v / 1000).toFixed(1)}k`;
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2);
}

/**
 * GMV Max 概览折线图：左轴金额、右轴数量/倍数，样式对齐 TikTok 广告数据面板
 */
export default function GmvChart({
  categories,
  series,
  height = 300,
  emptyText = '暂无图表数据',
  showLabels = true,
}: {
  categories: string[];
  series: GmvChartSeries[];
  height?: number;
  emptyText?: string;
  showLabels?: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hover, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setWidth(Math.max(320, el.clientWidth));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cats = categories || [];
  const live = (series || []).filter((s) => (s.data || []).length > 0);
  if (!cats.length || !live.length) {
    return (
      <div ref={boxRef} style={{ minHeight: 120 }}>
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<Text type="secondary">{emptyText}</Text>} />
      </div>
    );
  }

  const hasRight = live.some((s) => s.axis === 'right');
  const pad = { ...PAD, right: hasRight ? AXIS_W : PAD.right };
  const plotW = Math.max(60, width - pad.left - pad.right);
  const plotH = Math.max(80, height - pad.top - pad.bottom);

  const maxOf = (axis: 'left' | 'right') =>
    live.filter((s) => s.axis === axis).reduce((m, s) => Math.max(m, ...(s.data || []).map((v) => Number(v) || 0)), 0);
  const leftScale = niceMax(maxOf('left'));
  const rightScale = hasRight ? niceMax(maxOf('right')) : null;
  const leftMax = leftScale.max;
  const rightMax = rightScale ? rightScale.max : 1;

  const n = cats.length;
  const xOf = (i: number) => (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const yOf = (v: number, axis: 'left' | 'right') => {
    const max = axis === 'right' ? rightMax : leftMax;
    const ratio = max > 0 ? Math.min(1, Math.max(0, (Number(v) || 0) / max)) : 0;
    return pad.top + (1 - ratio) * plotH;
  };

  const labelStep = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 70))));
  // 末尾日期只有和上一个已画标签拉开距离才画，避免 12-14 / 12-16 挤在一起
  const labelIdx: number[] = [];
  for (let i = 0; i < n; i += labelStep) labelIdx.push(i);
  if (labelIdx.length && labelIdx[labelIdx.length - 1] !== n - 1 && n - 1 - labelIdx[labelIdx.length - 1] >= Math.ceil(labelStep / 2)) {
    labelIdx.push(n - 1);
  }
  const labelSet = new Set(labelIdx);
  const ticks = leftScale.ticks.length ? leftScale.ticks : [0, 1];
  const rightTicks = rightScale && rightScale.ticks.length ? rightScale.ticks : [];

  const hoverIdx = hover != null && hover >= 0 && hover < n ? hover : null;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left - pad.left;
    const idx = n === 1 ? 0 : Math.round((mx / plotW) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, idx)));
  };

  return (
    <div ref={boxRef} style={{ position: 'relative', width: '100%' }}>
      <svg
        width={width}
        height={height}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        style={{ display: 'block', overflow: 'visible' }}
      >
        {/* 横向网格 + 左轴刻度 */}
        {ticks.map((t) => (
          <g key={`l${t}`}>
            <line
              x1={pad.left}
              x2={pad.left + plotW}
              y1={yOf(t, 'left')}
              y2={yOf(t, 'left')}
              stroke="#f0edf8"
              strokeWidth={1}
            />
            <text
              x={pad.left - 8}
              y={yOf(t, 'left')}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize={12}
              fill="#9ca3af"
            >
              {fmtTick(t)}
            </text>
          </g>
        ))}

        {/* 右轴刻度 */}
        {rightTicks.map((t) => (
          <text
            key={`r${t}`}
            x={pad.left + plotW + 8}
            y={yOf(t, 'right')}
            textAnchor="start"
            dominantBaseline="middle"
            fontSize={12}
            fill="#9ca3af"
          >
            {fmtTick(t)}
          </text>
        ))}

        {/* X 轴标签 */}
        {cats.map((c, i) =>
          labelSet.has(i) ? (
            <text
              key={`x${i}`}
              x={pad.left + xOf(i)}
              y={pad.top + plotH + 18}
              textAnchor="middle"
              fontSize={12}
              fill="#9ca3af"
            >
              {c}
            </text>
          ) : null
        )}

        {/* 折线 */}
        {live.map((s) => {
          const pts = (s.data || [])
            .map((v, i) => `${pad.left + xOf(i)},${yOf(v, s.axis)}`)
            .join(' ');
          return (
            <polyline
              key={s.key}
              points={pts}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          );
        })}

        {/* 数值标注：常显（点太密时按比例抽稀，避免糊成一片） */}
        {showLabels &&
          live.map((s) => {
            const every = Math.max(1, Math.ceil((n * live.length) / 110));
            return (s.data || []).map((v, i) =>
              i % every === 0 ? (
                <text
                  key={`lb${s.key}${i}`}
                  x={pad.left + xOf(i)}
                  y={Math.max(pad.top - 2, yOf(v, s.axis) - 8)}
                  textAnchor="middle"
                  fontSize={12}
                  fill={s.color}
                  opacity={0.9}
                >
                  {(Number(v) || 0).toLocaleString('zh-CN', { maximumFractionDigits: s.digits })}
                </text>
              ) : null
            );
          })}

        {/* 悬停：竖线 + 数据点 */}
        {hoverIdx != null ? (
          <g pointerEvents="none">
            <line
              x1={pad.left + xOf(hoverIdx)}
              x2={pad.left + xOf(hoverIdx)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="#c4b5fd"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
            {live.map((s) => (
              <circle
                key={`h${s.key}`}
                cx={pad.left + xOf(hoverIdx)}
                cy={yOf(s.data[hoverIdx], s.axis)}
                r={4}
                fill="#fff"
                stroke={s.color}
                strokeWidth={2}
              />
            ))}
          </g>
        ) : null}
      </svg>

      {hoverIdx != null ? (
        <div
          style={{
            position: 'absolute',
            left: Math.min(Math.max(pad.left + xOf(hoverIdx) + 12, 8), Math.max(8, width - 190)),
            top: pad.top,
            background: '#fff',
            border: '1px solid #ece9f6',
            borderRadius: 8,
            boxShadow: '0 6px 20px rgba(31,35,48,.12)',
            padding: '8px 12px',
            pointerEvents: 'none',
            minWidth: 150,
            fontSize: 13,
            zIndex: 5,
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{cats[hoverIdx]}</div>
          {live.map((s) => (
            <div key={s.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, lineHeight: 1.7 }}>
              <span style={{ color: '#6b7280' }}>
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
              </span>
              <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                {(Number(s.data[hoverIdx]) || 0).toLocaleString('zh-CN', {
                  maximumFractionDigits: s.digits,
                  minimumFractionDigits: 0,
                })}
                {s.unit ? ` ${s.unit}` : ''}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
