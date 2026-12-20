import React, { useMemo } from 'react';
import { Button, Col, Row, Space, Tag, Typography, message } from 'antd';
import { ProCard, ProList, ProTable, PageContainer } from '@ant-design/pro-components';
import {
  BellOutlined,
  DollarOutlined,
  InboxOutlined,
  MessageOutlined,
  ReloadOutlined,
  RollbackOutlined,
  ShopOutlined,
  StarOutlined,
  TeamOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { useNavigate } from '@umijs/max';
import { useHub } from '@/context';
import { ackAlerts, fetchTrends } from '@/services/api';
import { usePoll } from '@/hooks';
import type { Shop } from '@/types';
import {
  apiErrorHint,
  fmtMoney,
  fmtNum,
  shopAds,
  shopChat,
  shopErp,
  shopOrders,
  shopRatings,
  shopReturns,
  timeAgo,
} from '@/utils';
import {
  DeltaTag,
  EmptyBlock,
  KpiGrid,
  MetricNum,
  OnlineBadge,
  SeverityTag,
  ShopCell,
  StatCard,
} from '@/components/common';
import ComboChart from '@/components/ComboChart';

const { Text } = Typography;

export default function Overview() {
  const navigate = useNavigate();
  const { scopedShops, selectedShopKey, selectedShop, overview, loading, refresh, setSelectedShopKey } = useHub();
  const totals = overview?.totals;
  const alerts = overview?.alerts || [];

  const trends = usePoll(
    () =>
      fetchTrends({
        names: ['chat.unread', 'returns.merchant', 'ratings.unreplied', 'ads.cost'],
        shopKey: selectedShopKey || undefined,
        from: Date.now() - 24 * 3600 * 1000,
        to: Date.now(),
        bucketMs: 30 * 60 * 1000,
      }),
    [selectedShopKey],
    0,
    true,
    ['ingest']
  );

  // 待处理负载：堆叠柱（三项）+ 折线（每 30 分钟的合计）
  const loadBuckets = useMemo(() => {
    const s = trends.data?.series || {};
    const keys: Array<[string, number[]]> = [
      ['chat.unread', []],
      ['returns.merchant', []],
      ['ratings.unreplied', []],
    ];
    const tsSet = new Set<number>();
    keys.forEach(([k]) => (s[k] || []).forEach((p: any) => tsSet.add(Number(p.ts))));
    const all = [...tsSet].sort((a, b) => a - b);
    const val = (k: string, ts: number) => {
      const p = (s[k] || []).find((x: any) => Number(x.ts) === ts);
      return p ? Number(p.value) || 0 : 0;
    };
    const chat = all.map((ts) => val('chat.unread', ts));
    const returns = all.map((ts) => val('returns.merchant', ts));
    const ratings = all.map((ts) => val('ratings.unreplied', ts));
    return {
      cats: all.map((ts) =>
        new Date(ts).toLocaleString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
      ),
      chat,
      returns,
      ratings,
      total: all.map((_, i) => chat[i] + returns[i] + ratings[i]),
    };
  }, [trends.data]);

  // 广告花费：柱（每 30 分钟）+ 折线（24 小时累计，右轴）
  const adsBuckets = useMemo(() => {
    const s = trends.data?.series || {};
    const pts = (s['ads.cost'] || []).slice().sort((a: any, b: any) => Number(a.ts) - Number(b.ts));
    let acc = 0;
    return {
      cats: pts.map((p: any) =>
        new Date(Number(p.ts)).toLocaleString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
      ),
      cost: pts.map((p: any) => Number(p.value) || 0),
      cum: pts.map((p: any) => (acc += Number(p.value) || 0)),
    };
  }, [trends.data]);

  const ack = async (keys: string[]) => {
    if (!keys.length) return;
    try {
      await ackAlerts(keys);
      await refresh();
    } catch (e: any) {
      message.error(`标记已读失败：${(e && e.message) || e}`);
    }
  };

  const highCount = alerts.filter((a) => a.severity === 'high').length;
  const byCurrency = totals?.ordersByCurrency || [];
  const primaryCurrency = byCurrency[0] || null;
  const otherCurrencies = byCurrency.slice(1);

  const columns = [
    {
      title: '店铺',
      dataIndex: 'shop_name',
      key: 'shop',
      width: 200,
      fixed: 'left' as const,
      render: (_: any, s: Shop) => <ShopCell shop={s} />,
    },
    {
      title: '状态',
      key: 'status',
      width: 74,
      render: (_: any, s: Shop) => <OnlineBadge online={s.online} lastSeen={s.last_seen} />,
    },
    {
      title: '未读消息',
      key: 'chat',
      width: 84,
      align: 'right' as const,
      sorter: (a: Shop, b: Shop) => shopChat(a).total - shopChat(b).total,
      render: (_: any, s: Shop) => {
        const n = shopChat(s).total;
        return <MetricNum value={n} danger={n > 0} />;
      },
    },
    {
      title: '售后 商家/平台',
      key: 'returns',
      width: 118,
      align: 'right' as const,
      render: (_: any, s: Shop) => {
        const r = shopReturns(s);
        return (
          <Space size={4}>
            <MetricNum value={r.merchant} danger={r.unread > 0} />
            <Text type="secondary">/</Text>
            <MetricNum value={r.platform} danger={r.unread > 0} />
            {r.unread > 0 ? <Tag color="red">新 {r.unread}</Tag> : null}
          </Space>
        );
      },
    },
    {
      title: '待回复评价',
      key: 'ratings',
      width: 112,
      align: 'right' as const,
      sorter: (a: Shop, b: Shop) => shopRatings(a).count - shopRatings(b).count,
      render: (_: any, s: Shop) => {
        const n = shopRatings(s).count;
        return <MetricNum value={n} warning={n > 0} />;
      },
    },
    {
      title: '今日 GMV / 单',
      key: 'orders',
      width: 126,
      align: 'right' as const,
      render: (_: any, s: Shop) => {
        const o = shopOrders(s);
        if (!o || !o.ok) return <Text type="secondary">—</Text>;
        return (
          <Space direction="vertical" size={0} align="end">
            <Text strong>{fmtNum(o.today?.gmv)} <Text type="secondary" style={{ fontSize: 14 }}>{o.currency || ''}</Text></Text>
            <Text type="secondary" style={{ fontSize: 14 }}>{Math.round(Number(o.today?.count) || 0)} 单</Text>
          </Space>
        );
      },
    },
    {
      title: '广告花费 / ROI',
      key: 'ads',
      width: 124,
      align: 'right' as const,
      render: (_: any, s: Shop) => {
        const ads = shopAds(s);
        if (!ads) return <Text type="secondary">—</Text>;
        if (ads.error) {
          return (
            <Text type="secondary" title={apiErrorHint(ads.error)}>
              未读取
            </Text>
          );
        }
        return (
          <Space direction="vertical" size={0} align="end">
            <Text strong>{fmtMoney(ads.cost)} <Text type="secondary" style={{ fontSize: 14 }}>USD</Text></Text>
            <Text type="secondary" style={{ fontSize: 14 }}>ROI {fmtNum(ads.roi)}</Text>
          </Space>
        );
      },
    },
    {
      title: '妙手待打单',
      key: 'erp',
      width: 88,
      align: 'right' as const,
      render: (_: any, s: Shop) => {
        const erp = shopErp(s);
        return erp ? <MetricNum value={Number(erp['待打单']) || 0} warning={(Number(erp['待打单']) || 0) > 0} /> : <Text type="secondary">—</Text>;
      },
    },
    {
      title: '最近同步',
      key: 'seen',
      width: 84,
      render: (_: any, s: Shop) => <Text type="secondary">{timeAgo(s.last_seen)}</Text>,
    },
  ];

  return (
    <PageContainer title={false}>
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard
            title="店铺在线"
            value={totals ? `${totals.online}` : '—'}
            suffix={totals ? `/ ${totals.shops} 家` : ''}
            icon={<ShopOutlined />}
            footer={totals ? `${totals.offline} 家离线（超过 5 分钟未上报）` : '—'}
            loading={loading && !overview}
          />
          <StatCard
            title={primaryCurrency && otherCurrencies.length ? `今日 GMV · ${primaryCurrency.currency}` : '今日 GMV'}
            value={fmtNum(primaryCurrency ? primaryCurrency.todayGmv : totals?.ordersTodayGmv)}
            suffix={primaryCurrency ? primaryCurrency.currency : ''}
            icon={<DollarOutlined />}
            accent="#16a34a"
            footer={
              totals ? (
                otherCurrencies.length ? (
                  <>{fmtNum(totals.ordersTodayCount)} 单 · 另有 {otherCurrencies.map((c) => `${c.currency} ${fmtNum(c.todayGmv)}`).join(' / ')}</>
                ) : (
                  <Space size={4}>
                    <span>{fmtNum(totals.ordersTodayCount)} 单</span>
                    <DeltaTag now={primaryCurrency ? primaryCurrency.todayGmv : totals.ordersTodayGmv} prev={primaryCurrency ? primaryCurrency.yesterdayGmv : totals.ordersYesterdayGmv} />
                  </Space>
                )
              ) : '—'
            }
            loading={loading && !overview}
          />
          <StatCard
            title="今日广告花费"
            value={fmtMoney(totals?.adsCost)}
            suffix="USD"
            icon={<ThunderboltOutlined />}
            accent="#1677ff"
            footer={totals ? `${totals.adsShops} 店有数据 · ROI ${fmtNum(totals.adsRoas)} · ${fmtNum(totals.adsOrders)} 单` : '—'}
            loading={loading && !overview}
          />
          <StatCard
            title="需要关注"
            value={alerts.length}
            suffix="项"
            icon={<BellOutlined />}
            accent={highCount ? '#ff4d4f' : '#faad14'}
            footer={highCount ? `${highCount} 项紧急待处理` : '暂无紧急事项'}
            loading={loading && !overview}
            onClick={() => {
              const el = document.getElementById('alert-panel');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
          />
          <StatCard
            title="客户未读消息"
            value={fmtNum(totals?.chatUnread)}
            suffix="条"
            icon={<MessageOutlined />}
            accent="#ff4d4f"
            footer={totals ? `${totals.chatShops} 家店铺已上报聊天数据` : '—'}
          />
          <StatCard
            title="售后工单"
            value={fmtNum((totals?.returnsMerchant || 0) + (totals?.returnsPlatform || 0))}
            suffix="单"
            icon={<RollbackOutlined />}
            accent="#faad14"
            footer={totals ? `待商家 ${totals.returnsMerchant} · 待客户 ${totals.returnsPlatform}${totals.returnsUnread ? ` · 新增 ${totals.returnsUnread}` : ''}` : '—'}
          />
          <StatCard
            title="待回复评价"
            value={fmtNum(totals?.ratingsUnreplied)}
            suffix="条"
            icon={<StarOutlined />}
            accent="#d97706"
            footer={totals ? `${totals.ratingsShops} 家店铺有评价上报` : '—'}
          />
          <StatCard
            title="妙手待打单"
            value={fmtNum(totals?.erpWaitProcess)}
            suffix="单"
            icon={<InboxOutlined />}
            accent="#7c3aed"
            footer={totals ? `待发货 ${totals.erpWaitShip} · 交运 ${totals.erpSubmitPlatform} · 已发货 ${totals.erpWaitReceiverConfirm}` : '—'}
          />
        </KpiGrid>

        <ProCard
          title="店铺矩阵"
          bordered
          extra={
            <Space>
              <Text type="secondary" style={{ fontSize: 14 }}>点击店铺名进入详情</Text>
              <Button type="link" icon={<ReloadOutlined />} onClick={() => refresh()}>刷新</Button>
            </Space>
          }
          bodyStyle={{ padding: 0 }}
        >
          <ProTable<Shop>
            rowKey="shop_key"
            size="middle"
            columns={columns as any}
            dataSource={scopedShops}
            pagination={false}
            search={false}
            options={false}
            scroll={{ x: 1010 }}
            locale={{
              emptyText: (
                <EmptyBlock
                  title="还没有店铺上报数据"
                  description="在任意已安装 NOMO 插件的浏览器中打开 TikTok 卖家后台，插件会自动把店铺注册到这里。"
                />
              ),
            }}
          />
        </ProCard>

        <Row gutter={[12, 12]}>
          <Col xs={24} xl={8}>
            <ProCard
              bordered
              id="alert-panel"
              title={
                <Space>
                  <BellOutlined />
                  需要关注
                </Space>
              }
              extra={
                <Space size={8}>
                  <Text type="secondary">{alerts.length} 项</Text>
                  <Button
                    type="link"
                    size="small"
                    disabled={!alerts.length}
                    onClick={() => ack(alerts.map((a) => a.key || '').filter(Boolean))}
                    style={{ paddingInline: 0 }}
                  >
                    全部已读
                  </Button>
                </Space>
              }
              bodyStyle={{ padding: '4px 8px' }}
              style={{ height: '100%' }}
            >
              {alerts.length ? (
                <div style={{ maxHeight: 560, overflowY: 'auto' }}>
                  <ProList<any>
                    rowKey={(a) => a.key || `${a.shopKey}-${a.type}-${a.title}`}
                    dataSource={alerts}
                    pagination={false}
                    split
                    onRow={(a) => ({
                      style: { cursor: 'pointer' },
                      onClick: () => {
                        setSelectedShopKey(a.shopKey);
                        let path = '/overview';
                        try {
                          path = new URL(a.link || '/overview', window.location.origin).pathname;
                        } catch {
                          /* ignore */
                        }
                        navigate(path);
                      },
                    })}
                    metas={{
                      title: {
                        render: (_: any, a: any) => (
                          <Space size={6} wrap>
                            <SeverityTag severity={a.severity} />
                            <Text type="secondary" style={{ fontSize: 14 }}>{a.shopName}</Text>
                            <Text type="secondary" style={{ fontSize: 14 }}>{timeAgo(a.ts)}</Text>
                          </Space>
                        ),
                      },
                      description: {
                        render: (_: any, a: any) => (
                          <Space direction="vertical" size={2}>
                            <Text strong>{a.title}</Text>
                            {a.detail ? <Text type="secondary" style={{ fontSize: 14 }}>{a.detail}</Text> : null}
                          </Space>
                        ),
                      },
                      actions: {
                        render: (_: any, a: any) => [
                          <Button
                            key="read"
                            type="link"
                            size="small"
                            onClick={(e) => {
                              e.stopPropagation();
                              ack([a.key].filter(Boolean));
                            }}
                          >
                            已读
                          </Button>,
                        ],
                      },
                    }}
                  />
                </div>
              ) : (
                <EmptyBlock title="暂无待处理提醒" description="店铺状态良好，继续观察即可" />
              )}
            </ProCard>
          </Col>
          <Col xs={24} xl={16}>
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <ProCard
                bordered
                title="待处理负载趋势（24 小时）"
                extra={<Text type="secondary" style={{ fontSize: 14 }}>{selectedShopKey ? '当前店铺' : '全部店铺'} · 按 30 分钟汇总</Text>}
              >
                <ComboChart
                  categories={loadBuckets.cats}
                  bars={[
                    { key: 'chat', label: '客户未读', color: '#ff4d4f', data: loadBuckets.chat },
                    { key: 'returns', label: '售后待处理', color: '#faad14', data: loadBuckets.returns },
                    { key: 'ratings', label: '待回复评价', color: '#7c3aed', data: loadBuckets.ratings },
                  ]}
                  lines={[{ key: 'total', label: '合计', color: '#1677ff', data: loadBuckets.total }]}
                  height={230}
                  formatValue={(v) => fmtNum(v, 0)}
                />
              </ProCard>
              <ProCard bordered title="广告花费趋势（24 小时）" extra={<Text type="secondary" style={{ fontSize: 14 }}>{selectedShopKey ? '当前店铺' : '全部店铺'} · 柱为每 30 分钟花费，线为累计</Text>}>
                <ComboChart
                  categories={adsBuckets.cats}
                  bars={[{ key: 'cost', label: '广告花费', color: '#1677ff', data: adsBuckets.cost }]}
                  lines={[
                    { key: 'cum', label: '累计花费', color: '#f59e0b', data: adsBuckets.cum, axis: 'right' },
                  ]}
                  height={230}
                  formatValue={(v) => `$${fmtNum(v)}`}
                />
              </ProCard>
            </Space>
          </Col>
        </Row>

        <ProCard title="快捷入口" bordered>
          <Row gutter={[12, 12]}>
            {[
              { name: '店铺管理', desc: '查看全部店铺状态与详情', icon: <TeamOutlined />, path: '/shops' },
              { name: '经营分析', desc: 'GMV / 订单 / 热卖商品', icon: <DollarOutlined />, path: '/analytics' },
              { name: '客户消息', desc: '跨店未读消息汇总', icon: <MessageOutlined />, path: '/chat' },
              { name: '售后工单', desc: '待商家 / 待客户处理', icon: <RollbackOutlined />, path: '/returns' },
              { name: '评价管理', desc: '未回复评价与图片', icon: <StarOutlined />, path: '/ratings' },
              { name: '妙手 ERP', desc: '订单队列与增强开关', icon: <InboxOutlined />, path: '/erp' },
            ].map((q) => (
              <Col xs={24} sm={12} xl={4} key={q.path}>
                <ProCard hoverable bordered onClick={() => navigate(q.path)} bodyStyle={{ padding: 12 }}>
                  <Space>
                    <Button type="primary" shape="circle" icon={q.icon} />
                    <Space direction="vertical" size={0}>
                      <Text strong>{q.name}</Text>
                      <Text type="secondary" style={{ fontSize: 14 }}>{q.desc}</Text>
                    </Space>
                  </Space>
                </ProCard>
              </Col>
            ))}
          </Row>
        </ProCard>
      </Space>
    </PageContainer>
  );
}
