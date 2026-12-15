import { defineConfig } from '@umijs/max';

export default defineConfig({
  antd: {},
  request: {},
  access: {},
  model: {},
  initialState: {},
  title: 'NOMO 本地中台',
  favicons: ['/assets/logo.png'],
  layout: { title: 'NOMO 中台', locale: false },
  history: { type: 'browser' },
  hash: true,
  outputPath: 'dist',
  publicPath: '/',
  proxy: {
    '/api': {
      target: 'http://127.0.0.1:17890',
      changeOrigin: false,
    },
  },
  routes: [
    { path: '/', redirect: '/overview' },
    { path: '/overview', name: '总览', icon: 'DashboardOutlined', component: './Overview' },
    { path: '/analytics', name: '经营分析', icon: 'LineChartOutlined', component: './Analytics' },
    { path: '/shops', name: '店铺管理', icon: 'ShopOutlined', component: './Shops' },
    { path: '/shops/:key', name: '店铺详情', hideInMenu: true, component: './ShopDetail' },
    { path: '/chat', name: '客户消息', icon: 'MessageOutlined', component: './Chat' },
    { path: '/returns', name: '售后工单', icon: 'RollbackOutlined', component: './Returns' },
    { path: '/ratings', name: '评价管理', icon: 'StarOutlined', component: './Ratings' },
    { path: '/ads', name: '广告投放', icon: 'FundProjectionScreenOutlined', component: './Ads' },
    { path: '/erp', name: '妙手 ERP', icon: 'InboxOutlined', component: './Erp' },
    { path: '/missions', name: '店铺任务', icon: 'FlagOutlined', component: './Missions' },
    { path: '/seckill', name: '秒杀活动', icon: 'ThunderboltOutlined', component: './Seckill' },
    { path: '/notify', name: '飞书与日报', icon: 'BellOutlined', component: './Notify' },
    { path: '/settings', name: '插件设置', icon: 'SettingOutlined', component: './Settings' },
  ],
  npmClient: 'npm',
});
