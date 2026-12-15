import React, { useMemo, useState } from 'react';
import { Button, Space, Tag, Tooltip, Typography, Segmented } from 'antd';
import { DollarOutlined, ExportOutlined, ReloadOutlined, RiseOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { PageContainer, ProCard, ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { fetchTrends } from '@/services/api';
import { usePoll } from '@/hooks';
import { apiErrorHint, fmtMoney, fmtNum, shopAds, shopWallet, timeAgo } from '@/utils';
import { EmptyBlock, KpiGrid, ShopCell, StatCard, TrendChart } from '@/components/common';

const { Text } = Typography;

export default function Ads() {
  const { scopedShops, selectedShopKey, runCommand } = useHub();
  const [range, setRange] = useState<'24h' | '7d'>('24h');

  const rows = useMemo(
    () =>
      scopedShops.map((s) => {
        const ads = shopAds(s);
        return {
          shop: s,
          ads,
          wallet: shopWallet(s),
          error: ads && (ads as any).error ? String((ads as any).error) : '',
          ts: s.metrics?.['ads.cost']?.ts || s.snapshots?.['dashboard.snapshot']?.ts || 0,
        };
      }),
    [scopedShops]
  );

  const valid = rows.filter((r) => r.ads && !r.error);
  const sum = (k: string) => valid.reduce((acc, r) => acc + (Number((r.ads as any)[k]) || 0), 0);
  const cost = sum('cost');
  const revenue = sum('revenue');
  const orders = sum('orders');
  const roas = cost > 0 ? revenue / cost : null;
  const cpo = orders > 0 ? cost / orders : null;
  const lastSync = Math.max(0, ...rows.map((r) => r.ts));

  const from = Date.now() - (range === '24h' ? 24 * 3600 * 1000 : 7 * 24 * 3600 * 1000);
  const trends = usePoll(
    () =>
      fetchTrends({
        names: ['ads.cost', 'ads.revenue'],
        shopKey: selectedShopKey || undefined,
        from,
        to: Date.now(),
        bucketMs: range === '24h' ? 30 * 60 * 1000 : 60 * 60 * 1000,
      }),
    [range, selectedShopKey],
    30000
  );
  const series = useMemo(() => {
    const s = trends.data?.series || {};
    return [
      { name: '广告花费', color: '#7c3aed', points: s['ads.cost'] || [] },
      { name: '广告收入', color: '#16a34a', points: s['ads.revenue'] || [] },
    ];
  }, [trends.data]);

  const refreshScope = () => {
    if (selectedShopKey) runCommand({ shopKey: selectedShopKey, type: 'refresh' });
    else if (scopedShops.length) runCommand({ shopKeys: scopedShops.map((s) => s.shop_key), type: 'refresh' });
  };

  const columns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 230,
      render: (_: any, r: any) => <ShopCell shop={r.shop} />,
    },
    {
      title: '花费 (USD)',
      key: 'cost',
      width: 120,
      align: 'right',
      sorter: (a: any, b: any) => Number(a.ads?.cost || 0) - Number(b.ads?.cost || 0),
      render: (_: any, r: any) => (r.ads && !r.error ? <Text strong>{fmtMoney(r.ads.cost)}</Text> : <Text type="secondary">—</Text>),
    },
    {
      title: '订单',
      key: 'orders',
      width: 90,
      align: 'right',
      render: (_: any, r: any) => (r.ads && !r.error ? fmtNum(r.ads.orders) : <Text type="secondary">—</Text>),
    },
    {
      title: '收入',
      key: 'revenue',
      width: 110,
      align: 'right',
      render: (_: any, r: any) => (r.ads && !r.error ? fmtNum(r.ads.revenue) : <Text type="secondary">—</Text>),
    },
    {
      title: 'ROI',
      key: 'roi',
      width: 90,
      align: 'right',
      sorter: (a: any, b: any) => Number(a.ads?.roi || 0) - Number(b.ads?.roi || 0),
      render: (_: any, r: any) => {
        if (!r.ads || r.error) return <Text type="secondary">—</Text>;
        const roi = Number(r.ads.roi) || 0;
        return <Tag color={roi >= 2 ? 'green' : roi >= 1 ? 'orange' : 'red'}>{fmtNum(roi)}</Tag>;
      },
    },
    {
      title: 'CPO',
      key: 'cpo',
      width: 90,
      align: 'right',
      render: (_: any, r: any) => (r.ads && !r.error ? fmtNum(r.ads.cpo) : <Text type="secondary">—</Text>),
    },
    {
      title: '广告余额',
      key: 'wallet',
      width: 120,
      align: 'right',
      render: (_: any, r: any) => (r.wallet ? <Text strong>{r.wallet}</Text> : <Text type="secondary">未读取</Text>),
    },
    {
      title: '状态',
      key: 'status',
      width: 190,
      render: (_: any, r: any) => {
        if (r.error) {
          return (
            <Tooltip title={apiErrorHint(r.error)}>
              <Tag>未读取 · {r.error}</Tag>
            </Tooltip>
          );
        }
        if (!r.ads) return <Tag>未上报</Tag>;
        return <Text type="secondary">{timeAgo(r.ts)} 更新</Text>;
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 130,
      render: (_: any, r: any) => (
        <Button
          type="link"
          size="small"
          icon={<ExportOutlined />}
          onClick={() =>
            runCommand({
              shopKey: r.shop.shop_key,
              type: 'open-url',
              payload: { url: 'https://ads.tiktok.com/i18n/dashboard' },
            })
          }
        >
          打开广告后台
        </Button>
      ),
    },
  ];

  return (
    <PageContainer
      title="广告投放"
      subTitle="汇总各店铺 GMV Max 今日花费 / 订单 / 收入 / ROI 与广告余额"
      extra={<Button icon={<ReloadOutlined />} onClick={refreshScope} disabled={!scopedShops.length}>刷新广告数据</Button>}
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="今日广告花费" value={fmtMoney(cost)} suffix="USD" icon={<ThunderboltOutlined />} accent="#7c3aed" footer={`${valid.length} / ${rows.length} 家店铺有数据`} />
          <StatCard title="广告收入" value={fmtNum(revenue)} icon={<DollarOutlined />} accent="#16a34a" footer={`${fmtNum(orders)} 单成交`} />
          <StatCard title="综合 ROI" value={roas == null ? '—' : fmtNum(roas)} icon={<RiseOutlined />} accent={roas != null && roas >= 2 ? '#16a34a' : '#faad14'} footer={`CPO ${cpo == null ? '—' : fmtNum(cpo)} USD`} />
          <StatCard title="最近同步" value={lastSync ? timeAgo(lastSync) : '—'} footer="数据来自扩展的 10 分钟快照" />
        </KpiGrid>

        <ProCard
          bordered
          title="花费与收入趋势"
          extra={
            <Segmented
              size="small"
              value={range}
              onChange={(v) => setRange(v as any)}
              options={[
                { label: '24 小时', value: '24h' },
                { label: '7 天', value: '7d' },
              ]}
            />
          }
        >
          <TrendChart series={series} height={260} formatValue={(v) => `$${fmtNum(v)}`} />
        </ProCard>

        <ProCard bordered title="店铺广告对比" bodyStyle={{ padding: 0 }}>
          <ProTable
            rowKey={(r: any) => r.shop.shop_key}
            columns={columns}
            dataSource={rows}
            search={false}
            options={false}
            pagination={false}
            scroll={{ x: 1120 }}
            locale={{
              emptyText: <EmptyBlock title="暂无广告数据" description="请在店铺浏览器中打开一次卖家后台或广告后台，扩展会自动拉取 GMV Max 数据" />,
            }}
          />
        </ProCard>
      </Space>
    </PageContainer>
  );
}
