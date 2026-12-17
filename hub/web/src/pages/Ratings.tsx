import React, { useMemo, useState } from 'react';
import { Avatar, Button, Col, Flex, Image, Rate, Row, Segmented, Space, Typography } from 'antd';
import { ExportOutlined, ReloadOutlined, SendOutlined, StarOutlined } from '@ant-design/icons';
import { PageContainer, ProCard } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { shopRatings, timeAgo } from '@/utils';
import { EmptyBlock, KpiGrid, ShopCell, StatCard } from '@/components/common';

const { Text } = Typography;

export default function Ratings() {
  const { scopedShops, selectedShopKey, runCommand } = useHub();
  const [starFilter, setStarFilter] = useState<string>('all');

  const allItems = useMemo(() => {
    const out: Array<{ key: string; shop: any; item: any }> = [];
    for (const shop of scopedShops) {
      const r = shopRatings(shop);
      r.items.forEach((item: any, i: number) => {
        out.push({ key: `${shop.shop_key}:${item.id || i}`, shop, item });
      });
    }
    return out.sort((a, b) => Number(b.item.reviewTime || 0) - Number(a.item.reviewTime || 0));
  }, [scopedShops]);

  const filtered = useMemo(() => {
    if (starFilter === 'all') return allItems;
    if (starFilter === 'low') return allItems.filter((x) => Number(x.item.star) <= 2);
    if (starFilter === 'unfinished') return allItems.filter((x) => !x.item.text);
    return allItems;
  }, [allItems, starFilter]);

  const total = scopedShops.reduce((s, x) => s + shopRatings(x).count, 0);
  const withItems = scopedShops.filter((s) => shopRatings(s).items.length > 0).length;
  const lowStar = allItems.filter((x) => Number(x.item.star) <= 2).length;
  const lastSync = Math.max(0, ...scopedShops.map((s) => shopRatings(s).ts || 0));

  const refreshScope = () => {
    if (selectedShopKey) runCommand({ shopKey: selectedShopKey, type: 'refresh' });
    else if (scopedShops.length) runCommand({ shopKeys: scopedShops.map((s) => s.shop_key), type: 'refresh' });
  };

  return (
    <PageContainer
      title={false}
      extra={
        <Space>
          <Button icon={<ReloadOutlined />} onClick={refreshScope} disabled={!scopedShops.length}>刷新评价</Button>
          <Button
            icon={<SendOutlined />}
            onClick={() => {
              if (selectedShopKey) runCommand({ shopKey: selectedShopKey, type: 'ratings-test-card' });
              else if (scopedShops.length) runCommand({ shopKeys: scopedShops.map((s) => s.shop_key), type: 'ratings-test-card' });
            }}
            disabled={!scopedShops.length}
          >
            发送测试评价卡片
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="待回复评价" value={total} suffix="条" icon={<StarOutlined />} accent="#d97706" />
          <StatCard title="低星评价（≤2 星）" value={lowStar} suffix="条" accent="#ff4d4f" footer="建议优先处理" />
          <StatCard title="已上报明细" value={allItems.length} suffix="条" accent="#7c3aed" footer={`${withItems} 家店铺包含明细`} />
          <StatCard title="最近同步" value={lastSync ? timeAgo(lastSync) : '—'} />
        </KpiGrid>

        <ProCard
          bordered
          title="评价列表"
          extra={<Text type="secondary">插件推送数据时自动刷新</Text>}
          bodyStyle={{ paddingTop: 16 }}
        >
          <Flex style={{ marginBottom: 16 }}>
            <Segmented
              value={starFilter}
              onChange={(v) => setStarFilter(String(v))}
              options={[
                { label: `全部 (${allItems.length})`, value: 'all' },
                { label: `低星 (${lowStar})`, value: 'low' },
                { label: '无文字', value: 'unfinished' },
              ]}
            />
          </Flex>
          {filtered.length ? (
            <Row gutter={[12, 12]}>
              {filtered.map(({ key, shop, item }) => {
                const star = Math.max(1, Math.min(5, Number(item.star) || 0));
                const time = Number(item.reviewTime || 0);
                const ms = time > 1e12 ? time : time * 1000;
                return (
                  <Col key={key} xs={24} md={12} xl={8}>
                    <ProCard bordered style={{ height: '100%' }} bodyStyle={{ padding: 14 }}>
                      <Space direction="vertical" size={10} style={{ width: '100%' }}>
                        <Flex justify="space-between" align="center">
                          <ShopCell shop={shop} showId={false} />
                          <Text type="secondary">{ms ? timeAgo(ms) : '—'}</Text>
                        </Flex>
                        <Flex gap={10} align="center">
                          {item.productImg ? (
                            <Image src={item.productImg} width={56} height={56} fallback="" style={{ objectFit: 'cover', borderRadius: 8 }} />
                          ) : (
                            <Avatar shape="square" size={56} style={{ background: '#f3edff', color: '#7c3aed' }} icon={<StarOutlined />} />
                          )}
                          <Space direction="vertical" size={2} style={{ minWidth: 0, flex: 1 }}>
                            <Text strong ellipsis>{item.product || '未知商品'}</Text>
                            <Text type="secondary" ellipsis>{item.sku || '—'}</Text>
                            <Space size={6}>
                              <Rate disabled value={star} style={{ fontSize: 14 }} />
                              {item.user ? <Text type="secondary">用户：{item.user}</Text> : null}
                            </Space>
                          </Space>
                        </Flex>
                        <ProCard bordered bodyStyle={{ padding: '8px 10px', background: '#fafafa' }}>
                          <Text>{item.text || '（无文字评价）'}</Text>
                        </ProCard>
                        {Array.isArray(item.images) && item.images.length ? (
                          <Image.PreviewGroup>
                            <Space size={6} wrap>
                              {item.images.slice(0, 3).map((img: string, i: number) => (
                                <Image key={i} src={img} width={64} height={64} style={{ objectFit: 'cover', borderRadius: 8 }} fallback="" />
                              ))}
                            </Space>
                          </Image.PreviewGroup>
                        ) : null}
                        <Flex justify="space-between" align="center">
                          <Text type="secondary" copyable={!!item.orderId}>{item.orderId ? `订单 ${item.orderId}` : ''}</Text>
                          <Text strong>{item.orderTotal || ''}</Text>
                        </Flex>
                      </Space>
                    </ProCard>
                  </Col>
                );
              })}
            </Row>
          ) : (
            <EmptyBlock
              title={allItems.length ? '当前筛选下没有评价' : '暂无待回复评价'}
              description="扩展会在每次轮询时把最多 20 条未回复评价同步到中台"
            />
          )}
        </ProCard>
      </Space>
    </PageContainer>
  );
}
