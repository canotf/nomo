import React, { useLayoutEffect, useRef, useState } from 'react';
import { Empty, Typography } from 'antd';

const { Text } = Typography;

export interface ComboBar {
  key: string;
  label: string;
  color: string;
  data: number[];
}

export interface ComboLine {
  key: string;
  label: string;
  color: string;
  data: number[];
  axis?: 'left' | 'right';
}

const PAD = { top: 22, right: 16, bottom: 30, left: 58 };
const AXIS_W = 54;

function niceScale(max: number, count = 4): { max: number; ticks: number[] } {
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
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

/**
 * 组合图：柱状（可堆叠）+ 折线
 * - 柱子按 series 顺序自下而上堆叠
 * - 折线可挂左轴或右轴（累计值跟每桶值差一个量级时用右轴）
 * - 数值常显在柱顶 / 线上，点太密时按比例抽稀
 */
export default function ComboChart({
  categories,
  bars,
  lines = [],
  height = 240,
  formatValue = (v: number) => String(v),
  emptyText = '暂无趋势数据',
  showLabels = true,
}: {
  categories: string[];
  bars: ComboBar[];
  lines?: ComboLine[];
  height?: number;
  formatValue?: (v: number) => string;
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
  const barSeries = (bars || []).filter((s) => (s.data || []).length > 0);
  const lineSeries = (lines || []).filter((s) => (s.data || []).length > 0);
  if (!cats.length || (!barSeries.length && !lineSeries.length)) {
    return (
      <div ref={boxRef} style={{ minHeight: 120 }}>
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<Text type="secondary">{emptyText}</Text>} />
      </div>
    );
  }

  const hasRight = lineSeries.some((s) => s.axis === 'right');
  const pad = { ...PAD, right: hasRight ? AXIS_W : PAD.right };
  const plotW = Math.max(60, width - pad.left - pad.right);
  const plotH = Math.max(80, height - pad.top - pad.bottom);
  const n = cats.length;

  const totals = cats.map((_, i) => barSeries.reduce((sum, s) => sum + (Number(s.data[i]) || 0), 0));
  const leftMax = Math.max(
    ...totals,
    ...lineSeries.filter((s) => s.axis !== 'right').flatMap((s) => (s.data || []).map((v) => Number(v) || 0)),
    0
  );
  const rightMax = hasRight
    ? Math.max(...lineSeries.filter((s) => s.axis === 'right').flatMap((s) => (s.data || []).map((v) => Number(v) || 0)), 0)
    : 1;
  const leftScale = niceScale(leftMax);
  const rightScale = hasRight ? niceScale(rightMax) : null;

  const band = plotW / n;
  const barW = Math.max(2, Math.min(26, band * 0.62));
  const xOf = (i: number) => pad.left + band * (i + 0.5);
  const yOf = (v: number, axis: 'left' | 'right') => {
    const max = axis === 'right' ? (rightScale ? rightScale.max : 1) : leftScale.max;
    const ratio = max > 0 ? Math.min(1, Math.max(0, (Number(v) || 0) / max)) : 0;
    return pad.top + (1 - ratio) * plotH;
  };

  const labelEvery = Math.max(1, Math.ceil(n / 20));
  const xLabelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 78))));

  return (
    <div ref={boxRef} style={{ position: 'relative', width: '100%' }}>
      {/* 图例 */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
        {barSeries.map((s) => (
          <span key={s.key} style={{ fontSize: 13, color: '#4b5563' }}>
            <span
              style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: s.color, marginRight: 6 }}
            />
            {s.label}
          </span>
        ))}
        {lineSeries.map((s) => (
          <span key={s.key} style={{ fontSize: 13, color: '#4b5563' }}>
            <span
              style={{ display: 'inline-block', width: 14, height: 2, borderRadius: 1, background: s.color, marginRight: 6 }}
            />
            {s.label}
          </span>
        ))}
      </div>
      <svg
        width={width}
        height={height}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const idx = Math.min(n - 1, Math.max(0, Math.floor((e.clientX - rect.left - pad.left) / band)));
          setHover(idx);
        }}
        onMouseLeave={() => setHover(null)}
        style={{ display: 'block', overflow: 'visible' }}
      >
        {/* 网格 + 左轴 */}
        {leftScale.ticks.map((t) => (
          <g key={`l${t}`}>
            <line x1={pad.left} x2={pad.left + plotW} y1={yOf(t, 'left')} y2={yOf(t, 'left')} stroke="#f0edf8" strokeWidth={1} />
            <text x={pad.left - 8} y={yOf(t, 'left')} textAnchor="end" dominantBaseline="middle" fontSize={12} fill="#9ca3af">
              {fmtTick(t)}
            </text>
          </g>
        ))}
        {/* 右轴 */}
        {rightScale
          ? rightScale.ticks.map((t) => (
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
            ))
          : null}

        {/* X 轴 */}
        {cats.map((c, i) =>
          i % xLabelEvery === 0 ? (
            <text key={`x${i}`} x={xOf(i)} y={pad.top + plotH + 18} textAnchor="middle" fontSize={12} fill="#9ca3af">
              {c}
            </text>
          ) : null
        )}

        {/* 柱（堆叠） */}
        {cats.map((_, i) => {
          let acc = 0;
          return (
            <g key={`b${i}`} opacity={hover == null || hover === i ? 1 : 0.55}>
              {barSeries.map((s) => {
                const v = Number(s.data[i]) || 0;
                if (v <= 0) return null;
                const y1 = yOf(acc + v, 'left');
                const y0 = yOf(acc, 'left');
                acc += v;
                return (
                  <rect key={s.key} x={xOf(i) - barW / 2} y={y1} width={barW} height={Math.max(1, y0 - y1)} fill={s.color} rx={2} />
                );
              })}
            </g>
          );
        })}

        {/* 折线 */}
        {lineSeries.map((s) => (
          <polyline
            key={s.key}
            points={(s.data || []).map((v, i) => `${xOf(i)},${yOf(v, s.axis || 'left')}`).join(' ')}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}

        {/* 数值标注：柱顶合计 + 折线 */}
        {showLabels &&
          cats.map((_, i) =>
            i % labelEvery === 0 ? (
              <text
                key={`lt${i}`}
                x={xOf(i)}
                y={Math.max(pad.top - 2, yOf(totals[i], 'left') - 7)}
                textAnchor="middle"
                fontSize={11}
                fill="#4b5563"
                opacity={0.85}
              >
                {formatValue(Number(totals[i].toFixed(2)))}
              </text>
            ) : null
          )}
        {showLabels &&
          lineSeries.map((s) =>
            (s.data || []).map((v, i) =>
              i % labelEvery === 0 ? (
                <text
                  key={`ll${s.key}${i}`}
                  x={xOf(i)}
                  y={Math.max(pad.top - 2, yOf(v, s.axis || 'left') - 8)}
                  textAnchor="middle"
                  fontSize={11}
                  fill={s.color}
                >
                  {formatValue(Number((Number(v) || 0).toFixed(2)))}
                </text>
              ) : null
            )
          )}

        {/* 悬停 */}
        {hover != null ? (
          <line
            x1={xOf(hover)}
            x2={xOf(hover)}
            y1={pad.top}
            y2={pad.top + plotH}
            stroke="#c4b5fd"
            strokeWidth={1}
            strokeDasharray="4 4"
            pointerEvents="none"
          />
        ) : null}
      </svg>

      {hover != null ? (
        <div
          style={{
            position: 'absolute',
            left: Math.min(Math.max(xOf(hover) + 12, 8), Math.max(8, width - 210)),
            top: pad.top,
            background: '#fff',
            border: '1px solid #ece9f6',
            borderRadius: 8,
            boxShadow: '0 6px 20px rgba(31,35,48,.12)',
            padding: '8px 12px',
            pointerEvents: 'none',
            minWidth: 160,
            fontSize: 13,
            zIndex: 5,
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{cats[hover]}</div>
          {barSeries.map((s) => (
            <div key={s.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, lineHeight: 1.7 }}>
              <span style={{ color: '#6b7280' }}>
                <span
                  style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: s.color, marginRight: 6 }}
                />
                {s.label}
              </span>
              <span style={{ fontWeight: 600 }}>{formatValue(Number(s.data[hover]) || 0)}</span>
            </div>
          ))}
          {lineSeries.map((s) => (
            <div key={s.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, lineHeight: 1.7 }}>
              <span style={{ color: '#6b7280' }}>
                <span
                  style={{ display: 'inline-block', width: 8, height: 2, borderRadius: 1, background: s.color, marginRight: 6 }}
                />
                {s.label}
              </span>
              <span style={{ fontWeight: 600 }}>{formatValue(Number(s.data[hover]) || 0)}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
