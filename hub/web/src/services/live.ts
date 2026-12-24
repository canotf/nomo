import type { NewOrderTip } from '@/types';

export interface HubEventNotice {
  reason: string;
  reasons: string[];
  at: number;
}

const listeners = new Set<(evt: HubEventNotice) => void>();
const tipListeners = new Set<(tip: NewOrderTip) => void>();
let source: EventSource | null = null;
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
let pendingReasons = new Set<string>();
let pendingAt = 0;

// 插件一轮上报/指令状态变化常连续触发多次广播，合并成一次前端刷新
const COALESCE_MS = 400;

function scheduleNotify(reason: string, at: number) {
  if (reason) pendingReasons.add(reason);
  pendingAt = at || Date.now();
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    const reasons = [...pendingReasons];
    pendingReasons = new Set();
    const evt: HubEventNotice = {
      reason: reasons.includes('commands') ? 'commands' : reasons[0] || '',
      reasons,
      at: pendingAt,
    };
    listeners.forEach((fn) => {
      try {
        fn(evt);
      } catch {
        /* ignore */
      }
    });
  }, COALESCE_MS);
}

function ensureSource() {
  if (source || typeof EventSource === 'undefined') return;
  source = new EventSource('/api/stream');
  source.addEventListener('update', (ev: any) => {
    let reason = '';
    let at = Date.now();
    try {
      const data = JSON.parse(ev.data || '{}');
      reason = data.reason || '';
      at = Number(data.at) || at;
    } catch {
      /* ignore */
    }
    scheduleNotify(reason, at);
  });
  source.addEventListener('new-order-tip', (ev: any) => {
    let tip: NewOrderTip | null = null;
    try {
      tip = JSON.parse(ev.data || '{}');
    } catch {
      tip = null;
    }
    if (!tip) return;
    tipListeners.forEach((fn) => {
      try {
        fn(tip);
      } catch {
        /* ignore */
      }
    });
  });
}

export function subscribeHubEvents(fn: (evt: HubEventNotice) => void): () => void {
  listeners.add(fn);
  ensureSource();
  return () => {
    listeners.delete(fn);
  };
}

export function subscribeNewOrderTips(fn: (tip: NewOrderTip) => void): () => void {
  tipListeners.add(fn);
  ensureSource();
  return () => {
    tipListeners.delete(fn);
  };
}
