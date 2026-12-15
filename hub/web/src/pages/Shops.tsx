import React, { useMemo, useState } from 'react';
import { Button, Dropdown, Flex, Input, Select, Space, Tag, Tooltip, Typography, message } from 'antd';
import {
  DownOutlined,
  ExportOutlined,
  EyeOutlined,
  GlobalOutlined,
  ReloadOutlined,
  SearchOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { PageContainer, ProCard, ProTable } from '@ant-design/pro-components';
import { useNavigate } from '@umijs/max';
import { useHub } from '@/context';
import type { Shop } from '@/types';
import {
  apiErrorHint,
  fmtMoney,
  fmtNum,
  regionLabel,
  shopAds,
  shopChat,
  shopErp,
  shopOrders,
  shopRatings,
  shopReturns,
  shopSettings,
  shopWallet,
  timeAgo,
} from '@/utils';
import { MetricNum, OnlineBadge, ShopCell } from '@/components/common';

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

function csvEscape(v: any) {
  const s = String(v == null ? '' : v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function Shops() {
  const navigate = useNavigate();
  const { shops, runCommand, loading } = useHub();
  const [q, setQ] = useState('');
  const [region, setRegion] = useState<string>('');
  const [status, setStatus] = useState<string>('');

  const regions = useMemo(
    () => [...new Set(shops.map((s) => s.region).filter(Boolean))].sort(),
    [shops]
  );

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return shops.filter((s) => {
      if (region && s.region !== region) return false;
      if (status === 'online' && !s.online) return false;
      if (status === 'offline' && s.online) return false;
      if (kw) {
        const hay = [s.shop_name, s.seller_id, s.shop_key, s.region, s.shop_code, s.ads_account_id]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [shops, q, region, status]);

  const exportCsv = () => {
    const header = [
      '店铺', 'Seller ID', '区域', '在线状态', '未读消息', '售后待商家', '售后待客户', '售后新增',
      '待回复评价', '今日GMV', '今日订单数', '广告花费(USD)', '广告ROI', '妙手待打单', '待发货',
      '交运', '已发货', '广告余额', '插件版本', '最近同步',
    ];
    const rows = filtered.map((s) => {
      const chat = shopChat(s);
      const ret = shopReturns(s);
      const ratings = shopRatings(s);
      const orders = shopOrders(s);
      const ads = shopAds(s);
      const erp = shopErp(s);
      return [
        s.shop_name || s.seller_id || s.shop_key,
        s.seller_id || '',
        s.region || '',
        s.online ? '在线' : '离线',
        chat.total,
        ret.merchant,
        ret.platform,
        ret.unread,
        ratings.count,
        orders && orders.ok ? orders.today?.gmv : '',
        orders && orders.ok ? orders.today?.count : '',
        ads && !ads.error ? ads.cost : '',
        ads && !ads.error ? ads.roi : '',
        erp ? erp['待打单'] : '',
        erp ? erp['待发货'] : '',
        erp ? erp['交运'] : '',
        erp ? erp['已发货'] : '',
        shopWallet(s),
        s.version || '',
        new Date(s.last_seen || 0).toLocaleString('zh-CN', { hour12: false }),
      ];
    });
    const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nomo-shops-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    message.success(`已导出 ${filtered.length} 家店铺`);
  };

  const columns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 230,
      fixed: 'left',
      render: (_: any, s: Shop) => <ShopCell shop={s} />,
    },
    {
      title: '状态',
      key: 'status',
      width: 88,
      filters: [
        { text: '在线', value: true },
        { text: '离线', value: false },
      ],
      onFilter: (v: any, s: Shop) => s.online === v,
      render: (_: any, s: Shop) => <OnlineBadge online={s.online} lastSeen={s.last_seen} />,
    },
    {
      title: '区域',
      key: 'region',
      width: 92,
      render: (_: any, s: Shop) =>
        s.region ? <Tag color="purple" bordered={false}>{regionLabel(s.region)}</Tag> : <Text type="secondary">—</Text>,
    },
    {
      title: '未读消息',
      key: 'chat',
      width: 96,
      align: 'right',
      sorter: (a: Shop, b: Shop) => shopChat(a).total - shopChat(b).total,
      render: (_: any, s: Shop) => {
        const n = shopChat(s).total;
        return <MetricNum value={n} danger={n > 0} />;
      },
    },
    {
      title: '售后 商家/平台',
      key: 'returns',
      width: 136,
      align: 'right',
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
      width: 104,
      align: 'right',
      sorter: (a: Shop, b: Shop) => shopRatings(a).count - shopRatings(b).count,
      render: (_: any, s: Shop) => {
        const n = shopRatings(s).count;
        return <MetricNum value={n} warning={n > 0} />;
      },
    },
    {
      title: '今日 GMV',
      key: 'gmv',
      width: 132,
      align: 'right',
      sorter: (a: Shop, b: Shop) => Number(shopOrders(a)?.today?.gmv || 0) - Number(shopOrders(b)?.today?.gmv || 0),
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
      width: 140,
      align: 'right',
      render: (_: any, s: Shop) => {
        const ads = shopAds(s);
        if (!ads) return <Text type="secondary">—</Text>;
        if (ads.error) {
          return (
            <Tooltip title={apiErrorHint(ads.error)}>
              <Text type="secondary">未读取</Text>
            </Tooltip>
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
      title: '妙手订单',
      key: 'erp',
      width: 170,
      render: (_: any, s: Shop) => {
        const erp = shopErp(s);
        if (!erp) return <Text type="secondary">未登录</Text>;
        return (
          <Space size={6} wrap>
            <Text type="secondary">待打单 <Text strong>{Number(erp['待打单']) || 0}</Text></Text>
            <Text type="secondary">待发 <Text strong>{Number(erp['待发货']) || 0}</Text></Text>
            <Text type="secondary">交运 <Text strong>{Number(erp['交运']) || 0}</Text></Text>
          </Space>
        );
      },
    },
    {
      title: '余额',
      key: 'wallet',
      width: 110,
      render: (_: any, s: Shop) => {
        const w = shopWallet(s);
        return w ? <Text strong>{w}</Text> : <Text type="secondary">—</Text>;
      },
    },
    {
      title: '插件',
      key: 'version',
      width: 110,
      render: (_: any, s: Shop) => {
        const settings = shopSettings(s);
        return (
          <Space direction="vertical" size={2}>
            <span>{s.version ? `v${s.version}` : '—'}</span>
            {settings?.updateInfo ? <Tag color="orange">v{settings.updateInfo.version} 可用</Tag> : null}
          </Space>
        );
      },
    },
    {
      title: '最近同步',
      key: 'seen',
      width: 96,
      sorter: (a: Shop, b: Shop) => Number(a.last_seen) - Number(b.last_seen),
      render: (_: any, s: Shop) => (
        <Tooltip title={new Date(Number(s.last_seen) || 0).toLocaleString('zh-CN', { hour12: false })}>
          <Text type="secondary">{timeAgo(s.last_seen)}</Text>
        </Tooltip>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 232,
      fixed: 'right',
      render: (_: any, s: Shop) => (
        <Space size={0}>
          <Button type="link" size="small" icon={<EyeOutlined />} onClick={() => navigate(`/shops/${encodeURIComponent(s.shop_key)}`)}>
            详情
          </Button>
          <Button type="link" size="small" icon={<ReloadOutlined />} onClick={() => runCommand({ shopKey: s.shop_key, type: 'refresh' })}>
            刷新
          </Button>
          <Dropdown
            menu={{
              items: OPEN_PAGES.map((p) => ({
                key: p.key,
                label: p.label,
                icon: <GlobalOutlined />,
                onClick: () => runCommand({ shopKey: s.shop_key, type: 'open-url', payload: { url: p.url } }),
              })),
            }}
          >
            <Button type="link" size="small" icon={<ExportOutlined />}>
              打开 <DownOutlined />
            </Button>
          </Dropdown>
        </Space>
      ),
    },
  ];

  return (
    <PageContainer
      title="店铺管理"
      subTitle={`共 ${shops.length} 家店铺 · ${shops.filter((s) => s.online).length} 家在线，可跨店筛选、排序与导出`}
      extra={
        <Space>
          <Button icon={<ThunderboltOutlined />} onClick={() => runCommand({ all: true, type: 'refresh' })}>
            全部刷新
          </Button>
          <Button icon={<ExportOutlined />} onClick={exportCsv}>
            导出 CSV
          </Button>
        </Space>
      }
    >
      <ProCard bordered bodyStyle={{ padding: 12 }}>
        <Flex wrap gap={10} align="center" style={{ marginBottom: 12 }}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="搜索店铺名 / Seller ID / 区域 / 广告账号"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ width: 300 }}
          />
          <Select
            allowClear
            placeholder="全部区域"
            value={region || undefined}
            onChange={(v) => setRegion(v || '')}
            style={{ width: 150 }}
            options={regions.map((r) => ({ value: r, label: `${regionLabel(r)} (${r})` }))}
          />
          <Select
            allowClear
            placeholder="全部状态"
            value={status || undefined}
            onChange={(v) => setStatus(v || '')}
            style={{ width: 130 }}
            options={[
              { value: 'online', label: '在线' },
              { value: 'offline', label: '离线' },
            ]}
          />
          <Text type="secondary">筛选结果 {filtered.length} 家</Text>
        </Flex>
        <ProTable<Shop>
          rowKey="shop_key"
          columns={columns}
          dataSource={filtered}
          loading={loading && !shops.length}
          search={false}
          options={false}
          pagination={{ pageSize: 12, showSizeChanger: true, showTotal: (t) => `共 ${t} 家店铺` }}
          scroll={{ x: 1650 }}
          headerTitle={false}
          cardBordered={false}
          style={{ padding: 0 }}
          onRow={(record) => ({
            onDoubleClick: () => navigate(`/shops/${encodeURIComponent(record.shop_key)}`),
          })}
        />
      </ProCard>
    </PageContainer>
  );
}
