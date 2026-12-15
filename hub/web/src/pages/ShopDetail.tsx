import React, { useEffect, useMemo } from 'react';
import {
  Avatar,
  Button,
  Col,
  Dropdown,
  Image,
  Rate,
  Row,
  Space,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  BellOutlined,
  CheckCircleOutlined,
  DownOutlined,
  ExportOutlined,
  ReloadOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { PageContainer, ProCard, ProDescriptions, ProList, ProTable } from '@ant-design/pro-components';
import { useNavigate, useParams } from '@umijs/max';
import { useHub } from '@/context';
import { fetchShopDetail } from '@/services/api';
import { usePoll } from '@/hooks';
import type { Shop } from '@/types';
import {
  apiErrorHint,
  fmtCronLabel,
  fmtDateTime,
  fmtMoney,
  fmtNum,
  regionLabel,
  shopAds,
  shopChat,
  shopDashboard,
  shopErp,
  shopName,
  shopOrders,
  shopRatings,
  shopReturns,
  shopSettings,
  shopWallet,
  timeAgo,
} from '@/utils';
import {
  Countdown,
  EmptyBlock,
  HourlyChart,
  KpiGrid,
  MetricNum,
  OnlineBadge,
  ProgressLine,
  StatCard,
} from '@/components/common';
import CommandTable from '@/components/CommandTable';

const { Text } = Typography;

const OPEN_PAGES = [
  { key: 'seller', label: '卖家后台首页', url: 'https://seller.tiktokshopglobalselling.com/' },
  { key: 'chat', label: '客户消息页', url: 'https://seller.tiktokshopglobalselling.com/chat' },
  { key: 'returns', label: '售后列表', url: 'https://seller.tiktokshopglobalselling.com/order/return' },
  { key: 'ratings', label: '评价管理', url: 'https://seller.tiktokshopglobalselling.com/product/rating' },
  { key: 'missions', label: '店铺任务', url: 'https://seller.tiktokshopglobalselling.com/challenges/missions?shop_region=TH' },
  { key: 'ads', label: '广告后台', url: 'https://ads.tiktok.com/i18n/dashboard' },
  { key: 'erp', label: '妙手 ERP', url: 'https://erp.91miaoshou.com/' },
];

export default function ShopDetail() {
  const params = useParams<{ key: string }>();
  const navigate = useNavigate();
  const { setSelectedShopKey, runCommand } = useHub();
  const rawKey = params.key || '';
  let shopKey = rawKey;
  try {
    shopKey = decodeURIComponent(rawKey);
  } catch {
    /* ignore */
  }

  const poll = usePoll(() => fetchShopDetail(shopKey), [shopKey], 8000, !!shopKey);
  const shop: Shop | undefined = poll.data?.shop;

  useEffect(() => {
    if (shopKey) setSelectedShopKey(shopKey);
  }, [shopKey, setSelectedShopKey]);

  const chat = shop ? shopChat(shop) : null;
  const returns = shop ? shopReturns(shop) : null;
  const ratings = shop ? shopRatings(shop) : null;
  const ads: any = shop ? shopAds(shop) : null;
  const erp = shop ? shopErp(shop) : null;
  const orders = shop ? shopOrders(shop) : null;
  const dashboard = shop ? shopDashboard(shop) : null;
  const settings = shop ? shopSettings(shop) : null;
  const wallet = shop ? shopWallet(shop) : '';

  const tasks = dashboard?.missions?.items || [];
  const claims = dashboard?.missions?.claims || [];
  const seckillItems = dashboard?.seckill?.items || [];

  const tabs = useMemo(() => {
    if (!shop) return [];
    return [
      {
        key: 'overview',
        label: '概览',
        children: (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Row gutter={[12, 12]}>
              <Col xs={24} md={12}>
                <ProCard bordered title="广告（GMV Max）" style={{ height: '100%' }}>
                  {ads && !ads.error ? (
                    <ProDescriptions
                      column={2}
                      dataSource={{
                        cost: `${fmtMoney(ads.cost)} USD`,
                        orders: fmtNum(ads.orders),
                        revenue: fmtNum(ads.revenue),
                        roi: fmtNum(ads.roi),
                        cpo: fmtNum(ads.cpo),
                        wallet: wallet || '—',
                      }}
                      columns={[
                        { title: '花费', dataIndex: 'cost' },
                        { title: '订单', dataIndex: 'orders' },
                        { title: '收入', dataIndex: 'revenue' },
                        {
                          title: 'ROI',
                          dataIndex: 'roi',
                          render: (_: any, entity: any) => <Tag color={Number(entity.roi) >= 2 ? 'green' : 'orange'}>{entity.roi}</Tag>,
                        },
                        { title: 'CPO', dataIndex: 'cpo' },
                        { title: '广告余额', dataIndex: 'wallet' },
                      ]}
                    />
                  ) : (
                    <EmptyBlock title="广告数据未读取" description={ads && ads.error ? apiErrorHint(ads.error) : '等待扩展同步'} />
                  )}
                </ProCard>
              </Col>
              <Col xs={24} md={12}>
                <ProCard bordered title="妙手订单" style={{ height: '100%' }}>
                  {erp ? (
                    <Row gutter={8}>
                      {['待打单', '待发货', '交运', '已发货'].map((k) => (
                        <Col span={6} key={k}>
                          <StatCard title={k} value={fmtNum((erp as any)[k])} suffix="单" />
                        </Col>
                      ))}
                    </Row>
                  ) : (
                    <EmptyBlock title="未登录妙手 ERP" description="在店铺浏览器登录妙手 ERP 后自动同步" />
                  )}
                </ProCard>
              </Col>
              <Col xs={24} md={12}>
                <ProCard bordered title="经营快照" style={{ height: '100%' }} extra={<Button type="link" size="small" onClick={() => navigate('/analytics')}>完整分析 →</Button>}>
                  {orders && orders.ok ? (
                    <ProDescriptions
                      column={2}
                      dataSource={{
                        todayGmv: `${fmtNum(orders.today?.gmv)} ${orders.currency || ''}`,
                        todayCount: fmtNum(orders.today?.count),
                        yesterdayGmv: fmtNum(orders.yesterday?.gmv),
                        source: orders.source === 'tk' ? 'TikTok' : '妙手 ERP',
                        cancelled: fmtNum(orders.cancelled?.last7),
                        topProducts: orders.topProducts?.length || 0,
                      }}
                      columns={[
                        { title: '今日 GMV', dataIndex: 'todayGmv' },
                        { title: '今日订单', dataIndex: 'todayCount' },
                        { title: '昨日 GMV', dataIndex: 'yesterdayGmv' },
                        { title: '数据来源', dataIndex: 'source' },
                        { title: '近 7 天取消', dataIndex: 'cancelled' },
                        { title: '热卖商品', dataIndex: 'topProducts' },
                      ]}
                    />
                  ) : (
                    <EmptyBlock title="暂无订单快照" description="扩展每 10 分钟同步经营快照" />
                  )}
                </ProCard>
              </Col>
              <Col xs={24} md={12}>
                <ProCard bordered title="任务与秒杀" style={{ height: '100%' }}>
                  <ProDescriptions
                    column={1}
                    dataSource={{
                      tasks: `${tasks.length} 个`,
                      claims: `${claims.length} 个`,
                      seckill: `${seckillItems.length} 个`,
                      sync: settings ? timeAgo(shop.snapshots?.['settings.snapshot']?.ts || 0) : '未上报',
                    }}
                    columns={[
                      { title: '进行中任务', dataIndex: 'tasks' },
                      { title: '待领取奖励', dataIndex: 'claims' },
                      { title: '进行中秒杀', dataIndex: 'seckill' },
                      { title: '配置同步', dataIndex: 'sync' },
                    ]}
                  />
                </ProCard>
              </Col>
            </Row>
            {orders && orders.ok ? (
              <Row gutter={[12, 12]}>
                <Col xs={24} lg={14}>
                  <ProCard bordered title="今日小时趋势">
                    <HourlyChart hourly={orders.hourly || []} currency={orders.currency || ''} />
                  </ProCard>
                </Col>
                <Col xs={24} lg={10}>
                  <ProCard bordered title="今日热卖商品" bodyStyle={{ padding: 0 }}>
                    <ProTable
                      rowKey="id"
                      size="small"
                      search={false}
                      options={false}
                      pagination={false}
                      dataSource={(orders.topProducts || []).slice(0, 5)}
                      locale={{ emptyText: <EmptyBlock title="暂无热卖商品" /> }}
                      columns={[
                        {
                          title: '商品',
                          key: 'p',
                          render: (_: any, p: any) => (
                            <Space>
                              {p.img ? <Image src={p.img} width={32} height={32} fallback="" style={{ objectFit: 'cover', borderRadius: 4 }} /> : null}
                              <Text ellipsis style={{ maxWidth: 180 }}>{p.title}</Text>
                            </Space>
                          ),
                        },
                        { title: '件数', dataIndex: 'units', width: 60, align: 'right' as const },
                        { title: 'GMV', dataIndex: 'gmv', width: 88, align: 'right' as const, render: (_: any, r: any) => fmtNum(r.gmv) },
                      ]}
                    />
                  </ProCard>
                </Col>
              </Row>
            ) : null}
          </Space>
        ),
      },
      {
        key: 'chat',
        label: `客户消息 (${chat?.total || 0})`,
        children: (
          <ProCard bordered bodyStyle={{ padding: 0 }}>
            {chat && chat.rows.length ? (
              <ProTable
                rowKey={(r: any, i: number) => `${r.name}-${i}`}
                size="small"
                search={false}
                options={false}
                pagination={false}
                dataSource={chat.rows}
                columns={[
                  { title: '买家', dataIndex: 'name', render: (_: any, r: any) => <Text strong>{r.name}</Text> },
                  { title: '未读消息', dataIndex: 'count', width: 120, align: 'right' as const, render: (_: any, r: any) => <MetricNum value={r.count} danger={r.count > 0} suffix=" 条" /> },
                ]}
              />
            ) : (
              <EmptyBlock title="暂无未读消息" description="扩展每分钟同步聊天未读状态" />
            )}
          </ProCard>
        ),
      },
      {
        key: 'returns',
        label: `售后 (${(returns?.merchant || 0) + (returns?.platform || 0)})`,
        children: (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <KpiGrid>
              <StatCard title="待商家处理" value={returns?.merchant || 0} suffix="单" accent="#ff4d4f" />
              <StatCard title="待客户处理" value={returns?.platform || 0} suffix="单" accent="#faad14" />
              <StatCard title="新增未读" value={returns?.unread || 0} suffix="单" accent="#7c3aed" />
              <StatCard title="同步时间" value={returns?.ts ? timeAgo(returns.ts) : '—'} />
            </KpiGrid>
            <Row gutter={[12, 12]}>
              <Col xs={24} md={12}>
                <ProCard bordered title={`商家处理 ID（${returns?.merchantIds?.length || 0}）`}>
                  {returns?.merchantIds?.length ? (
                    <Space wrap>{returns.merchantIds.map((id: string) => <Text key={id} code>{id}</Text>)}</Space>
                  ) : <Text type="secondary">暂无 ID 数据</Text>}
                </ProCard>
              </Col>
              <Col xs={24} md={12}>
                <ProCard bordered title={`客户处理 ID（${returns?.platformIds?.length || 0}）`}>
                  {returns?.platformIds?.length ? (
                    <Space wrap>{returns.platformIds.map((id: string) => <Text key={id} code>{id}</Text>)}</Space>
                  ) : <Text type="secondary">暂无 ID 数据</Text>}
                </ProCard>
              </Col>
            </Row>
          </Space>
        ),
      },
      {
        key: 'ratings',
        label: `评价 (${ratings?.count || 0})`,
        children: (
          <ProCard bordered>
            {ratings && ratings.items.length ? (
              <ProList<any>
                rowKey={(item: any) => item.id || item.product}
                dataSource={ratings.items}
                split
                pagination={false}
                showActions={false}
                metas={{
                  title: {
                    render: (_: any, item: any) => (
                      <Space>
                        {item.productImg ? (
                          <Image src={item.productImg} width={44} height={44} fallback="" style={{ objectFit: 'cover', borderRadius: 8 }} />
                        ) : (
                          <Avatar shape="square" size={44} icon={<StarOutlined />} />
                        )}
                        <Text strong>{item.product || '未知商品'}</Text>
                      </Space>
                    ),
                  },
                  description: {
                    render: (_: any, item: any) => (
                      <Space direction="vertical" size={4}>
                        <Text type="secondary">{item.sku || '—'}</Text>
                        <Space size={8}>
                          <Rate disabled value={Math.max(1, Math.min(5, Number(item.star) || 0))} style={{ fontSize: 14 }} />
                          <Text type="secondary">{item.user || ''}</Text>
                        </Space>
                        <Text>{item.text || '（无文字评价）'}</Text>
                        {item.images?.length ? (
                          <Space size={6} wrap>
                            {item.images.map((img: string, i: number) => (
                              <Image key={i} src={img} width={62} height={62} fallback="" style={{ objectFit: 'cover', borderRadius: 8 }} />
                            ))}
                          </Space>
                        ) : null}
                        <Space style={{ justifyContent: 'space-between', width: 360 }} wrap>
                          <Text type="secondary">{item.orderId ? `订单 ${item.orderId}` : ''}</Text>
                          <Text strong>{item.orderTotal || ''}</Text>
                        </Space>
                      </Space>
                    ),
                  },
                }}
              />
            ) : (
              <EmptyBlock title="暂无待回复评价" description="扩展每 5 分钟同步未回复评价" />
            )}
          </ProCard>
        ),
      },
      {
        key: 'missions',
        label: `任务与秒杀 (${tasks.length + claims.length + seckillItems.length})`,
        children: (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <ProCard bordered title="店铺任务" bodyStyle={{ padding: 0 }}>
              {tasks.length || claims.length ? (
                <ProTable
                  rowKey={(r: any) => `${r.kind || 'task'}-${r.id || r.title}`}
                  size="small"
                  search={false}
                  options={false}
                  pagination={false}
                  dataSource={[
                    ...claims.map((c: any) => ({ ...c, kind: 'claim', reward: c.amount ? `${c.amount} ${c.currency || ''}` : '—' })),
                    ...tasks.map((t: any) => ({ ...t, kind: 'task' })),
                  ]}
                  columns={[
                    { title: '状态', dataIndex: 'kind', width: 120, render: (_: any, r: any) => (r.kind === 'claim' ? <Tag color="gold">待领取</Tag> : <Tag color="purple">进行中</Tag>) },
                    { title: '任务', dataIndex: 'title', render: (_: any, r: any) => <Text strong>{r.title}</Text> },
                    { title: '奖励', dataIndex: 'reward', width: 160 },
                    {
                      title: '进度',
                      key: 'progress',
                      width: 170,
                      render: (_: any, r: any) => (r.kind === 'task' ? <ProgressLine cur={r.cur} total={r.total} /> : '—'),
                    },
                  ]}
                />
              ) : (
                <EmptyBlock title="暂无店铺任务" />
              )}
            </ProCard>
            <ProCard bordered title="秒杀活动" bodyStyle={{ padding: 0 }}>
              {seckillItems.length ? (
                <ProTable
                  rowKey={(r: any) => r.id || r.name}
                  size="small"
                  search={false}
                  options={false}
                  pagination={false}
                  dataSource={seckillItems}
                  columns={[
                    { title: '活动名称', dataIndex: 'name', render: (_: any, r: any) => <Text strong>{r.name || r.id}</Text> },
                    { title: '结束时间', dataIndex: 'end', width: 170, render: (_: any, r: any) => (r.end ? new Date(Number(r.end) * (Number(r.end) > 1e12 ? 1 : 1000)).toLocaleString('zh-CN', { hour12: false }) : '—') },
                    {
                      title: '倒计时',
                      key: 'cd',
                      width: 170,
                      render: (_: any, r: any) => <Countdown endMs={Number(r.end) * (Number(r.end) > 1e12 ? 1 : 1000)} />,
                    },
                  ]}
                />
              ) : (
                <EmptyBlock title="暂无进行中的秒杀" />
              )}
            </ProCard>
          </Space>
        ),
      },
      {
        key: 'config',
        label: '配置与指令',
        children: (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <ProCard bordered title="插件配置快照">
              {settings ? (
                <ProDescriptions
                  column={2}
                  dataSource={{
                    version: `v${settings.version || shop.version || '—'}`,
                    theme: settings.theme === 'light' ? '浅色' : '深色',
                    cron: `${settings.reportCron || '0 8-23 * * *'}（${fmtCronLabel(settings.reportCron)}）`,
                    notify: settings.notify?.configured ? '已配置' : '未配置',
                    sample: settings.sampleQuickData !== false ? '开启' : '关闭',
                    autoUpdate: settings.updateConfig?.auto !== false ? '开启' : '关闭',
                    erp: settings.erpFeatures || {},
                    lastReport: settings.lastReport ? `${settings.lastReport.at || ''} ${settings.lastReport.ok ? '成功' : '失败'}` : '尚未发送',
                    updateInfo: settings.updateInfo || null,
                  }}
                  columns={[
                    { title: '插件版本', dataIndex: 'version' },
                    { title: '主题', dataIndex: 'theme' },
                    { title: '日报 Cron', dataIndex: 'cron' },
                    { title: '飞书机器人', dataIndex: 'notify' },
                    { title: '样品页快显', dataIndex: 'sample' },
                    { title: '自动检查更新', dataIndex: 'autoUpdate' },
                    {
                      title: '妙手增强开关',
                      dataIndex: 'erp',
                      span: 2,
                      render: (_: any, entity: any) => (
                        <Space wrap>
                          {Object.entries(entity.erp || {}).map(([k, val]) => (
                            <Tag key={k} color={val ? 'purple' : 'default'}>{k}: {val ? '开' : '关'}</Tag>
                          ))}
                        </Space>
                      ),
                    },
                    { title: '最近日报', dataIndex: 'lastReport', span: 2 },
                    {
                      title: '新版本',
                      dataIndex: 'updateInfo',
                      span: 2,
                      render: (_: any, entity: any) => (entity.updateInfo ? <Space><Tag color="orange">v{entity.updateInfo.version}</Tag><Text>{entity.updateInfo.notes}</Text></Space> : <Text type="secondary">暂无</Text>),
                    },
                  ]}
                />
              ) : (
                <EmptyBlock title="配置尚未同步" description="等待扩展上报 settings.snapshot" />
              )}
            </ProCard>
            <ProCard bordered title="指令记录" bodyStyle={{ padding: 0 }}>
              <CommandTable shopKey={shopKey} limit={30} />
            </ProCard>
          </Space>
        ),
      },
      {
        key: 'events',
        label: '事件记录',
        children: (
          <ProCard bordered bodyStyle={{ padding: 0 }}>
            <ProTable
              rowKey="id"
              size="small"
              search={false}
              options={false}
              pagination={{ pageSize: 15 }}
              dataSource={poll.data?.events || []}
              columns={[
                { title: '时间', dataIndex: 'ts', width: 170, render: (_: any, e: any) => <Text type="secondary">{fmtDateTime(e.ts)}</Text> },
                { title: '类型', dataIndex: 'type', width: 170, render: (_: any, e: any) => <Tag>{e.type}</Tag> },
                {
                  title: 'Payload 摘要',
                  key: 'payload',
                  render: (_: any, e: any) => (
                    <Tooltip title={<pre style={{ maxWidth: 420, maxHeight: 280, overflow: 'auto', fontSize: 14, margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(e.payload, null, 2).slice(0, 2000)}</pre>}>
                      <Text type="secondary" code>{JSON.stringify(e.payload).slice(0, 120)}</Text>
                    </Tooltip>
                  ),
                },
              ]}
              locale={{ emptyText: <EmptyBlock title="暂无事件" /> }}
            />
          </ProCard>
        ),
      },
    ];
  }, [shop, chat, returns, ratings, ads, erp, orders, dashboard, settings, wallet, tasks, claims, seckillItems, poll.data, shopKey, navigate]);

  if (!shop) {
    return (
      <PageContainer title="店铺详情" subTitle={shopKey}>
        <ProCard bordered>
          {poll.loading ? <EmptyBlock title="加载中…" /> : <EmptyBlock title="店铺不存在或尚未上报" description={poll.error || '返回店铺列表查看其他店铺'} />}
        </ProCard>
      </PageContainer>
    );
  }

  const name = shopName(shop);

  return (
    <PageContainer
      title={name}
      subTitle={
        <Space size={10} wrap>
          <OnlineBadge online={shop.online} lastSeen={shop.last_seen} />
          <span>Seller {shop.seller_id}</span>
          {shop.region ? <Tag color="purple" bordered={false}>{regionLabel(shop.region)}</Tag> : null}
          {shop.version ? <span>v{shop.version}</span> : null}
          <Text type="secondary">最近上报 {timeAgo(shop.last_seen)}</Text>
        </Space>
      }
      extra={
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => runCommand({ shopKey: shop.shop_key, type: 'refresh' })}>刷新数据</Button>
          <Button icon={<CheckCircleOutlined />} onClick={() => runCommand({ shopKey: shop.shop_key, type: 'returns-ack' })}>售后已读</Button>
          <Button icon={<BellOutlined />} onClick={() => runCommand({ shopKey: shop.shop_key, type: 'report-now' })}>发送日报</Button>
          <Dropdown
            menu={{
              items: OPEN_PAGES.map((p) => ({
                key: p.key,
                label: p.label,
                icon: <ExportOutlined />,
                onClick: () => runCommand({ shopKey: shop.shop_key, type: 'open-url', payload: { url: p.url } }),
              })),
            }}
          >
            <Button icon={<ExportOutlined />}>在店铺浏览器打开 <DownOutlined /></Button>
          </Dropdown>
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Row gutter={[12, 12]}>
          <Col xs={24} xl={12}>
            <ProCard bordered title="店铺档案" style={{ height: '100%' }}>
              <ProDescriptions
                column={2}
                dataSource={{
                  name,
                  seller: shop.seller_id || '—',
                  region: regionLabel(shop.region),
                  shopCode: shop.shop_code || '—',
                  adsAccount: shop.ads_account_id || '未获取',
                  bc: shop.bc_id || '—',
                  mode: shop.managed ? '代理商账户' : '自助 / 未知',
                  adsSource: shop.ads_source || '—',
                }}
                columns={[
                  { title: '店铺名称', dataIndex: 'name' },
                  { title: 'Seller ID', dataIndex: 'seller', copyable: true },
                  { title: '区域', dataIndex: 'region' },
                  { title: '店铺码', dataIndex: 'shopCode' },
                  { title: '广告账号', dataIndex: 'adsAccount' },
                  { title: 'BC ID', dataIndex: 'bc' },
                  { title: '广告模式', dataIndex: 'mode' },
                  { title: '广告来源', dataIndex: 'adsSource' },
                ]}
              />
            </ProCard>
          </Col>
          <Col xs={24} xl={12}>
            <Row gutter={[12, 12]}>
              <Col span={12}>
                <StatCard title="未读消息" value={chat?.total ?? 0} suffix="条" accent="#ff4d4f" />
              </Col>
              <Col span={12}>
                <StatCard title="售后待处理" value={(returns?.merchant || 0) + (returns?.platform || 0)} suffix="单" accent="#faad14" />
              </Col>
              <Col span={12}>
                <StatCard title="待回复评价" value={ratings?.count ?? 0} suffix="条" accent="#d97706" />
              </Col>
              <Col span={12}>
                <StatCard
                  title="今日 GMV"
                  value={orders && orders.ok ? fmtNum(orders.today?.gmv) : '—'}
                  suffix={orders?.currency || ''}
                  accent="#16a34a"
                  footer={orders && orders.ok ? `${fmtNum(orders.today?.count)} 单` : '暂无快照'}
                />
              </Col>
            </Row>
          </Col>
        </Row>

        <ProCard bordered bodyStyle={{ paddingTop: 8 }}>
          <Tabs items={tabs} destroyInactiveTabPane={false} />
        </ProCard>
      </Space>
    </PageContainer>
  );
}
