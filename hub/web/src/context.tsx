import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { message } from 'antd';
import { fetchHealth, fetchOverview, fetchShops, sendCommand } from '@/services/api';
import type { Health, OverviewData, Shop } from '@/types';

interface HubContextValue {
  shops: Shop[];
  overview: OverviewData | null;
  health: Health | null;
  loading: boolean;
  error: string;
  lastUpdated: number;
  selectedShopKey: string;
  setSelectedShopKey: (key: string) => void;
  selectedShop: Shop | null;
  scopedShops: Shop[];
  refresh: () => Promise<void>;
  runCommand: (input: {
    shopKey?: string;
    shopKeys?: string[];
    all?: boolean;
    type: string;
    payload?: any;
  }) => Promise<boolean>;
}

const HubContext = createContext<HubContextValue | null>(null);
const STORAGE_KEY = 'nomo-hub-selected-shop';

export function HubProvider({ children }: { children: React.ReactNode }) {
  const [shops, setShops] = useState<Shop[]>([]);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(0);
  const [selectedShopKey, setSelectedShopKeyState] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const setSelectedShopKey = useCallback((key: string) => {
    setSelectedShopKeyState(key || '');
    try {
      if (key) localStorage.setItem(STORAGE_KEY, key);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [ov, sh, he] = await Promise.all([
        fetchOverview(selectedShopKey || undefined),
        fetchShops(),
        fetchHealth(),
      ]);
      setOverview(ov);
      setShops(sh.shops || []);
      setHealth(he);
      setError('');
      setLastUpdated(Date.now());
    } catch (e: any) {
      setError(String((e && e.message) || e));
    } finally {
      setLoading(false);
    }
  }, [selectedShopKey]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    if (selectedShopKey && shops.length && !shops.some((s) => s.shop_key === selectedShopKey)) {
      // 店铺可能被清理或尚未上报，先保留选择，不清空，避免刷新后丢失
    }
  }, [shops, selectedShopKey]);

  const selectedShop = useMemo(
    () => shops.find((s) => s.shop_key === selectedShopKey) || null,
    [shops, selectedShopKey]
  );
  const scopedShops = useMemo(
    () => (selectedShopKey ? shops.filter((s) => s.shop_key === selectedShopKey) : shops),
    [shops, selectedShopKey]
  );

  const runCommand = useCallback(
    async (input: {
      shopKey?: string;
      shopKeys?: string[];
      all?: boolean;
      type: string;
      payload?: any;
    }) => {
      try {
        const res = await sendCommand(input);
        const n = res.created ? res.created.length : 0;
        if (!n) {
          message.warning('没有可接收指令的店铺，请确认插件已上报');
          return false;
        }
        message.success(`指令已加入队列（${n} 个店铺），插件将在 1 分钟内执行`);
        setTimeout(() => refresh(), 2500);
        return true;
      } catch (e: any) {
        message.error(`发送指令失败：${(e && e.message) || e}`);
        return false;
      }
    },
    [refresh]
  );

  const value: HubContextValue = {
    shops,
    overview,
    health,
    loading,
    error,
    lastUpdated,
    selectedShopKey,
    setSelectedShopKey,
    selectedShop,
    scopedShops,
    refresh,
    runCommand,
  };

  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}

export function useHub(): HubContextValue {
  const ctx = useContext(HubContext);
  if (!ctx) throw new Error('useHub must be used within HubProvider');
  return ctx;
}
