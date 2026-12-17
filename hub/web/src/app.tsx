import React from 'react';
import type { RunTimeLayoutConfig } from '@umijs/max';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import {
  AimOutlined,
  BellOutlined,
  ClusterOutlined,
  DashboardOutlined,
  FlagOutlined,
  FundProjectionScreenOutlined,
  InboxOutlined,
  LineChartOutlined,
  MessageOutlined,
  RollbackOutlined,
  SettingOutlined,
  ShopOutlined,
  StarOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { HubProvider } from '@/context';
import WorkspaceShell from '@/components/TopBar';
import './global.css';

dayjs.locale('zh-cn');

export function rootContainer(container: React.ReactNode) {
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#7c3aed',
          colorInfo: '#7c3aed',
          colorLink: '#7c3aed',
          borderRadius: 8,
          fontFamily: '"Inter", "PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          fontSize: 16,
          fontSizeSM: 14,
          fontSizeLG: 18,
          fontSizeXL: 20,
          fontSizeHeading1: 34,
          fontSizeHeading2: 28,
          fontSizeHeading3: 24,
          fontSizeHeading4: 20,
          fontSizeHeading5: 18,
          lineHeight: 1.55,
          padding: 12,
          paddingLG: 14,
          paddingSM: 8,
          paddingXS: 4,
          margin: 12,
          marginLG: 14,
          marginSM: 8,
          marginXS: 4,
          controlHeight: 34,
          controlHeightLG: 38,
          controlHeightSM: 26,
          colorBgLayout: '#f5f4fa',
          colorText: '#1f2330',
          colorTextSecondary: '#6b7280',
          colorBorderSecondary: '#ece9f6',
        },
        components: {
          Layout: {
            headerBg: '#ffffff',
            siderBg: '#ffffff',
            bodyBg: '#f5f4fa',
            headerHeight: 48,
            headerPadding: '0 16px',
            footerPadding: '8px 16px',
          },
          Menu: {
            itemSelectedBg: '#f3edff',
            itemSelectedColor: '#7c3aed',
            itemBorderRadius: 6,
            itemMarginInline: 8,
            itemHeight: 40,
            fontSize: 16,
          },
          Card: {
            borderRadiusLG: 10,
            bodyPadding: 14,
            headerFontSize: 16,
          },
          Table: {
            headerBg: '#faf9ff',
            headerColor: '#6b7280',
            borderColor: '#f0edf8',
            rowHoverBg: '#faf8ff',
            cellPaddingBlock: 10,
            cellPaddingInline: 12,
            cellFontSize: 15,
            headerSplitColor: 'transparent',
          },
          Statistic: {
            titleFontSize: 16,
            contentFontSize: 34,
          },
          Tag: {
            fontSizeSM: 14,
          },
          Button: {
            controlHeight: 36,
            fontSize: 15,
          },
          Tabs: {
            horizontalItemPadding: '8px 0',
            titleFontSize: 16,
          },
          Modal: {
            paddingContentHorizontalLG: 20,
            titleFontSize: 18,
          },
        },
      }}
    >
      <HubProvider>{container}</HubProvider>
    </ConfigProvider>
  );
}

const MENU_ICONS: Record<string, React.ReactNode> = {
  '/overview': <DashboardOutlined />,
  '/analytics': <LineChartOutlined />,
  '/shops': <ShopOutlined />,
  '/connected-shops': <ClusterOutlined />,
  '/chat': <MessageOutlined />,
  '/returns': <RollbackOutlined />,
  '/ratings': <StarOutlined />,
  '/ads': <FundProjectionScreenOutlined />,
  '/gmvmax': <AimOutlined />,
  '/erp': <InboxOutlined />,
  '/missions': <FlagOutlined />,
  '/seckill': <ThunderboltOutlined />,
  '/notify': <BellOutlined />,
  '/settings': <SettingOutlined />,
};

function withIcons(items: any[]): any[] {
  return (items || []).map((item) => ({
    ...item,
    icon: item.icon && typeof item.icon === 'object' ? item.icon : MENU_ICONS[item.path] || item.icon,
    children: item.children ? withIcons(item.children) : undefined,
  }));
}

export const layout: RunTimeLayoutConfig = () => ({
  title: 'NOMO 中台',
  logo: '/assets/logo.png',
  layout: 'side',
  fixedHeader: true,
  fixSiderbar: true,
  siderWidth: 212,
  collapsed: false,
  menu: { locale: false },
  menuDataRender: (menuData: any[]) => withIcons(menuData),
  avatarProps: false,
  rightContentRender: false,
  footerRender: false,
  childrenRender: (dom: React.ReactNode) => <WorkspaceShell>{dom}</WorkspaceShell>,
  token: {
    sider: {
      colorMenuBackground: '#ffffff',
      colorBgMenuItemSelected: '#f3edff',
      colorTextMenuSelected: '#7c3aed',
      colorTextMenuItemHover: '#7c3aed',
    },
    pageContainer: {
      paddingInlinePageContainerContent: 16,
      paddingBlockPageContainerContent: 12,
    },
  },
  contentStyle: {
    padding: 0,
    minHeight: '100vh',
  },
});
