import React, { useEffect, useRef } from 'react';
import { notification } from 'antd';
import { ShoppingCartOutlined } from '@ant-design/icons';
import { fetchNewOrderTips } from '@/services/api';
import { subscribeNewOrderTips } from '@/services/live';
import type { NewOrderTip } from '@/types';

const MAX_VISIBLE = 5;
const SEQ_KEY = 'nomo:new-order-tip-seq';
const BOOT_KEY = 'nomo:new-order-tip-boot';
// 轮询补漏时只弹最近 10 分钟内的未读提醒，更早的不再打扰
const MISS_WINDOW_MS = 10 * 60 * 1000;
const POLL_MS = 15000;

function formatTipTime(tip: NewOrderTip): string {
  if (tip.gmtCreate) return tip.gmtCreate;
  const t = Number(tip.at) || 0;
  if (!t) return '—';
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export default function NewOrderNotifier() {
  const [api, contextHolder] = notification.useNotification({
    placement: 'topRight',
    top: 56,
    maxCount: MAX_VISIBLE,
  });
  const apiRef = useRef(api);
  apiRef.current = api;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const activeKeys: string[] = [];
    const seen = new Set<string>();
    let lastSeq: number | null = null;
    let bootId = '';

    try {
      const raw = window.sessionStorage.getItem(SEQ_KEY);
      if (raw != null && raw !== '') {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0) lastSeq = n;
      }
      bootId = window.sessionStorage.getItem(BOOT_KEY) || '';
    } catch {
      /* ignore */
    }

    const persist = () => {
      try {
        if (lastSeq != null) window.sessionStorage.setItem(SEQ_KEY, String(lastSeq));
        if (bootId) window.sessionStorage.setItem(BOOT_KEY, bootId);
      } catch {
        /* ignore */
      }
    };

    const openTip = (tip: NewOrderTip) => {
      const id = String(tip.id || `${tip.seq}-${tip.orderSn}`);
      const dedupKey = `id:${id}`;
      if (seen.has(dedupKey)) return;
      seen.add(dedupKey);
      const key = `new-order-tip-${tip.seq || id}`;
      // 先进先出：超过 5 条时先销毁最旧的一条
      while (activeKeys.length >= MAX_VISIBLE) {
        const oldest = activeKeys.shift();
        if (oldest) apiRef.current.destroy(oldest);
      }
      activeKeys.push(key);
      apiRef.current.open({
        key,
        duration: 0,
        placement: 'topRight',
        icon: <ShoppingCartOutlined style={{ color: '#7c3aed', fontSize: 18 }} />,
        message: <span style={{ fontSize: 14, fontWeight: 600 }}>新订单提醒</span>,
        description: (
          <div style={{ fontSize: 13, lineHeight: '20px' }}>
            <div>
              店铺：<span style={{ fontWeight: 600 }}>{tip.shopName || '未知店铺'}</span>
            </div>
            <div>订单号：{tip.orderSn || '—'}</div>
            <div>时间：{formatTipTime(tip)}</div>
          </div>
        ),
        onClose: () => {
          const idx = activeKeys.indexOf(key);
          if (idx >= 0) activeKeys.splice(idx, 1);
        },
      });
    };

    const acceptPolledTips = (tips: NewOrderTip[] | undefined) => {
      const now = Date.now();
      for (const tip of tips || []) {
        if (tip.seq && lastSeq != null && tip.seq <= lastSeq) continue;
        const at = Number(tip.at) || 0;
        if (at && now - at > MISS_WINDOW_MS) continue;
        openTip(tip);
      }
    };

    const sync = async () => {
      if (cancelled) return;
      try {
        let since = lastSeq;
        let r = await fetchNewOrderTips(since == null ? undefined : since);
        if (cancelled || !r) return;

        const bootChanged = !!(bootId && r.bootId && r.bootId !== bootId);
        const seqRegressed = since != null && typeof r.seq === 'number' && r.seq < since;
        if (bootId && r.bootId) bootId = r.bootId;
        else if (!bootId && r.bootId) bootId = r.bootId;

        if (bootChanged || seqRegressed) {
          // 中台重启过（序号从头开始）：从头补拉最近 10 分钟内的新提醒
          lastSeq = 0;
          since = 0;
          r = await fetchNewOrderTips(0);
          if (cancelled || !r) return;
        }

        if (since != null) acceptPolledTips(r.tips);

        if (typeof r.seq === 'number' && Number.isFinite(r.seq)) {
          if (lastSeq == null || bootChanged || seqRegressed) lastSeq = r.seq;
          else lastSeq = Math.max(lastSeq, r.seq);
        }
        persist();
      } catch {
        /* 下一轮再试 */
      }
    };

    const unsubscribe = subscribeNewOrderTips((tip) => {
      if (cancelled || !tip) return;
      if (typeof tip.seq === 'number' && tip.seq > 0) {
        if (lastSeq != null && tip.seq <= lastSeq) return;
        openTip(tip);
        lastSeq = Math.max(lastSeq ?? 0, tip.seq);
        persist();
      } else {
        openTip(tip);
      }
    });

    sync();
    timer = setInterval(() => {
      sync();
    }, POLL_MS);

    return () => {
      cancelled = true;
      unsubscribe();
      if (timer) clearInterval(timer);
    };
  }, []);

  return contextHolder;
}
