import React, { useMemo, useState } from 'react';
import { Badge, Button, Col, Row, Select, Space, Switch, Tag, Typography } from 'antd';
import {
  CloudSyncOutlined,
  DatabaseOutlined,
  ReloadOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { PageContainer, ProCard, ProDescriptions, ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { fetchEvents } from '@/services/api';
import { usePoll } from '@/hooks';
import { fmtDateTime, shopSettings } from '@/utils';
import { EmptyBlock, KpiGrid, ShopCell, StatCard } from '@/components/common';

const { Text, Title } = Typography;

const EVENT_TYPE_LABEL: Record<string, { color: string; label: string }> = {
  'shop.register': { color: 'purple', label: '店铺注册' },
  'dashboard.snapshot': { color: 'blue', label: '看板快照' },
  'orders.snapshot': { color: 'cyan', label: '订单快照' },
  'chat.snapshot': { color: 'magenta', label: '聊天快照' },
  'returns.snapshot': { color: 'orange', label: '售后快照' },
  'ratings.snapshot': { color: 'gold', label: '评价快照' },
  'settings.snapshot': { color: 'geekblue', label: '配置快照' },
  'report.snapshot': { color: 'green', label: '日报快照' },
};

function payloadSummary(e: any): string {
  const p = e.payload || {};
  switch (e.type) {
    case 'shop.register':
      return `${p.shopName || ''} ${p.region || ''} v${p.version || ''}`.trim();
    case 'dashboard.snapshot':
      return `广告 ${p.ads && !p.ads.error ? `$${p.ads.cost ?? '—'}` : '未读'} · ERP ${p.erp ? Object.values(p.erp).join('/') : '—'} · 任务 ${p.missions?.count ?? 0}`;
    case 'orders.snapshot':
      return `今日 GMV ${p.orders?.today?.gmv ?? '—'} · ${p.orders?.today?.count ?? 0} 单`;
    case 'chat.snapshot':
      return `未读 ${p.total ?? 0} 条 · ${(p.rows || []).length} 位买家`;
    case 'returns.snapshot':
      return `商家 ${p.merchant ?? 0} / 平台 ${p.platform ?? 0} · 新增 ${p.unread ?? 0}`;
    case 'ratings.snapshot':
      return `待回复 ${p.count ?? 0} 条 · ${(p.items || []).length} 条明细`;
    case 'settings.snapshot':
      return `v${p.version || ''} · Cron ${p.reportCron || ''}`;
    default:
      return '';
  }
}

export default function Settings() {
  const { scopedShops, selectedShopKey, health, runCommand, shops } = useHub();
  const [eventType, setEventType] = useState('');

  const settingsRows = useMemo(
    () =>
      scopedShops.map((s) => {
        const st = shopSettings(s);
        return {
          shop: s,
          settings: st,
          erp: Object.assign({ annotate: true, applyAll: true, moveBtn: true, idSearch: true }, st?.erpFeatures || {}),
          ts: s.snapshots?.['settings.snapshot']?.ts || 0,
        };
      }),
    [scopedShops]
  );

  const events = usePoll(
    () => fetchEvents({ shopKey: selectedShopKey || undefined, type: eventType || undefined, limit: 80 }),
    [selectedShopKey, eventType],
    10000
  );
  const shopMap = useMemo(() => new Map(shops.map((s) => [s.shop_key, s])), [shops]);

  const setSampleQuick = (shopKey: string, checked: boolean) => {
    runCommand({ shopKey, type: 'set-config', payload: { sampleQuickData: checked } });
  };

  const featureLabel = (v: any) => (
    <Space size={4} wrap>
      <Tag color={v.annotate ? 'purple' : 'default'}>面单标注</Tag>
      <Tag color={v.applyAll ? 'purple' : 'default'}>批量申请</Tag>
      <Tag color={v.moveBtn ? 'purple' : 'default'}>移入待打单</Tag>
      <Tag color={v.idSearch ? 'purple' : 'default'}>快捷搜索</Tag>
    </Space>
  );

  const pluginColumns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 205,
      render: (_: any, r: any) => <ShopCell shop={r.shop} />,
    },
    {
      title: '插件版本',
      key: 'version',
      width: 135,
      render: (_: any, r: any) => (
        <Space direction="vertical" size={2}>
          <span>{r.shop.version ? `v${r.shop.version}` : '—'}</span>
          {r.settings?.updateInfo ? <Tag color="orange">新版本 v{r.settings.updateInfo.version}</Tag> : <Text type="secondary" style={{ fontSize: 14 }}>已是最新 / 未检查</Text>}
        </Space>
      ),
    },
    {
      title: '妙手增强开关',
      key: 'erp',
      width: 230,
      render: (_: any, r: any) => featureLabel(r.erp),
    },
    {
      title: '样品页快显达人数据',
      key: 'sample',
      width: 140,
      align: 'center',
      render: (_: any, r: any) =>
        r.settings ? (
          <Switch size="small" checked={r.settings.sampleQuickData !== false} onChange={(checked) => setSampleQuick(r.shop.shop_key, checked)} />
        ) : (
          <Text type="secondary">未上报</Text>
        ),
    },
    {
      title: '主题',
      key: 'theme',
      width: 86,
      render: (_: any, r: any) => (r.settings?.theme === 'light' ? <Tag>浅色</Tag> : <Tag color="purple">深色</Tag>),
    },
    {
      title: '自动检查更新',
      key: 'auto',
      width: 110,
      render: (_: any, r: any) => (r.settings ? <Tag color={r.settings.updateConfig?.auto !== false ? 'green' : 'default'}>{r.settings.updateConfig?.auto !== false ? '开启' : '关闭'}</Tag> : <Text type="secondary">—</Text>),
    },
    {
      title: '操作',
      key: 'actions',
      width: 170,
      fixed: 'right',
      render: (_: any, r: any) => (
        <Space size={0}>
          <Button type="link" size="small" icon={<ReloadOutlined />} onClick={() => runCommand({ shopKey: r.shop.shop_key, type: 'refresh' })}>
            刷新
          </Button>
          <Button type="link" size="small" icon={<CloudSyncOutlined />} onClick={() => runCommand({ shopKey: r.shop.shop_key, type: 'check-update' })}>
            检查更新
          </Button>
        </Space>
      ),
    },
  ];

  const eventColumns: any[] = [
    {
      title: '时间',
      dataIndex: 'ts',
      width: 160,
      render: (_: any, e: any) => <Text type="secondary">{fmtDateTime(e.ts)}</Text>,
    },
    {
      title: '店铺',
      dataIndex: 'shop_key',
      width: 170,
      render: (_: any, e: any) => {
        const s = shopMap.get(e.shop_key);
        return s ? s.shop_name || s.seller_id || e.shop_key : e.shop_key;
      },
    },
    {
      title: '事件类型',
      dataIndex: 'type',
      width: 130,
      render: (_: any, e: any) => {
        const m = EVENT_TYPE_LABEL[e.type] || { color: 'default', label: e.type };
        return <Tag color={m.color}>{m.label}</Tag>;
      },
    },
    {
      title: '摘要',
      key: 'summary',
      render: (_: any, e: any) => <span>{payloadSummary(e)}</span>,
    },
  ];

  const capabilities = [
    ['店铺与多店铺聚合', '自动识别店铺、区域、广告账号，跨浏览器 Profile 汇总'],
    ['实时运营看板', '客户消息 / 售后 / 评价 / 广告 / 秒杀 / 任务 / 妙手订单 / 余额'],
    ['经营分析', '今日 GMV、小时趋势、状态分布、取消分析、热卖商品'],
    ['飞书通知与日报', '测试消息、评价卡片、可视化 Cron 日报、版本提醒'],
    ['妙手 ERP 增强', '面单智能标注、批量申请运单号、移入待打单、订单 ID 快捷搜索'],
    ['卖家后台增强', '广告简洁模式、折扣任务助手、联盟回顶、达人二维码、商品图库'],
    ['指令下行', '中台可远程刷新、标记已读、发日报、改配置、打开平台页面'],
  ];

  return (
    <PageContainer
      title="插件设置与系统"
      subTitle="集中管理各店铺插件开关、版本更新，查看中台运行状态与原始上报事件流"
      extra={
        <Space>
          <Button icon={<CloudSyncOutlined />} onClick={() => runCommand({ all: true, type: 'check-update' })}>全部检查更新</Button>
          <Button icon={<ReloadOutlined />} onClick={() => runCommand({ all: true, type: 'refresh' })}>全部刷新数据</Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="中台版本" value={health ? `v${health.version}` : '—'} icon={<SettingOutlined />} accent="#7c3aed" footer={health ? `监听 ${health.hubUrl}` : '连接中'} />
          <StatCard title="店铺 / 事件" value={health?.shops ?? '—'} suffix={`/ ${health?.events ?? '—'}`} icon={<DatabaseOutlined />} accent="#1677ff" footer={`${health?.metrics ?? '—'} 条指标时序`} />
          <StatCard title="待执行指令" value={health?.pendingCommands ?? 0} suffix="条" icon={<CloudSyncOutlined />} accent="#faad14" footer="插件每分钟拉取一次指令队列" />
          <StatCard title="在线窗口" value={health ? Math.round((health.onlineWindowMs || 0) / 60000) : 5} suffix="分钟" accent="#16a34a" footer={`数据目录 ${health?.dataDir || '—'}`} />
        </KpiGrid>

        <Row gutter={[12, 12]}>
          <Col xs={24} xl={10}>
            <ProCard bordered title="中台运行信息" style={{ height: '100%' }}>
              <ProDescriptions
                column={1}
                dataSource={{
                  hubUrl: health?.hubUrl || '—',
                  pid: health?.pid ?? '—',
                  dataDir: health?.dataDir || '—',
                  db: 'SQLite WAL · hub.db',
                  auth: health?.ok ? '默认关闭；设置 NOMO_HUB_TOKEN 后写入需带 x-nomo-token' : '—',
                  api: ['health', 'shops', 'overview', 'events', 'commands'],
                }}
                columns={[
                  { title: '服务地址', dataIndex: 'hubUrl', copyable: true },
                  { title: '进程 PID', dataIndex: 'pid' },
                  { title: '数据目录', dataIndex: 'dataDir', copyable: true },
                  { title: '数据库', dataIndex: 'db' },
                  { title: '鉴权', dataIndex: 'auth' },
                  {
                    title: '接口',
                    dataIndex: 'api',
                    render: (_: any, entity: any) => (
                      <Space wrap>
                        {(entity.api || []).map((v: string) => <a key={v} href={`/api/${v}`} target="_blank" rel="noreferrer">{v}</a>)}
                      </Space>
                    ),
                  },
                ]}
              />
            </ProCard>
          </Col>
          <Col xs={24} xl={14}>
            <ProCard bordered title="集成能力清单" style={{ height: '100%' }}>
              <Space direction="vertical" size={10} style={{ width: '100%' }}>
                {capabilities.map(([name, desc]) => (
                  <Space key={name} align="start">
                    <Badge status="processing" />
                    <Text strong style={{ minWidth: 130, display: 'inline-block' }}>{name}</Text>
                    <Text type="secondary">{desc}</Text>
                  </Space>
                ))}
              </Space>
            </ProCard>
          </Col>
        </Row>

        <ProCard bordered title="插件配置与版本" bodyStyle={{ padding: 0 }}>
          <ProTable
            rowKey={(r: any) => r.shop.shop_key}
            columns={pluginColumns}
            dataSource={settingsRows}
            search={false}
            options={false}
            pagination={false}
            scroll={{ x: 1040 }}
            locale={{
              emptyText: <EmptyBlock title="暂无插件配置数据" description="插件启动后会自动上报不含密钥明文的配置快照" />,
            }}
          />
        </ProCard>

        <ProCard
          bordered
          title="上报事件流"
          extra={
            <Space>
              <Text type="secondary" style={{ fontSize: 14 }}>最近 80 条</Text>
              <Select
                allowClear
                placeholder="全部事件类型"
                style={{ width: 170 }}
                value={eventType || undefined}
                onChange={(v) => setEventType(v || '')}
                options={Object.entries(EVENT_TYPE_LABEL).map(([value, m]) => ({ value, label: m.label }))}
              />
            </Space>
          }
          bodyStyle={{ padding: 0 }}
        >
          <ProTable
            rowKey="id"
            size="small"
            columns={eventColumns}
            dataSource={events.data?.events || []}
            loading={events.loading && !events.data}
            search={false}
            options={false}
            pagination={{ pageSize: 12, showSizeChanger: true }}
            scroll={{ x: 780 }}
            locale={{ emptyText: <EmptyBlock title="暂无事件" description="扩展上报后会实时出现在这里" /> }}
          />
        </ProCard>
      </Space>
    </PageContainer>
  );
}
