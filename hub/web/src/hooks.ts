import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeHubEvents } from '@/services/live';

export function usePoll<T>(
  fetcher: () => Promise<T>,
  deps: any[],
  intervalMs = 10000,
  enabled = true,
  /** 只响应对应类型的 SSE 事件；不传则所有事件都刷新 */
  reasons?: string[]
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [updatedAt, setUpdatedAt] = useState<number>(0);
  const timerRef = useRef<any>(null);
  const aliveRef = useRef(true);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const reasonsRef = useRef(reasons);
  reasonsRef.current = reasons;

  const load = useCallback(
    async (silent = false) => {
      if (!enabled) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetcherRef.current();
        if (!aliveRef.current) return;
        setData(res);
        setError('');
        setUpdatedAt(Date.now());
      } catch (e: any) {
        if (!aliveRef.current) return;
        setError(String((e && e.message) || e));
      } finally {
        if (aliveRef.current) setLoading(false);
      }
    },
    [enabled]
  );

  useEffect(() => {
    aliveRef.current = true;
    load(false);
    if (intervalMs > 0) {
      timerRef.current = setInterval(() => load(true), intervalMs);
    }
    const unsubscribe = subscribeHubEvents((evt) => {
      const wanted = reasonsRef.current;
      if (wanted && wanted.length) {
        const got = (evt && (evt.reasons && evt.reasons.length ? evt.reasons : [evt.reason])) || [];
        if (!got.some((r) => wanted.includes(r))) return;
      }
      load(true);
    });
    return () => {
      aliveRef.current = false;
      unsubscribe();
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, intervalMs, ...deps]);

  return { data, loading, error, updatedAt, refresh: () => load(true), reload: () => load(false) };
}
