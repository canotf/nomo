import React, { useEffect, useMemo, useState } from 'react';
import { Avatar, Button, Col, Image, Progress, Row, Select, Space, Table, Tag, Typography } from 'antd';
import { BarChartOutlined, ReloadOutlined } from '@ant-design/icons';
import { PageContainer, ProCard, ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import type { Shop } from '@/types';
import { fmtMoney, fmtNum, shopOrders, timeAgo } from '@/utils';
import { DeltaTag, EmptyBlock, HourlyChart, KpiGrid, MiniBars, ShopCell, StatCard } from '@/components/common';

const { Text } = Typography;

interface OrderRow {
  shop: Shop;
  orders: any;
  ts: number;
}

export default function Analytics() {
  const { scopedShops, selectedShopKey, runCommand } = useHub();
  const [currency, setCurrency] = useState('');

  const allRows: OrderRow[] = useMemo(
    () =>
      scopedShops
        .map((shop) => ({
          shop,
          orders: shopOrders(shop),
          ts: shop.snapshots?.['orders.snapshot']?.ts || shop.snapshots?.['dashboard.snapshot']?.ts || 0,
        }))
        .filter((r) => r.orders && r.orders.ok),
    [scopedShops]
  );

  const currencies = useMemo(
    () => [...new Set(allRows.map((r) => String(r.orders.currency || '—')))],
    [allRows]
  );

  useEffect(() => {
    if (currencies.length && !currencies.includes(currency)) setCurrency(currencies[0]);
  }, [currencies, currency]);

  const rows: OrderRow[] = useMemo(
    () => (currency ? allRows.filter((r) => String(r.orders.currency || '—') === currency) : allRows),
    [allRows, currency]
  );

  const agg = useMemo(() => {
    const today = { count: 0, gmv: 0 };
    const yesterday = { count: 0, gmv: 0 };
    const hourlyMap = new Map<number, { hour: number; gmv: number; orders: number }>();
    const statusMap = new Map<string, number>();
    const cancelDaysMap = new Map<string, { key: string; label: string; count: number }>();
    let cancelTotal = 0;
    let cancelLast7 = 0;
    let cancelToday = 0;
    const reasons = new Map<string, number>();
    const productMap = new Map<string, any>();

    for (const r of rows) {
      const o = r.orders;
      today.gmv += Number(o.today?.gmv) || 0;
      today.count += Number(o.today?.count) || 0;
      yesterday.gmv += Number(o.yesterday?.gmv) || 0;
      yesterday.count += Number(o.yesterday?.count) || 0;
      (o.hourly || []).forEach((h: any) => {
        const hour = Number(h.hour) || 0;
        const cur = hourlyMap.get(hour) || { hour, gmv: 0, orders: 0 };
        cur.gmv += Number(h.gmv) || 0;
        cur.orders += Number(h.orders) || 0;
        hourlyMap.set(hour, cur);
      });
      (o.status || []).forEach((st: any) => {
        const name = st.name || '其他';
        statusMap.set(name, (statusMap.get(name) || 0) + (Number(st.count) || 0));
      });
      const c = o.cancelled || {};
      cancelTotal += Number(c.total) || 0;
      cancelLast7 += Number(c.last7) || 0;
      cancelToday += Number(c.today) || 0;
      (c.days || []).forEach((d: any) => {
        const key = d.key || d.label;
        const cur = cancelDaysMap.get(key) || { key, label: d.label || key, count: 0 };
        cur.count += Number(d.count) || 0;
        cancelDaysMap.set(key, cur);
      });
      if (c.topReason && c.topReason.name) {
        reasons.set(c.topReason.name, (reasons.get(c.topReason.name) || 0) + (Number(c.topReason.count) || 0));
      }
      (o.topProducts || []).forEach((p: any) => {
        const id = String(p.id || p.title || '');
        if (!id) return;
        const cur = productMap.get(id) || {
          id,
          title: p.title || '',
          sku: p.sku || '',
          img: p.img || '',
          units: 0,
          gmv: 0,
        };
        cur.units += Number(p.units) || 0;
        cur.gmv += Number(p.gmv) || 0;
        if (!cur.img && p.img) cur.img = p.img;
        productMap.set(id, cur);
      });
    }

    const hourly = Array.from({ length: 24 }, (_, hour) => hourlyMap.get(hour) || { hour, gmv: 0, orders: 0 });
    const status = [...statusMap.entries()].map(([name, count]) => ({ name, count }));
    const cancelDays = [...cancelDaysMap.values()].sort((a, b) => String(a.key).localeCompare(String(b.key)));
    const topReason = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0];
    const topProducts = [...productMap.values()].sort((a, b) => b.gmv - a.gmv).slice(0, 12);
    return {
      today,
      yesterday,
      hourly,
      status,
      cancel: {
        total: cancelTotal,
        last7: cancelLast7,
        today: cancelToday,
        days: cancelDays,
        topReason: topReason ? { name: topReason[0], count: topReason[1] } : null,
      },
      topProducts,
    };
  }, [rows]);

  const avgOrder = agg.today.count > 0 ? agg.today.gmv / agg.today.count : 0;
  const displayCurrency = currency || '—';
  const lastSync = Math.max(0, ...rows.map((r) => r.ts));

  const refreshScope = () => {
    if (selectedShopKey) runCommand({ shopKey: selectedShopKey, type: 'refresh' });
    else if (scopedShops.length) runCommand({ shopKeys: scopedShops.map((s) => s.shop_key), type: 'refresh' });
  };

  const productColumns: any[] = [
    {
      title: '商品',
      key: 'product',
      render: (_: any, r: any) => (
        <Space>
          {r.img ? (
            <Image src={r.img} width={40} height={40} fallback="" style={{ objectFit: 'cover', borderRadius: 6 }} />
          ) : (
            <Avatar shape="square" size={40} icon={<BarChartOutlined />} />
          )}
          <Space direction="vertical" size={0}>
            <Text strong>{r.title || r.id}</Text>
            <Text type="secondary" style={{ fontSize: 14 }}>{r.sku || ''}</Text>
          </Space>
        </Space>
      ),
    },
    {
      title: '件数',
      dataIndex: 'units',
      width: 90,
      align: 'right',
      sorter: (a: any, b: any) => a.units - b.units,
      render: (_: any, r: any) => fmtNum(r.units),
    },
    {
      title: 'GMV',
      dataIndex: 'gmv',
      width: 140,
      align: 'right',
      sorter: (a: any, b: any) => a.gmv - b.gmv,
      render: (_: any, r: any) => <Text strong>{fmtMoney(r.gmv, displayCurrency)}</Text>,
    },
  ];

  const shopColumns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 230,
      render: (_: any, r: OrderRow) => <ShopCell shop={r.shop} />,
    },
    {
      title: '今日 GMV',
      key: 'todayGmv',
      align: 'right',
      sorter: (a: OrderRow, b: OrderRow) => Number(a.orders.today?.gmv || 0) - Number(b.orders.today?.gmv || 0),
      render: (_: any, r: OrderRow) => (
        <Text strong>
          {fmtNum(r.orders.today?.gmv)} <Text type="secondary" style={{ fontSize: 14 }}>{r.orders.currency || ''}</Text>
        </Text>
      ),
    },
    {
      title: '今日订单',
      key: 'todayCount',
      align: 'right',
      sorter: (a: OrderRow, b: OrderRow) => Number(a.orders.today?.count || 0) - Number(b.orders.today?.count || 0),
      render: (_: any, r: OrderRow) => fmtNum(r.orders.today?.count),
    },
    {
      title: '昨日 GMV',
      key: 'yGmv',
      align: 'right',
      render: (_: any, r: OrderRow) => fmtNum(r.orders.yesterday?.gmv),
    },
    {
      title: '环比',
      key: 'delta',
      align: 'right',
      render: (_: any, r: OrderRow) => (
        <DeltaTag now={Number(r.orders.today?.gmv) || 0} prev={Number(r.orders.yesterday?.gmv) || 0} />
      ),
    },
    {
      title: '数据来源',
      key: 'source',
      width: 110,
      render: (_: any, r: OrderRow) => <Tag color={r.orders.source === 'tk' ? 'purple' : 'blue'}>{r.orders.source === 'tk' ? 'TikTok' : '妙手 ERP'}</Tag>,
    },
    {
      title: '已取消（近 7 天）',
      key: 'cancel',
      width: 140,
      align: 'right',
      render: (_: any, r: OrderRow) => fmtNum(r.orders.cancelled?.last7),
    },
    {
      title: '同步时间',
      key: 'ts',
      width: 100,
      render: (_: any, r: OrderRow) => <Text type="secondary">{timeAgo(r.ts)}</Text>,
    },
  ];

  const statusColors: Record<string, string> = {
    待付款: '#8c8c8c',
    待发货: '#1677ff',
    已发货: '#faad14',
    已完成: '#52c41a',
    已取消: '#ff4d4f',
    待处理: '#7c3aed',
  };
  const statusTotal = agg.status.reduce((s, x: any) => s + (Number(x.count) || 0), 0);

  return (
    <PageContainer
      title="经营分析"
      subTitle="TikTok 优先 / 妙手回退的今日订单、小时趋势、状态分布、取消分析与热卖商品"
      extra={
        <Space>
          {currencies.length > 1 ? (
            <Select
              value={currency}
              onChange={setCurrency}
              style={{ width: 130 }}
              options={currencies.map((c) => ({ value: c, label: `币种：${c}` }))}
            />
          ) : null}
          <Button icon={<ReloadOutlined />} onClick={refreshScope} disabled={!scopedShops.length}>刷新数据</Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard
            title="今日 GMV"
            value={fmtNum(agg.today.gmv)}
            suffix={displayCurrency}
            icon={<BarChartOutlined />}
            accent="#7c3aed"
            footer={<DeltaTag now={agg.today.gmv} prev={agg.yesterday.gmv} />}
          />
          <StatCard
            title="今日订单"
            value={fmtNum(agg.today.count)}
            suffix="单"
            accent="#1677ff"
            footer={<DeltaTag now={agg.today.count} prev={agg.yesterday.count} />}
          />
          <StatCard
            title="客单价"
            value={fmtNum(avgOrder)}
            suffix={displayCurrency}
            accent="#16a34a"
            footer={`昨日 ${fmtNum(agg.yesterday.count > 0 ? agg.yesterday.gmv / agg.yesterday.count : 0)}`}
          />
          <StatCard
            title="近 7 天取消订单"
            value={fmtNum(agg.cancel.last7)}
            suffix="单"
            accent="#ff4d4f"
            footer={agg.cancel.topReason ? `主要原因：${agg.cancel.topReason.name}（${agg.cancel.topReason.count}）` : `今日取消 ${agg.cancel.today} 单`}
          />
        </KpiGrid>

        {!rows.length ? (
          <ProCard bordered>
            <EmptyBlock
              title="暂无订单快照"
              description="订单数据来自扩展每 10 分钟同步的经营快照；请确认已登录卖家后台，或在店铺管理中点击「刷新」指令"
            />
          </ProCard>
        ) : (
          <>
            <Row gutter={[12, 12]}>
              <Col xs={24} xl={16}>
                <ProCard bordered title="今日小时 GMV / 订单趋势" extra={<Text type="secondary" style={{ fontSize: 14 }}>按本机时区统计</Text>} style={{ height: '100%' }}>
                  <HourlyChart hourly={agg.hourly} currency={displayCurrency} />
                </ProCard>
              </Col>
              <Col xs={24} xl={8}>
                <ProCard bordered title="订单状态分布" extra={<Text type="secondary" style={{ fontSize: 14 }}>{statusTotal} 单</Text>} style={{ height: '100%' }}>
                  <Space direction="vertical" size={12} style={{ width: '100%' }}>
                    {agg.status.map((st: any) => {
                      const pct = statusTotal > 0 ? Math.round((Number(st.count) / statusTotal) * 100) : 0;
                      return (
                        <Space key={st.name} direction="vertical" size={2} style={{ width: '100%' }}>
                          <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                            <Text>{st.name}</Text>
                            <Text strong>{fmtNum(st.count)}</Text>
                          </Space>
                          <Progress percent={pct} showInfo={false} strokeColor={statusColors[st.name] || '#7c3aed'} size="small" />
                        </Space>
                      );
                    })}
                  </Space>
                </ProCard>
              </Col>
            </Row>

            <Row gutter={[12, 12]}>
              <Col xs={24} xl={9}>
                <ProCard bordered title="取消订单近 7 天趋势" extra={<Tag>{agg.cancel.today} 单今日取消</Tag>} style={{ height: '100%' }}>
                  {agg.cancel.days.length ? (
                    <Space direction="vertical" size={12} style={{ width: '100%' }}>
                      <MiniBars
                        values={agg.cancel.days.map((d: any) => d.count)}
                        labels={agg.cancel.days.map((d: any) => d.label)}
                        height={130}
                      />
                      <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                        <Text type="secondary">累计取消总数</Text>
                        <Text strong style={{ fontSize: 18 }}>{fmtNum(agg.cancel.total)}</Text>
                      </Space>
                    </Space>
                  ) : (
                    <EmptyBlock title="暂无取消订单数据" />
                  )}
                </ProCard>
              </Col>
              <Col xs={24} xl={15}>
                <ProCard bordered title="今日热卖商品" extra={<Text type="secondary" style={{ fontSize: 14 }}>按 GMV 排序 · Top {agg.topProducts.length}</Text>} bodyStyle={{ padding: 0 }}>
                  <ProTable
                    rowKey="id"
                    columns={productColumns}
                    dataSource={agg.topProducts}
                    search={false}
                    options={false}
                    pagination={false}
                    size="middle"
                    locale={{ emptyText: <EmptyBlock title="今日暂无成交商品" /> }}
                  />
                </ProCard>
              </Col>
            </Row>

            <ProCard
              bordered
              title="店铺经营对比"
              extra={lastSync ? <Text type="secondary" style={{ fontSize: 14 }}>最近同步 {timeAgo(lastSync)}</Text> : null}
              bodyStyle={{ padding: 0 }}
            >
              <ProTable
                rowKey={(r: OrderRow) => r.shop.shop_key}
                columns={shopColumns}
                dataSource={allRows}
                search={false}
                options={false}
                pagination={false}
                scroll={{ x: 1000 }}
              />
            </ProCard>
          </>
        )}
      </Space>
    </PageContainer>
  );
}
