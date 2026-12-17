import React from 'react';
import { Button, Col, Empty, Row, Space, Tag, Typography } from 'antd';
import { ClockCircleOutlined, GlobalOutlined, ReloadOutlined } from '@ant-design/icons';
import { PageContainer, ProCard } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { ShopAvatar } from '@/components/common';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { fmtDateTime, regionLabel, shopName, timeAgo } from '@/utils';
import type { Shop } from '@/types';

const { Text } = Typography;

function IdField({ label, value }: { label: string; value?: any }) {
  const text = value == null || value === '' ? '' : String(value);
  return (
    <div
      style={{
        background: '#faf9ff',
        border: '1px solid #f0edf8',
        borderRadius: 8,
        padding: '8px 10px',
        minWidth: 0,
      }}
    >
      <div style={{ fontSize: 12, color: '#8b93a7', marginBottom: 2 }}>{label}</div>
      {text ? (
        <Text
          copyable={{ text, tooltips: '复制' }}
          style={{
            fontSize: 13,
            wordBreak: 'break-all',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          }}
        >
          {text}
        </Text>
      ) : (
        <Text type="secondary">—</Text>
      )}
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '5px 0', minWidth: 0 }}>
      <span style={{ width: 88, flex: 'none', fontSize: 13, color: '#8b93a7' }}>{label}</span>
      <div style={{ minWidth: 0, flex: 1, fontSize: 13, color: '#4b5563', wordBreak: 'break-word' }}>{children}</div>
    </div>
  );
}

function ConnectedShopCard({ shop }: { shop: Shop }) {
  const p = shop.profile || {};
  const regionCode = String(p.region || shop.region || p.sellerRegion || '');
  const regionName = String(p.regionName || '');
  const sellerMap = Array.isArray(p.sellerMap) ? p.sellerMap : [];
  const sellerTypeText =
    p.sellerType === '1' ? '跨境卖家' : p.sellerType === '2' ? '本土卖家' : p.sellerType || '';
  return (
    <ProCard
      bordered
      bodyStyle={{ padding: 0 }}
      style={{ borderRadius: 12, overflow: 'hidden', height: '100%' }}
    >
      <div
        style={{
          padding: '16px 18px 14px',
          background: 'linear-gradient(135deg, #faf8ff 0%, #ffffff 75%)',
          borderBottom: '1px solid #f0edf8',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <ShopAvatar shop={shop} size={54} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <Space size={8} align="center" wrap>
              <Text strong style={{ fontSize: 18 }}>
                {shopName(shop)}
              </Text>
              <Tag color={shop.online ? 'success' : 'default'} bordered={false} style={{ margin: 0 }}>
                {shop.online ? '在线' : '离线'}
              </Tag>
              {shop.is_local ? <Tag color="purple">本机</Tag> : <Tag>局域网</Tag>}
            </Space>
            <div style={{ marginTop: 6, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Tag color="purple" bordered={false} style={{ margin: 0 }}>
                <GlobalOutlined style={{ marginRight: 4 }} />
                {regionLabel(regionCode)} {regionCode ? `(${regionCode})` : ''}
              </Tag>
              {regionName ? (
                <Text type="secondary" style={{ fontSize: 13 }}>
                  {regionName}
                </Text>
              ) : null}
              {p.timezone || p.timeZone ? (
                <Text type="secondary" style={{ fontSize: 13 }}>
                  <ClockCircleOutlined style={{ marginRight: 4 }} />
                  {p.timezone || p.timeZone}
                </Text>
              ) : null}
            </div>
          </div>
        </div>
        <div style={{ marginTop: 10, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <Text type="secondary" style={{ fontSize: 13 }}>
            最近上报：{shop.last_seen ? fmtDateTime(shop.last_seen) : '—'}（{timeAgo(shop.last_seen)}）
          </Text>
          <Text type="secondary" style={{ fontSize: 13 }}>
            插件版本：{shop.version ? `v${shop.version}` : '—'}
          </Text>
        </div>
      </div>

      <div style={{ padding: '14px 18px 16px' }}>
        <Text strong style={{ fontSize: 14 }}>
          重要 ID
        </Text>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 8,
            marginTop: 8,
          }}
        >
          <IdField label="Shop Key" value={shop.shop_key} />
          <IdField label="Seller ID" value={shop.seller_id || p.sellerId} />
          <IdField label="Account ID" value={p.accountId} />
          <IdField label="Ads Account ID" value={shop.ads_account_id || p.adsAccountId} />
          <IdField label="Shop Code" value={shop.shop_code || p.shopCode} />
          <IdField label="BC ID" value={shop.bc_id || p.bcId} />
          <IdField label="Global Seller ID" value={p.globalSellerId} />
          <IdField label="Profile Label" value={shop.profile_label} />
        </div>

        <div style={{ borderTop: '1px solid #f0edf8', marginTop: 14, paddingTop: 8 }}>
          <Text strong style={{ fontSize: 14 }}>
            店铺信息
          </Text>
          <div style={{ marginTop: 4, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', columnGap: 18 }}>
            <div>
              <InfoRow label="店铺名称">{p.globalShopName || p.shopName || shop.shop_name || '—'}</InfoRow>
              <InfoRow label="卖家主体地区">
                {p.sellerRegion ? `${p.sellerRegion}${p.sellerRegion === 'CN' ? '（中国）' : ''}` : '—'}
              </InfoRow>
              <InfoRow label="卖家类型">{sellerTypeText || '—'}</InfoRow>
              <InfoRow label="业务类型">{p.businessType || '—'}</InfoRow>
              <InfoRow label="店铺状态">
                {p.shopStatus ? `${p.shopStatus}${p.status ? ` / ${p.status}` : ''}` : '—'}
              </InfoRow>
              <InfoRow label="认证材料">{p.verifiedDocuments ? `${p.verifiedDocuments} 项` : '—'}</InfoRow>
            </div>
            <div>
              <InfoRow label="广告来源">{shop.ads_source || p.adsSource || '—'}</InfoRow>
              <InfoRow label="投放模式">{shop.managed || p.managed ? '代理商代投' : '自助投放'}</InfoRow>
              <InfoRow label="子账号">{p.isSubAccount ? '是' : '否'}</InfoRow>
              <InfoRow label="验证状态">
                <Space size={4} wrap>
                  <Tag color={p.phoneVerified ? 'success' : 'default'} bordered={false}>
                    手机{p.phoneVerified ? '已验证' : '未验证'}
                  </Tag>
                  <Tag color={p.emailVerified ? 'success' : 'default'} bordered={false}>
                    邮箱{p.emailVerified ? '已验证' : '未验证'}
                  </Tag>
                  {p.conflict ? <Tag color="warning">资料冲突</Tag> : null}
                </Space>
              </InfoRow>
              <InfoRow label="连接地址">{shop.is_local ? '本机连接' : shop.last_ip || '局域网'}</InfoRow>
              <InfoRow label="最近上报">{shop.last_seen ? fmtDateTime(shop.last_seen) : '—'}</InfoRow>
            </div>
          </div>
          {sellerMap.length ? (
            <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed #f0edf8' }}>
              <InfoRow label="店铺区域">
                <Space size={6} wrap>
                  {sellerMap.map((x, i) => (
                    <Tag key={`${x.seller_id || i}`} bordered={false}>
                      {x.region || '—'} · {x.region_name || regionLabel(x.region)}
                      {x.shop_status ? ` · 状态 ${x.shop_status}` : ''}
                    </Tag>
                  ))}
                </Space>
              </InfoRow>
            </div>
          ) : null}
        </div>
      </div>
    </ProCard>
  );
}

export default function ConnectedShops() {
  const { shops, loading, lastUpdated, refresh } = useHub();
  const onlineCount = shops.filter((s) => s.online).length;
  const localCount = shops.filter((s) => !!s.is_local).length;

  return (
    <PageContainer title={false}>
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <ProCard bordered bodyStyle={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <Text strong style={{ fontSize: 18 }}>
                已连接中台的店铺
              </Text>
              <div style={{ marginTop: 2 }}>
                <Text type="secondary" style={{ fontSize: 14 }}>
                  共 {shops.length} 家店铺 · 在线 {onlineCount} 家 · 本机 {localCount} 家
                  {lastUpdated ? ` · ${timeAgo(lastUpdated)}刷新` : ''}
                </Text>
              </div>
            </div>
            <Button icon={<ReloadOutlined />} onClick={() => refresh()}>
              刷新
            </Button>
          </div>
        </ProCard>

        {!shops.length && loading ? (
          <ProCard bordered bodyStyle={{ padding: 16 }}>
            <LoadingSkeleton loading variants={['cards']} />
          </ProCard>
        ) : !shops.length ? (
          <ProCard bordered bodyStyle={{ padding: 40 }}>
            <Empty description="还没有店铺连接到本机中台，请先打开店铺浏览器的 NOMO 插件并配置中台地址" />
          </ProCard>
        ) : (
          <Row gutter={[14, 14]}>
            {shops.map((shop) => (
              <Col key={shop.shop_key} xs={24} xl={12}>
                <ConnectedShopCard shop={shop} />
              </Col>
            ))}
          </Row>
        )}
      </Space>
    </PageContainer>
  );
}
