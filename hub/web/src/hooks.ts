import { useCallback, useEffect, useRef, useState } from 'react';

export function usePoll<T>(
  fetcher: () => Promise<T>,
  deps: any[],
  intervalMs = 10000,
  enabled = true
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [updatedAt, setUpdatedAt] = useState<number>(0);
  const timerRef = useRef<any>(null);
  const aliveRef = useRef(true);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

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
    return () => {
      aliveRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, intervalMs, ...deps]);

  return { data, loading, error, updatedAt, refresh: () => load(true), reload: () => load(false) };
}
