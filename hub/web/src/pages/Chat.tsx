import React, { useMemo } from 'react';
import { Button, Space, Tag, Typography } from 'antd';
import { ExportOutlined, MessageOutlined, ReloadOutlined } from '@ant-design/icons';
import { PageContainer, ProCard, ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { timeAgo, shopName, shopChat } from '@/utils';
import { EmptyBlock, KpiGrid, MetricNum, ShopCell, StatCard } from '@/components/common';

const { Text } = Typography;

export default function Chat() {
  const { scopedShops, selectedShopKey, runCommand } = useHub();

  const rows = useMemo(() => {
    const out: Array<{ key: string; shop: any; name: string; count: number; ts: number }> = [];
    for (const shop of scopedShops) {
      const c = shopChat(shop);
      c.rows.forEach((r: any, i: number) => {
        out.push({
          key: `${shop.shop_key}:${i}:${r.name}`,
          shop,
          name: r.name || '买家',
          count: Number(r.count) || 0,
          ts: c.ts,
        });
      });
    }
    return out.sort((a, b) => b.count - a.count);
  }, [scopedShops]);

  const totalUnread = scopedShops.reduce((s, x) => s + shopChat(x).total, 0);
  const buyers = scopedShops.reduce((s, x) => s + shopChat(x).rows.length, 0);
  const shopsWithUnread = scopedShops.filter((s) => shopChat(s).total > 0).length;
  const lastSync = Math.max(0, ...scopedShops.map((s) => shopChat(s).ts || 0));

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
      title: '买家',
      dataIndex: 'name',
      key: 'name',
      render: (_: any, r: any) => <Text strong>{r.name}</Text>,
    },
    {
      title: '未读消息',
      dataIndex: 'count',
      key: 'count',
      width: 120,
      align: 'right',
      sorter: (a: any, b: any) => a.count - b.count,
      render: (_: any, r: any) => <MetricNum value={r.count} danger={r.count > 0} suffix=" 条" />,
    },
    {
      title: '同步时间',
      dataIndex: 'ts',
      key: 'ts',
      width: 120,
      render: (_: any, r: any) => <Text type="secondary">{timeAgo(r.ts)}</Text>,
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
              payload: { url: 'https://seller.tiktokshopglobalselling.com/chat' },
            })
          }
        >
          打开聊天页
        </Button>
      ),
    },
  ];

  return (
    <PageContainer
      title="客户消息"
      subTitle="汇总各店铺客户未读消息，每个浏览器扩展每分钟同步一次"
      extra={<Button icon={<ReloadOutlined />} onClick={refreshScope} disabled={!scopedShops.length}>刷新消息</Button>}
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="未读消息总数" value={totalUnread} suffix="条" icon={<MessageOutlined />} accent="#ff4d4f" />
          <StatCard title="待回复买家" value={buyers} suffix="人" footer="来自最近一次会话列表" />
          <StatCard title="有未读的店铺" value={shopsWithUnread} suffix={`/ ${scopedShops.length} 家`} accent="#7c3aed" />
          <StatCard title="最近同步" value={lastSync ? timeAgo(lastSync) : '—'} footer="数据超过 5 分钟视为店铺离线" />
        </KpiGrid>

        {selectedShopKey && scopedShops[0] ? (
          <ProCard bordered bodyStyle={{ padding: '10px 16px' }}>
            <Space>
              <Tag color="purple">当前范围</Tag>
              <Text strong>{shopName(scopedShops[0])}</Text>
              <Text type="secondary">仅查看该店铺的消息数据</Text>
            </Space>
          </ProCard>
        ) : null}

        <ProCard bordered bodyStyle={{ padding: 0 }}>
          <ProTable
            rowKey="key"
            columns={columns}
            dataSource={rows}
            search={false}
            options={false}
            pagination={{ pageSize: 15, showSizeChanger: true }}
            scroll={{ x: 760 }}
            locale={{
              emptyText: <EmptyBlock title="暂无未读消息" description="插件会每分钟上报未读总数和买家明细" />,
            }}
          />
        </ProCard>
      </Space>
    </PageContainer>
  );
}
