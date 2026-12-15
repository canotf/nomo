import React, { useMemo, useState } from 'react';
import { Button, Segmented, Space, Tag, Typography } from 'antd';
import { ExportOutlined, FlagOutlined, GiftOutlined, ReloadOutlined } from '@ant-design/icons';
import { PageContainer, ProCard, ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { shopDashboard, timeAgo } from '@/utils';
import { Countdown, EmptyBlock, KpiGrid, ProgressLine, ShopCell, StatCard } from '@/components/common';

const { Text } = Typography;

export default function Missions() {
  const { scopedShops, selectedShopKey, runCommand } = useHub();
  const [mode, setMode] = useState<string>('all');

  const data = useMemo(() => {
    const tasks: any[] = [];
    const claims: any[] = [];
    const summaries: any[] = [];
    for (const shop of scopedShops) {
      const dash = shopDashboard(shop);
      const m = dash && dash.missions && dash.missions.ok ? dash.missions : null;
      const snapTs = shop.snapshots?.['dashboard.snapshot']?.ts || Date.now();
      if (m) {
        (m.claims || []).forEach((c: any, i: number) => {
          claims.push({
            key: `${shop.shop_key}:claim:${c.id || i}`,
            kind: 'claim',
            shop,
            title: c.title,
            reward: c.amount ? `${c.amount} ${c.currency || ''}`.trim() : '—',
            claim: c,
            ts: snapTs,
          });
        });
        (m.items || []).forEach((it: any, i: number) => {
          const endMs = snapTs + (Number(it.leftMs) || 0);
          tasks.push({
            key: `${shop.shop_key}:task:${it.id || i}`,
            kind: 'task',
            shop,
            title: it.title,
            reward: it.reward,
            rewardLeft: it.rewardLeft,
            cur: Number(it.cur) || 0,
            total: Number(it.total) || 0,
            endMs,
            ts: snapTs,
          });
        });
        summaries.push({ shop, count: Number(m.count) || 0, claims: (m.claims || []).length, claimTotal: m.claimTotal || '', ts: snapTs });
      }
    }
    return { tasks, claims, summaries };
  }, [scopedShops]);

  const totalClaims = data.claims.reduce((s, c) => {
    const n = parseFloat(String(c.reward).replace(/[^\d.]/g, ''));
    return s + (Number.isFinite(n) ? n : 0);
  }, 0);
  const lastSync = Math.max(0, ...data.summaries.map((x: any) => x.ts || 0));

  const refreshScope = () => {
    if (selectedShopKey) runCommand({ shopKey: selectedShopKey, type: 'refresh' });
    else if (scopedShops.length) runCommand({ shopKeys: scopedShops.map((s) => s.shop_key), type: 'refresh' });
  };

  const openMissions = (shopKey: string) =>
    runCommand({
      shopKey,
      type: 'open-url',
      payload: { url: 'https://seller.tiktokshopglobalselling.com/challenges/missions?shop_region=TH' },
    });

  const rows = useMemo(() => {
    if (mode === 'claims') return data.claims;
    if (mode === 'tasks') return data.tasks;
    return [...data.claims, ...data.tasks];
  }, [mode, data]);

  const columns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 220,
      render: (_: any, r: any) => <ShopCell shop={r.shop} />,
    },
    {
      title: '状态',
      dataIndex: 'kind',
      key: 'kind',
      width: 120,
      render: (_: any, r: any) => (r.kind === 'claim' ? <Tag color="gold">已完成 · 待领取</Tag> : <Tag color="purple">进行中</Tag>),
    },
    {
      title: '任务名称',
      dataIndex: 'title',
      key: 'title',
      render: (_: any, r: any) => <Text strong>{r.title || '—'}</Text>,
    },
    {
      title: '奖励',
      key: 'reward',
      width: 170,
      render: (_: any, r: any) =>
        r.kind === 'claim' ? (
          <Text strong>{r.reward}</Text>
        ) : (
          <Space direction="vertical" size={0}>
            <span>{r.reward || '—'}</span>
            {r.rewardLeft ? <Text type="secondary" style={{ fontSize: 14 }}>剩余 {r.rewardLeft}</Text> : null}
          </Space>
        ),
    },
    {
      title: '进度',
      key: 'progress',
      width: 190,
      render: (_: any, r: any) => (r.kind === 'task' ? <ProgressLine cur={r.cur} total={r.total} /> : <Text type="secondary">—</Text>),
    },
    {
      title: '剩余时间',
      key: 'left',
      width: 170,
      render: (_: any, r: any) => (r.kind === 'task' ? <Countdown endMs={r.endMs} /> : <Text type="secondary">—</Text>),
    },
    {
      title: '操作',
      key: 'actions',
      width: 130,
      render: (_: any, r: any) => (
        <Button type="link" size="small" icon={<ExportOutlined />} onClick={() => openMissions(r.shop.shop_key)}>
          {r.kind === 'claim' ? '去领取' : '去完成'}
        </Button>
      ),
    },
  ];

  return (
    <PageContainer
      title="店铺任务"
      subTitle="汇总已完成待领取任务与进行中的平台任务，按剩余时间排序"
      extra={<Button icon={<ReloadOutlined />} onClick={refreshScope} disabled={!scopedShops.length}>刷新任务</Button>}
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="待领取奖励" value={data.claims.length} suffix="个" icon={<GiftOutlined />} accent="#d97706" footer={totalClaims ? `奖励合计约 ${totalClaims}` : '打开店铺任务页领取'} />
          <StatCard title="进行中任务" value={data.tasks.length} suffix="个" icon={<FlagOutlined />} accent="#7c3aed" />
          <StatCard title="已上报店铺" value={data.summaries.length} suffix={`/ ${scopedShops.length} 家`} accent="#1677ff" />
          <StatCard title="最近同步" value={lastSync ? timeAgo(lastSync) : '—'} accent="#16a34a" footer="快照每 10 分钟更新" />
        </KpiGrid>

        <ProCard
          bordered
          title="任务列表"
          extra={
            <Segmented
              size="small"
              value={mode}
              onChange={(v) => setMode(String(v))}
              options={[
                { label: `全部 (${data.claims.length + data.tasks.length})`, value: 'all' },
                { label: `待领取 (${data.claims.length})`, value: 'claims' },
                { label: `进行中 (${data.tasks.length})`, value: 'tasks' },
              ]}
            />
          }
          bodyStyle={{ padding: 0 }}
        >
          <ProTable
            rowKey="key"
            columns={columns}
            dataSource={rows}
            search={false}
            options={false}
            pagination={{ pageSize: 15, showSizeChanger: true }}
            scroll={{ x: 1040 }}
            locale={{
              emptyText: <EmptyBlock title="暂无店铺任务" description="插件会每 10 分钟同步一次店铺任务与待领取奖励" />,
            }}
          />
        </ProCard>
      </Space>
    </PageContainer>
  );
}
