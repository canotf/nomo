import React, { useMemo } from 'react';
import { Button, Col, Row, Space, Switch, Tag, Tooltip, Typography } from 'antd';
import { ExportOutlined, InboxOutlined, ReloadOutlined, ScanOutlined } from '@ant-design/icons';
import { PageContainer, ProCard, ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { shopErp, shopSettings, timeAgo } from '@/utils';
import { EmptyBlock, KpiGrid, MetricNum, ShopCell, StatCard } from '@/components/common';

const { Text } = Typography;

const ERP_FEATURES = [
  { key: 'annotate', label: '面单智能标注', desc: '打印面单时写入 SAMPLE / 多单 / 多件 / 下单时间' },
  { key: 'applyAll', label: '全部申请运单号', desc: '待处理页按当前筛选分页取单并批量申请' },
  { key: 'moveBtn', label: '移入待打单', desc: '直接点击妙手原生「移入待打单」按钮' },
  { key: 'idSearch', label: '订单 ID 快捷搜索', desc: 'SKU ID / 产品 ID 后加紫色搜索快捷入口' },
];

export default function Erp() {
  const { scopedShops, selectedShopKey, runCommand } = useHub();

  const rows = useMemo(
    () =>
      scopedShops.map((s) => {
        const erp = shopErp(s);
        const settings = shopSettings(s);
        const features = Object.assign({ annotate: true, applyAll: true, moveBtn: true, idSearch: true }, settings?.erpFeatures || {});
        return { shop: s, erp, features, ts: s.snapshots?.['dashboard.snapshot']?.ts || 0 };
      }),
    [scopedShops]
  );

  const available = rows.filter((r) => r.erp);
  const total = (field: string) => available.reduce((acc, r) => acc + (Number((r.erp as any)?.[field]) || 0), 0);
  const lastSync = Math.max(0, ...rows.map((r) => r.ts));

  const refreshScope = () => {
    if (selectedShopKey) runCommand({ shopKey: selectedShopKey, type: 'refresh' });
    else if (scopedShops.length) runCommand({ shopKeys: scopedShops.map((s) => s.shop_key), type: 'refresh' });
  };

  const toggleFeature = (shopKey: string, key: string, checked: boolean) => {
    runCommand({ shopKey, type: 'set-config', payload: { erpFeatures: { [key]: checked } } });
  };

  const columns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 210,
      fixed: 'left',
      render: (_: any, r: any) => <ShopCell shop={r.shop} />,
    },
    {
      title: '待打单',
      dataIndex: ['erp', '待打单'],
      key: 'waitProcess',
      width: 82,
      align: 'right',
      sorter: (a: any, b: any) => Number(a.erp?.['待打单'] || 0) - Number(b.erp?.['待打单'] || 0),
      render: (_: any, r: any) => {
        const v = r.erp?.['待打单'];
        return v == null ? <Text type="secondary">—</Text> : <MetricNum value={v} warning={Number(v) > 0} />;
      },
    },
    {
      title: '待发货',
      dataIndex: ['erp', '待发货'],
      key: 'waitShip',
      width: 82,
      align: 'right',
      render: (_: any, r: any) => <MetricNum value={r.erp?.['待发货']} />,
    },
    {
      title: '交运',
      dataIndex: ['erp', '交运'],
      key: 'submit',
      width: 76,
      align: 'right',
      render: (_: any, r: any) => <MetricNum value={r.erp?.['交运']} />,
    },
    {
      title: '已发货',
      dataIndex: ['erp', '已发货'],
      key: 'shipped',
      width: 82,
      align: 'right',
      render: (_: any, r: any) => <MetricNum value={r.erp?.['已发货']} />,
    },
    ...ERP_FEATURES.map((f) => ({
      title: (
        <Tooltip title={f.desc}>
          <span>{f.label}</span>
        </Tooltip>
      ),
      key: f.key,
      width: 104,
      align: 'center' as const,
      render: (_: any, r: any) => (
        <Switch
          size="small"
          checked={!!r.features[f.key]}
          onChange={(checked) => toggleFeature(r.shop.shop_key, f.key, checked)}
        />
      ),
    })),
    {
      title: '操作',
      key: 'actions',
      width: 140,
      fixed: 'right',
      render: (_: any, r: any) => (
        <Button
          type="link"
          size="small"
          icon={<ExportOutlined />}
          onClick={() =>
            runCommand({
              shopKey: r.shop.shop_key,
              type: 'open-url',
              payload: { url: 'https://erp.91miaoshou.com/' },
            })
          }
        >
          打开妙手 ERP
        </Button>
      ),
    },
  ];

  return (
    <PageContainer
      title="妙手 ERP"
      subTitle="订单状态队列与妙手页面增强开关，开关通过指令下发到对应店铺浏览器"
      extra={<Button icon={<ReloadOutlined />} onClick={refreshScope} disabled={!scopedShops.length}>刷新 ERP 数据</Button>}
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="待打单" value={total('待打单')} suffix="单" icon={<InboxOutlined />} accent="#7c3aed" footer={`${available.length} 家店铺已登录妙手`} />
          <StatCard title="待发货" value={total('待发货')} suffix="单" accent="#1677ff" />
          <StatCard title="交运" value={total('交运')} suffix="单" accent="#faad14" />
          <StatCard title="已发货" value={total('已发货')} suffix="单" accent="#16a34a" footer={lastSync ? `最近同步 ${timeAgo(lastSync)}` : '—'} />
        </KpiGrid>

        <Row gutter={[12, 12]}>
          {ERP_FEATURES.map((f) => (
            <Col xs={24} sm={12} xl={6} key={f.key}>
              <ProCard bordered style={{ height: '100%' }} bodyStyle={{ padding: 12 }}>
                <Space direction="vertical" size={4}>
                  <Space>
                    <ScanOutlined style={{ color: '#7c3aed' }} />
                    <Text strong>{f.label}</Text>
                  </Space>
                  <Text type="secondary" style={{ fontSize: 14 }}>{f.desc}</Text>
                </Space>
              </ProCard>
            </Col>
          ))}
        </Row>

        <ProCard
          bordered
          title="店铺订单与增强开关"
          extra={<Text type="secondary" style={{ fontSize: 14 }}>开关变更约 1 分钟内生效，妙手页面 1~2 秒自动应用</Text>}
          bodyStyle={{ padding: 0 }}
        >
          <ProTable
            rowKey={(r: any) => r.shop.shop_key}
            columns={columns}
            dataSource={rows}
            search={false}
            options={false}
            pagination={false}
            scroll={{ x: 1080 }}
            locale={{
              emptyText: <EmptyBlock title="暂无妙手 ERP 数据" description="只有登录过妙手 ERP 的浏览器能取到订单数量；扩展会每 10 分钟更新快照" />,
            }}
          />
        </ProCard>
      </Space>
    </PageContainer>
  );
}
