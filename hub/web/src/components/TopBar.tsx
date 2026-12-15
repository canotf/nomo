import React from 'react';
import { useLocation } from '@umijs/max';
import { Breadcrumb, Layout, Tag, Typography, theme } from 'antd';
import HeaderActions from '@/components/HeaderActions';

const { Text } = Typography;

const TITLES: Record<string, string> = {
  '/overview': '总览',
  '/analytics': '经营分析',
  '/shops': '店铺管理',
  '/chat': '客户消息',
  '/returns': '售后工单',
  '/ratings': '评价管理',
  '/ads': '广告投放',
  '/erp': '妙手 ERP',
  '/missions': '店铺任务',
  '/seckill': '秒杀活动',
  '/notify': '飞书与日报',
  '/settings': '插件设置',
};

export default function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  const path = loc.pathname || '/overview';
  const title = path.startsWith('/shops/') ? '店铺详情' : TITLES[path] || '运营总览';
  const { token } = theme.useToken();

  return (
    <Layout style={{ minHeight: '100vh', background: token.colorBgLayout }}>
      <Layout.Header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 20,
          height: 48,
          lineHeight: '48px',
          padding: '0 16px',
          background: token.colorBgContainer,
          borderBottom: `1px solid ${token.colorBorderSecondary}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          overflow: 'hidden',
        }}
      >
        <Breadcrumb
          items={[
            { title: <Text type="secondary">NOMO 中台</Text> },
            { title: <Text strong>{title}</Text> },
            { title: <Tag color="purple" bordered={false}>本地聚合</Tag> },
          ]}
        />
        <HeaderActions />
      </Layout.Header>
      <Layout.Content style={{ padding: '12px 16px', minWidth: 0 }}>{children}</Layout.Content>
      <Layout.Footer
        style={{
          textAlign: 'center',
          background: 'transparent',
          padding: '0 16px 12px',
          fontSize: 14,
          color: token.colorTextSecondary,
        }}
      >
        NOMO 本地中台 · 数据仅存储在本机，不经过任何第三方服务器
      </Layout.Footer>
    </Layout>
  );
}
