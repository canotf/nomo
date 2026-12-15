import React, { useMemo } from 'react';
import { Button, Space, Tag, Typography } from 'antd';
import { ExportOutlined, ReloadOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { PageContainer, ProCard, ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { shopDashboard, timeAgo } from '@/utils';
import { Countdown, EmptyBlock, KpiGrid, ShopCell, StatCard } from '@/components/common';

const { Text } = Typography;

export default function Seckill() {
  const { scopedShops, selectedShopKey, runCommand } = useHub();

  const rows = useMemo(() => {
    const out: any[] = [];
    for (const shop of scopedShops) {
      const dash = shopDashboard(shop);
      const sk = dash && dash.seckill;
      if (!sk || !sk.ok) continue;
      const snapTs = shop.snapshots?.['dashboard.snapshot']?.ts || 0;
      (sk.items || []).forEach((it: any, i: number) => {
        const rawEnd = Number(it.end) || 0;
        const endMs = rawEnd > 1e12 ? rawEnd : rawEnd * 1000;
        out.push({
          key: `${shop.shop_key}:${it.id || i}`,
          shop,
          id: it.id,
          name: it.name || it.id || '未命名活动',
          endMs,
          ts: snapTs,
        });
      });
    }
    return out.sort((a, b) => a.endMs - b.endMs);
  }, [scopedShops]);

  const active = rows.filter((r) => r.endMs > Date.now());
  const soon = active.filter((r) => r.endMs - Date.now() <= 24 * 3600 * 1000);
  const lastSync = Math.max(0, ...scopedShops.map((s) => s.snapshots?.['dashboard.snapshot']?.ts || 0));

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
      title: '活动名称',
      dataIndex: 'name',
      key: 'name',
      render: (_: any, r: any) => <Text strong>{r.name}</Text>,
    },
    {
      title: '活动 ID',
      dataIndex: 'id',
      key: 'id',
      width: 180,
      render: (_: any, r: any) => <Text type="secondary" code>{r.id || '—'}</Text>,
    },
    {
      title: '结束时间',
      dataIndex: 'endMs',
      key: 'end',
      width: 170,
      render: (_: any, r: any) => (r.endMs ? new Date(r.endMs).toLocaleString('zh-CN', { hour12: false }) : '—'),
    },
    {
      title: '倒计时',
      key: 'countdown',
      width: 170,
      render: (_: any, r: any) => <Countdown endMs={r.endMs} />,
    },
    {
      title: '状态',
      key: 'status',
      width: 110,
      render: (_: any, r: any) => {
        const left = r.endMs - Date.now();
        if (left <= 0) return <Tag>已结束</Tag>;
        if (left <= 24 * 3600 * 1000) return <Tag color="red">24h 内结束</Tag>;
        return <Tag color="green">进行中</Tag>;
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 140,
      render: (_: any, r: any) => (
        <Button
          type="link"
          size="small"
          icon={<ExportOutlined />}
          onClick={() =>
            runCommand({
              shopKey: r.shop.shop_key,
              type: 'open-url',
              payload: { url: 'https://seller.tiktokshopglobalselling.com/promotion/flash-sale' },
            })
          }
        >
          打开秒杀页
        </Button>
      ),
    },
  ];

  return (
    <PageContainer
      title="秒杀活动"
      subTitle="查看各店铺进行中的闪购活动与实时倒计时，24 小时内结束会重点标红"
      extra={<Button icon={<ReloadOutlined />} onClick={refreshScope} disabled={!scopedShops.length}>刷新秒杀活动</Button>}
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="进行中活动" value={active.length} suffix="个" icon={<ThunderboltOutlined />} accent="#7c3aed" />
          <StatCard title="24 小时内结束" value={soon.length} suffix="个" accent="#ff4d4f" footer="建议提前检查库存与价格" />
          <StatCard title="覆盖店铺" value={new Set(active.map((r) => r.shop.shop_key)).size} suffix={`/ ${scopedShops.length} 家`} accent="#faad14" />
          <StatCard title="最近同步" value={lastSync ? timeAgo(lastSync) : '—'} />
        </KpiGrid>

        <ProCard bordered bodyStyle={{ padding: 0 }}>
          <ProTable
            rowKey="key"
            columns={columns}
            dataSource={rows}
            search={false}
            options={false}
            pagination={false}
            scroll={{ x: 1100 }}
            locale={{
              emptyText: <EmptyBlock title="暂无秒杀活动" description="扩展会在每次看板快照中同步进行中的闪购活动" />,
            }}
          />
        </ProCard>
      </Space>
    </PageContainer>
  );
}
