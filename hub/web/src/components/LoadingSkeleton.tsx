import React, { useEffect, useState } from 'react';
import { Typography } from 'antd';

const { Text } = Typography;

export type SkeletonVariant = 'inline' | 'cards' | 'chart' | 'table' | 'block';

function Bar({ width, height = 12, radius }: { width: number | string; height?: number; radius?: number }) {
  return (
    <div
      className="nomo-skel"
      style={{ width, height, borderRadius: radius ?? Math.min(6, height / 2), flexShrink: 0 }}
    />
  );
}

/** 5 张指标卡的占位：标题 / 数值 / 环比 */
function CardsSkeleton() {
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          style={{ flex: '1 1 180px', minWidth: 150, border: '1px solid #ece9f6', borderRadius: 4, padding: 16 }}
        >
          <Bar width="55%" height={12} />
          <div style={{ height: 16 }} />
          <Bar width="72%" height={22} />
          <div style={{ height: 12 }} />
          <Bar width="45%" height={11} />
        </div>
      ))}
    </div>
  );
}

/** 图表区的占位：图例 + 一排高低不等的柱 */
function ChartSkeleton({ height = 230 }: { height?: number }) {
  const barCount = 14;
  return (
    <div
      style={{
        height,
        border: '1px solid #f0edf8',
        borderRadius: 8,
        padding: '12px 16px 16px',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', gap: 18, marginBottom: 14 }}>
        <Bar width={86} height={11} />
        <Bar width={86} height={11} />
        <Bar width={64} height={11} />
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: height - 74 }}>
        {Array.from({ length: barCount }).map((_, i) => (
          <Bar key={i} width={22} height={18 + ((i * 53) % Math.max(30, height - 130))} radius={4} />
        ))}
      </div>
    </div>
  );
}

/** 表格的占位：表头条 + 若干行（每行几段不等宽） */
function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div style={{ border: '1px solid #f0edf8', borderRadius: 8, overflow: 'hidden' }}>
      <div
        style={{
          display: 'flex',
          gap: 16,
          padding: '12px 16px',
          background: '#faf9ff',
          borderBottom: '1px solid #f0edf8',
        }}
      >
        {[110, 190, 90, 90, 110, 110, 90].map((w, i) => (
          <Bar key={i} width={w} height={11} />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          style={{
            display: 'flex',
            gap: 16,
            alignItems: 'center',
            padding: '14px 16px',
            borderBottom: r === rows - 1 ? 'none' : '1px solid #f5f2fb',
          }}
        >
          {[110, 190, 90, 90, 110, 110, 90].map((w, i) => (
            <Bar key={i} width={Math.round(w * (0.55 + ((r * 7 + i * 13) % 45) / 100))} height={13} />
          ))}
        </div>
      ))}
    </div>
  );
}

function BlockSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <Bar key={i} width={`${88 - i * 12}%`} height={14} />
      ))}
    </div>
  );
}

function LoadingIndicator() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = window.setInterval(() => setElapsed(Date.now() - t0), 1000);
    return () => window.clearInterval(id);
  }, []);
  const text =
    elapsed >= 20000
      ? '您的网络状态不佳，结果请求可能延迟，正在努力加载中'
      : elapsed >= 5000
        ? '正在努力加载中'
        : '';
  return (
    <div className="nomo-loading-pill" role="status" aria-live="polite">
      <div className="nomo-skel" style={{ width: 128, height: 14 }} />
      <div className="nomo-skel" style={{ width: 84, height: 10 }} />
      {text ? (
        <Text type="secondary" style={{ fontSize: 14 }}>
          {text}
        </Text>
      ) : null}
    </div>
  );
}

/** 覆盖在对应图表/表格上方的半透明加载遮罩，刷新时保留底下原有数据可见 */
export function LoadingOverlay({
  loading,
  children,
  style,
}: {
  loading: boolean;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div style={{ position: 'relative', ...style }}>
      {children ? (
        <div style={{ pointerEvents: loading ? 'none' : undefined }}>{children}</div>
      ) : null}
      {loading ? (
        <div className="nomo-loading-overlay">
          <LoadingIndicator />
        </div>
      ) : null}
    </div>
  );
}

/**
 * 骨架屏加载占位：
 *   0 ~ 5 秒   只有骨架
 *   5 ~ 20 秒  骨架 +「正在努力加载中」
 *   20 秒以上   骨架 +「您的网络状态不佳，结果请求可能延迟，正在努力加载中」
 */
export default function LoadingSkeleton({
  loading,
  variant = 'block',
  variants,
  height = 230,
  rows = 5,
  style,
}: {
  loading: boolean;
  variant?: SkeletonVariant;
  variants?: SkeletonVariant[];
  height?: number;
  rows?: number;
  style?: React.CSSProperties;
}) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!loading) {
      setElapsed(0);
      return;
    }
    const t0 = Date.now();
    const id = window.setInterval(() => setElapsed(Date.now() - t0), 1000);
    return () => window.clearInterval(id);
  }, [loading]);

  if (!loading) return null;

  const text =
    elapsed >= 20000
      ? '您的网络状态不佳，结果请求可能延迟，正在努力加载中'
      : elapsed >= 5000
        ? '正在努力加载中'
        : '';

  const list = variants && variants.length ? variants : [variant];

  return (
    <div style={{ width: '100%', ...style }}>
      {list.map((v, i) => (
        <div key={`${v}${i}`} style={i ? { marginTop: 12 } : undefined}>
          {v === 'inline' ? (
            <Bar width={128} height={14} />
          ) : v === 'cards' ? (
            <CardsSkeleton />
          ) : v === 'chart' ? (
            <ChartSkeleton height={height} />
          ) : v === 'table' ? (
            <TableSkeleton rows={rows} />
          ) : (
            <BlockSkeleton rows={rows} />
          )}
        </div>
      ))}
      {text ? (
        <div style={{ textAlign: 'center', marginTop: 12 }}>
          <Text type="secondary" style={{ fontSize: 14 }}>
            {text}
          </Text>
        </div>
      ) : null}
    </div>
  );
}
