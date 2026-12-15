import React, { useMemo } from 'react';
import { Button, Space, Tag, Tooltip, Typography } from 'antd';
import { CheckCircleOutlined, ExportOutlined, ReloadOutlined, RollbackOutlined } from '@ant-design/icons';
import { PageContainer, ProCard, ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { shopReturns, timeAgo } from '@/utils';
import { EmptyBlock, KpiGrid, MetricNum, ShopCell, StatCard } from '@/components/common';

const { Text } = Typography;

export default function Returns() {
  const { scopedShops, selectedShopKey, runCommand } = useHub();

  const list = useMemo(
    () =>
      scopedShops.map((s) => {
        const r = shopReturns(s);
        return { shop: s, ...r };
      }),
    [scopedShops]
  );

  const sum = (k: 'merchant' | 'platform' | 'unread') => list.reduce((acc, x) => acc + (Number((x as any)[k]) || 0), 0);
  const lastSync = Math.max(0, ...list.map((x) => x.ts || 0));

  const refreshScope = () => {
    if (selectedShopKey) runCommand({ shopKey: selectedShopKey, type: 'refresh' });
    else if (scopedShops.length) runCommand({ shopKeys: scopedShops.map((s) => s.shop_key), type: 'refresh' });
  };

  const ackScope = () => {
    if (selectedShopKey) runCommand({ shopKey: selectedShopKey, type: 'returns-ack' });
    else if (scopedShops.length) runCommand({ shopKeys: scopedShops.map((s) => s.shop_key), type: 'returns-ack' });
  };

  const columns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 230,
      fixed: 'left',
      render: (_: any, r: any) => <ShopCell shop={r.shop} />,
    },
    {
      title: '待商家处理',
      dataIndex: 'merchant',
      key: 'merchant',
      width: 130,
      align: 'right',
      sorter: (a: any, b: any) => a.merchant - b.merchant,
      render: (_: any, r: any) => (
        <Space size={4}>
          <MetricNum value={r.merchant} danger={r.merchant > 0} />
          {r.merchantUnread > 0 ? <Tag color="red">新 {r.merchantUnread}</Tag> : null}
        </Space>
      ),
    },
    {
      title: '待客户处理',
      dataIndex: 'platform',
      key: 'platform',
      width: 130,
      align: 'right',
      sorter: (a: any, b: any) => a.platform - b.platform,
      render: (_: any, r: any) => (
        <Space size={4}>
          <MetricNum value={r.platform} />
          {r.platformUnread > 0 ? <Tag color="orange">新 {r.platformUnread}</Tag> : null}
        </Space>
      ),
    },
    {
      title: '新增未读',
      dataIndex: 'unread',
      key: 'unread',
      width: 110,
      align: 'right',
      sorter: (a: any, b: any) => a.unread - b.unread,
      render: (_: any, r: any) => (r.unread > 0 ? <Tag color="red">{r.unread} 单新增</Tag> : <Text type="secondary">已读</Text>),
    },
    {
      title: 'ID 明细',
      key: 'ids',
      width: 210,
      render: (_: any, r: any) => {
        if (!r.merchantIds.length && !r.platformIds.length) return <Text type="secondary">扩展未上报 ID</Text>;
        return (
          <Tooltip
            title={
              <div style={{ maxHeight: 240, overflow: 'auto' }}>
                {r.merchantIds.map((id: string) => <div key={`m${id}`}>商家：{id}</div>)}
                {r.platformIds.map((id: string) => <div key={`p${id}`}>平台：{id}</div>)}
              </div>
            }
          >
            <Text type="secondary">商家 {r.merchantIds.length} 个 / 平台 {r.platformIds.length} 个</Text>
          </Tooltip>
        );
      },
    },
    {
      title: '同步时间',
      dataIndex: 'ts',
      key: 'ts',
      width: 110,
      render: (_: any, r: any) => <Text type="secondary">{timeAgo(r.ts)}</Text>,
    },
    {
      title: '操作',
      key: 'actions',
      width: 220,
      fixed: 'right',
      render: (_: any, r: any) => (
        <Space size={0}>
          <Button
            type="link"
            size="small"
            icon={<CheckCircleOutlined />}
            disabled={!r.unread && !r.merchantUnread && !r.platformUnread}
            onClick={() => runCommand({ shopKey: r.shop.shop_key, type: 'returns-ack' })}
          >
            标记已读
          </Button>
          <Button
            type="link"
            size="small"
            icon={<ExportOutlined />}
            onClick={() =>
              runCommand({
                shopKey: r.shop.shop_key,
                type: 'open-url',
                payload: { url: 'https://seller.tiktokshopglobalselling.com/order/return' },
              })
            }
          >
            打开售后
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <PageContainer
      title="售后工单"
      subTitle="跨店铺查看待商家 / 待客户处理的退货退款，支持远程标记已读"
      extra={
        <Space>
          <Button icon={<CheckCircleOutlined />} onClick={ackScope} disabled={!scopedShops.length}>全部标记已读</Button>
          <Button icon={<ReloadOutlined />} onClick={refreshScope} disabled={!scopedShops.length}>刷新售后</Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="待商家处理" value={sum('merchant')} suffix="单" icon={<RollbackOutlined />} accent="#ff4d4f" footer={`${list.filter((x) => x.merchant > 0).length} 家店铺有待处理`} />
          <StatCard title="待客户处理" value={sum('platform')} suffix="单" accent="#faad14" footer={`${list.filter((x) => x.platform > 0).length} 家店铺`} />
          <StatCard title="新增未读" value={sum('unread')} suffix="单" accent="#7c3aed" footer="较上次轮询新增的售后单" />
          <StatCard title="最近同步" value={lastSync ? timeAgo(lastSync) : '—'} footer={`覆盖 ${list.length} 家店铺`} />
        </KpiGrid>
        <ProCard bordered bodyStyle={{ padding: 0 }}>
          <ProTable
            rowKey={(r: any) => r.shop.shop_key}
            columns={columns}
            dataSource={list}
            search={false}
            options={false}
            pagination={false}
            scroll={{ x: 1080 }}
            locale={{
              emptyText: <EmptyBlock title="暂无售后数据" description="需要在店铺浏览器中打开过 TikTok 卖家后台，扩展每 3 分钟拉取一次" />,
            }}
          />
        </ProCard>
      </Space>
    </PageContainer>
  );
}
