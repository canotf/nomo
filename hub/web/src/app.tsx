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
          borderRadius: 5,
          fontFamily: '"Inter", "PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          fontSize: 13,
          fontSizeSM: 12,
          fontSizeLG: 15,
          fontSizeXL: 17,
          fontSizeHeading1: 26,
          fontSizeHeading2: 22,
          fontSizeHeading3: 18,
          fontSizeHeading4: 16,
          fontSizeHeading5: 15,
          lineHeight: 1.5,
          padding: 10,
          paddingLG: 12,
          paddingSM: 6,
          paddingXS: 4,
          margin: 10,
          marginLG: 12,
          marginSM: 6,
          marginXS: 4,
          controlHeight: 30,
          controlHeightLG: 34,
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
            itemBorderRadius: 5,
            itemMarginInline: 6,
            itemHeight: 36,
            fontSize: 13,
          },
          Card: {
            borderRadiusLG: 5,
            bodyPadding: 10,
            headerFontSize: 14,
          },
          Table: {
            headerBg: '#faf9ff',
            headerColor: '#6b7280',
            borderColor: '#f0edf8',
            rowHoverBg: '#faf8ff',
            cellPaddingBlock: 8,
            cellPaddingInline: 10,
            cellFontSize: 13,
            headerSplitColor: 'transparent',
          },
          Statistic: {
            titleFontSize: 13,
            contentFontSize: 26,
          },
          Tag: {
            fontSizeSM: 12,
          },
          Button: {
            controlHeight: 30,
            controlHeightSM: 30,
            controlHeightLG: 30,
            fontSize: 13,
            contentFontSize: 13,
            contentFontSizeSM: 13,
            contentFontSizeLG: 13,
            paddingInline: 10,
            paddingInlineSM: 10,
            paddingInlineLG: 10,
          },
          Tabs: {
            horizontalItemPadding: '6px 0',
            titleFontSize: 14,
          },
          Modal: {
            paddingContentHorizontalLG: 16,
            titleFontSize: 16,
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
      paddingInlinePageContainerContent: 12,
      paddingBlockPageContainerContent: 10,
    },
  },
  contentStyle: {
    padding: 0,
    minHeight: '100vh',
  },
});
