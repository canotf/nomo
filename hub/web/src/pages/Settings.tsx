import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Col, Flex, Input, Row, Select, Space, Switch, Tag, Typography, message } from 'antd';
import {
  CloudSyncOutlined,
  DatabaseOutlined,
  ReloadOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { PageContainer, ProCard, ProDescriptions, ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { applyExtensionUpdate, checkExtensionUpdate, fetchEvents, fetchSettings, saveSettings } from '@/services/api';
import { usePoll } from '@/hooks';
import { fmtDateTime, shopSettings } from '@/utils';
import { EmptyBlock, KpiGrid, ShopCell, StatCard } from '@/components/common';

const { Text } = Typography;
const DEFAULT_HUB_ROUTE = 'http://127.0.0.1:17890';
const HUB_ROUTE_KEY = 'nomo-hub-route';

function normalizeRouteUrl(raw: string): string {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

const EVENT_TYPE_LABEL: Record<string, { color: string; label: string }> = {
  'shop.register': { color: 'purple', label: '店铺注册' },
  'dashboard.snapshot': { color: 'blue', label: '看板快照' },
  'orders.snapshot': { color: 'cyan', label: '订单快照' },
  'chat.snapshot': { color: 'magenta', label: '聊天快照' },
  'returns.snapshot': { color: 'orange', label: '售后快照' },
  'ratings.snapshot': { color: 'gold', label: '评价快照' },
  'settings.snapshot': { color: 'geekblue', label: '配置快照' },
  'report.snapshot': { color: 'green', label: '日报快照' },
};

function payloadSummary(e: any): string {
  const p = e.payload || {};
  switch (e.type) {
    case 'shop.register':
      return `${p.shopName || ''} ${p.region || ''} v${p.version || ''}`.trim();
    case 'dashboard.snapshot':
      return `广告 ${p.ads && !p.ads.error ? `$${p.ads.cost ?? '—'}` : '未读'} · ERP ${p.erp ? Object.values(p.erp).join('/') : '—'} · 任务 ${p.missions?.count ?? 0}`;
    case 'orders.snapshot':
      return `今日 GMV ${p.orders?.today?.gmv ?? '—'} · ${p.orders?.today?.count ?? 0} 单`;
    case 'chat.snapshot':
      return `未读 ${p.total ?? 0} 条 · ${(p.rows || []).length} 位买家`;
    case 'returns.snapshot':
      return `商家 ${p.merchant ?? 0} / 平台 ${p.platform ?? 0} · 新增 ${p.unread ?? 0}`;
    case 'ratings.snapshot':
      return `待回复 ${p.count ?? 0} 条 · ${(p.items || []).length} 条明细`;
    case 'settings.snapshot':
      return `v${p.version || ''} · Cron ${p.reportCron || ''}`;
    default:
      return '';
  }
}

export default function Settings() {
  const { scopedShops, selectedShopKey, health, runCommand, shops } = useHub();
  const [eventType, setEventType] = useState('');
  const [hubUrl, setHubUrl] = useState(() => {
    try {
      return localStorage.getItem(HUB_ROUTE_KEY) || DEFAULT_HUB_ROUTE;
    } catch {
      return DEFAULT_HUB_ROUTE;
    }
  });
  const [pluginInstallDir, setPluginInstallDir] = useState('');
  const [updateCheck, setUpdateCheck] = useState<any>(null);
  const [updateResult, setUpdateResult] = useState<any>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);

  useEffect(() => {
    fetchSettings()
      .then((r) => {
        if (r && r.settings && r.settings.pluginInstallDir) {
          setPluginInstallDir(String(r.settings.pluginInstallDir));
        }
      })
      .catch(() => {});
  }, []);

  const savePluginInstallDir = async () => {
    const val = String(pluginInstallDir || '').trim();
    try {
      if (!val) {
        const r = await saveSettings({ pluginInstallDir: '' });
        const saved = r && r.settings && r.settings.pluginInstallDir ? String(r.settings.pluginInstallDir) : '';
        setPluginInstallDir(saved);
        message.success('已清除插件安装目录配置');
        return;
      }
      const r = await saveSettings({ pluginInstallDir: val });
      const saved = r && r.settings && r.settings.pluginInstallDir ? String(r.settings.pluginInstallDir) : val;
      setPluginInstallDir(saved);
      message.success(`插件安装目录已验证并保存：${saved}`);
    } catch (e: any) {
      message.error((e && e.message) || '该目录不是 NOMO 插件安装地址');
    }
  };

  const doCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const r = await checkExtensionUpdate();
      setUpdateCheck(r);
      if (!r.ok) message.error(`检查失败：${r.error || '未知错误'}`);
      else message.success(`最新版本 v${r.manifest.version}`);
    } catch (e: any) {
      message.error(`检查失败：${(e && e.message) || e}`);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const doApplyUpdate = async () => {
    if (!String(pluginInstallDir || '').trim()) {
      message.warning('请先配置并保存本机插件安装目录，未配置时仅提示新版本，无法下载更新');
      return;
    }
    setApplyingUpdate(true);
    try {
      const r = await applyExtensionUpdate();
      setUpdateResult(r);
      if (r.ok) message.success(r.message || '本机插件更新完成');
      else message.error(r.message || r.error || '更新失败');
    } catch (e: any) {
      message.error(`更新失败：${(e && e.message) || e}`);
    } finally {
      setApplyingUpdate(false);
    }
  };

  const saveHubRoute = async (raw: string) => {
    const url = normalizeRouteUrl(raw);
    if (!url) {
      message.error('地址格式无效，请输入 http:// 或 https:// 开头的地址');
      return;
    }
    setHubUrl(url);
    try {
      localStorage.setItem(HUB_ROUTE_KEY, url);
    } catch {
      /* ignore */
    }
    const ok = await runCommand({ all: true, type: 'set-config', payload: { hubConfig: { url } } });
    if (ok) message.info(`已将中台地址下发到全部店铺插件：${url}`);
  };

  const settingsRows = useMemo(
    () =>
      scopedShops.map((s) => {
        const st = shopSettings(s);
        return {
          shop: s,
          settings: st,
          erp: Object.assign({ annotate: true, applyAll: true, moveBtn: true, idSearch: true }, st?.erpFeatures || {}),
          ts: s.snapshots?.['settings.snapshot']?.ts || 0,
        };
      }),
    [scopedShops]
  );

  const events = usePoll(
    () => fetchEvents({ shopKey: selectedShopKey || undefined, type: eventType || undefined, limit: 80 }),
    [selectedShopKey, eventType],
    0,
    true,
    ['ingest', 'commands']
  );
  const shopMap = useMemo(() => new Map(shops.map((s) => [s.shop_key, s])), [shops]);

  const setSampleQuick = (shopKey: string, checked: boolean) => {
    runCommand({ shopKey, type: 'set-config', payload: { sampleQuickData: checked } });
  };

  const featureLabel = (v: any) => (
    <Space size={4} wrap>
      <Tag color={v.annotate ? 'purple' : 'default'}>面单标注</Tag>
      <Tag color={v.applyAll ? 'purple' : 'default'}>批量申请</Tag>
      <Tag color={v.moveBtn ? 'purple' : 'default'}>移入待打单</Tag>
      <Tag color={v.idSearch ? 'purple' : 'default'}>快捷搜索</Tag>
    </Space>
  );

  const pluginColumns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 205,
      render: (_: any, r: any) => <ShopCell shop={r.shop} />,
    },
    {
      title: '插件版本',
      key: 'version',
      width: 135,
      render: (_: any, r: any) => (
        <Space direction="vertical" size={2}>
          <span>{r.shop.version ? `v${r.shop.version}` : '—'}</span>
          {r.settings?.updateInfo ? <Tag color="orange">新版本 v{r.settings.updateInfo.version}</Tag> : <Text type="secondary" style={{ fontSize: 14 }}>已是最新 / 未检查</Text>}
        </Space>
      ),
    },
    {
      title: '中台地址',
      key: 'hub',
      width: 190,
      render: (_: any, r: any) => {
        const url = r.settings?.hub?.url;
        return url ? (
          <Space direction="vertical" size={2}>
            <Text code style={{ fontSize: 13 }} copyable>{url}</Text>
            {r.settings?.hub?.enabled === false ? <Tag color="default">已关闭上报</Tag> : null}
          </Space>
        ) : (
          <Text type="secondary" code style={{ fontSize: 13 }}>{DEFAULT_HUB_ROUTE}</Text>
        );
      },
    },
    {
      title: '妙手增强开关',
      key: 'erp',
      width: 230,
      render: (_: any, r: any) => featureLabel(r.erp),
    },
    {
      title: '样品页快显达人数据',
      key: 'sample',
      width: 140,
      align: 'center',
      render: (_: any, r: any) =>
        r.settings ? (
          <Switch size="small" checked={r.settings.sampleQuickData !== false} onChange={(checked) => setSampleQuick(r.shop.shop_key, checked)} />
        ) : (
          <Text type="secondary">未上报</Text>
        ),
    },
    {
      title: '主题',
      key: 'theme',
      width: 86,
      render: (_: any, r: any) => (r.settings?.theme === 'light' ? <Tag>浅色</Tag> : <Tag color="purple">深色</Tag>),
    },
    {
      title: '自动检查更新',
      key: 'auto',
      width: 110,
      render: (_: any, r: any) => (r.settings ? <Tag color={r.settings.updateConfig?.auto !== false ? 'green' : 'default'}>{r.settings.updateConfig?.auto !== false ? '开启' : '关闭'}</Tag> : <Text type="secondary">—</Text>),
    },
    {
      title: '操作',
      key: 'actions',
      width: 170,
      fixed: 'right',
      render: (_: any, r: any) => (
        <Space size={0}>
          <Button type="link" size="small" icon={<ReloadOutlined />} onClick={() => runCommand({ shopKey: r.shop.shop_key, type: 'refresh' })}>
            刷新
          </Button>
          <Button type="link" size="small" icon={<CloudSyncOutlined />} onClick={() => runCommand({ shopKey: r.shop.shop_key, type: 'check-update' })}>
            检查更新
          </Button>
        </Space>
      ),
    },
  ];

  const eventColumns: any[] = [
    {
      title: '时间',
      dataIndex: 'ts',
      width: 160,
      render: (_: any, e: any) => <Text type="secondary">{fmtDateTime(e.ts)}</Text>,
    },
    {
      title: '店铺',
      dataIndex: 'shop_key',
      width: 170,
      render: (_: any, e: any) => {
        const s = shopMap.get(e.shop_key);
        return s ? s.shop_name || s.seller_id || e.shop_key : e.shop_key;
      },
    },
    {
      title: '事件类型',
      dataIndex: 'type',
      width: 130,
      render: (_: any, e: any) => {
        const m = EVENT_TYPE_LABEL[e.type] || { color: 'default', label: e.type };
        return <Tag color={m.color}>{m.label}</Tag>;
      },
    },
    {
      title: '摘要',
      key: 'summary',
      render: (_: any, e: any) => <span>{payloadSummary(e)}</span>,
    },
  ];

  const capabilities = [
    ['店铺与多店铺聚合', '自动识别店铺、区域、广告账号，跨浏览器 Profile 汇总'],
    ['实时运营看板', '客户消息 / 售后 / 评价 / 广告 / 秒杀 / 任务 / 妙手订单 / 余额'],
    ['经营分析', '今日 GMV、小时趋势、状态分布、取消分析、热卖商品'],
    ['飞书通知与日报', '测试消息、评价卡片、可视化 Cron 日报、版本提醒'],
    ['妙手 ERP 增强', '面单智能标注、批量申请运单号、移入待打单、订单 ID 快捷搜索'],
    ['卖家后台增强', '折扣任务助手、联盟回顶、达人二维码、商品图库'],
    ['指令下行', '中台可远程刷新、标记已读、发日报、改配置、打开平台页面'],
  ];

  return (
    <PageContainer
      title={false}
      extra={
        <Space>
          <Button icon={<CloudSyncOutlined />} onClick={() => runCommand({ all: true, type: 'check-update' })}>全部检查更新</Button>
          <Button icon={<ReloadOutlined />} onClick={() => runCommand({ all: true, type: 'refresh' })}>全部刷新数据</Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="中台版本" value={health ? `v${health.version}` : '—'} icon={<SettingOutlined />} accent="#7c3aed" footer={health ? `监听 ${health.hubUrl}` : '连接中'} />
          <StatCard title="店铺 / 事件" value={health?.shops ?? '—'} suffix={`/ ${health?.events ?? '—'}`} icon={<DatabaseOutlined />} accent="#1677ff" footer={`${health?.metrics ?? '—'} 条指标时序`} />
          <StatCard title="待执行指令" value={health?.pendingCommands ?? 0} suffix="条" icon={<CloudSyncOutlined />} accent="#faad14" footer="插件每分钟拉取一次指令队列" />
          <StatCard title="在线窗口" value={health ? Math.round((health.onlineWindowMs || 0) / 60000) : 5} suffix="分钟" accent="#16a34a" footer={`数据目录 ${health?.dataDir || '—'}`} />
        </KpiGrid>

        <ProCard bordered title="中台路由配置" extra={<Text type="secondary">默认 {DEFAULT_HUB_ROUTE}</Text>}>
          <Space direction="vertical" size={10} style={{ width: '100%' }}>
            <Flex wrap gap={8} align="center">
              <Input
                value={hubUrl}
                onChange={(e) => setHubUrl(e.target.value)}
                placeholder={DEFAULT_HUB_ROUTE}
                style={{ width: 360 }}
                allowClear
              />
              <Button type="primary" onClick={() => saveHubRoute(hubUrl)}>
                保存并下发到全部店铺
              </Button>
              <Button onClick={() => saveHubRoute(DEFAULT_HUB_ROUTE)}>恢复默认</Button>
            </Flex>
            <Text type="secondary">
              同一局域网其他电脑可填写中台所在电脑的地址（例如 http://192.168.1.100:17890），中台已监听 0.0.0.0；请确保系统防火墙允许端口 17890。
            </Text>
            {health?.lanUrls?.length ? (
              <Space wrap size={8}>
                <Text type="secondary">中台当前局域网地址：</Text>
                {health.lanUrls.map((u) => (
                  <Text key={u} code copyable style={{ fontSize: 14 }}>{u}</Text>
                ))}
              </Space>
            ) : null}
          </Space>
        </ProCard>

        <ProCard bordered title="插件更新配置" extra={<Text type="secondary">仅更新本机插件</Text>}>
          <Space direction="vertical" size={10} style={{ width: '100%' }}>
            <Flex wrap gap={8} align="center">
              <Input
                value={pluginInstallDir}
                onChange={(e) => setPluginInstallDir(e.target.value)}
                placeholder="请填写本机 NOMO 插件安装目录（目录内包含 manifest.json）"
                style={{ width: 520 }}
                allowClear
              />
              <Button onClick={savePluginInstallDir}>保存安装目录</Button>
              <Button icon={<CloudSyncOutlined />} loading={checkingUpdate} onClick={doCheckUpdate}>
                检查更新
              </Button>
              <Button
                type="primary"
                danger
                loading={applyingUpdate}
                disabled={!String(pluginInstallDir || '').trim() || updateCheck?.canApply === false}
                onClick={doApplyUpdate}
              >
                更新本机全部插件
              </Button>
            </Flex>
            <Text type="secondary">
              请填写本机 NOMO 插件安装目录（目录内包含 manifest.json，例如 D:\NOMO\extension）。保存时会校验该目录是否为 NOMO 插件目录；更新时会覆盖此目录并通知本机插件重载，局域网其他电脑下的插件不会更新。未配置目录时只提示新版本，无法下载更新。
            </Text>
            {updateCheck ? (
              updateCheck.ok ? (
                <Alert
                  type={updateCheck.installDirValid ? 'info' : 'warning'}
                  showIcon
                  message={
                    <Space wrap>
                      <Text strong>最新版本 v{updateCheck.manifest.version}</Text>
                      {updateCheck.hasUpdate ? <Tag color="red">有更新</Tag> : <Tag color="green">已是最新</Tag>}
                      <Text type="secondary">本机插件版本：{updateCheck.localVersions?.length ? updateCheck.localVersions.join(' / ') : '未知'}</Text>
                    </Space>
                  }
                  description={
                    <Space direction="vertical" size={4} style={{ width: '100%' }}>
                      {updateCheck.manifest.notes ? <Text>{updateCheck.manifest.notes}</Text> : null}
                      {updateCheck.installDirValid && updateCheck.manifest.download ? (
                        <Text type="secondary" copyable>下载地址：{updateCheck.manifest.download}</Text>
                      ) : null}
                      <Text type="secondary">
                        本机插件 {updateCheck.localShops?.length || 0} 个 · 局域网远程插件 {updateCheck.remoteShops?.length || 0} 个（不会更新）
                      </Text>
                      {updateCheck.installDirValid ? (
                        <Text type="secondary" code>插件安装目录：{updateCheck.installDir}（v{updateCheck.localVersions?.[0] || updateCheck.extensionDirs?.[0]?.version || '—'}）</Text>
                      ) : (
                        <Text type="warning">
                          {updateCheck.installDir
                            ? `插件安装目录无效：${updateCheck.installDirError || updateCheck.installDir}`
                            : '尚未配置本机插件安装目录，仅提示新版本信息，暂不可下载更新。请先在上方填写并保存插件安装目录。'}
                        </Text>
                      )}
                    </Space>
                  }
                />
              ) : (
                <Alert type="error" showIcon message={`检查失败：${updateCheck.error || '未知错误'}`} />
              )
            ) : null}
            {updateResult ? (
              updateResult.ok ? (
                <Alert
                  type="success"
                  showIcon
                  message={updateResult.message}
                  description={
                    <Space direction="vertical" size={2}>
                      {updateResult.updated?.map((u: any) => (
                        <Text key={u.path} code>{u.path}</Text>
                      ))}
                      {updateResult.skippedRemoteShops?.length ? (
                        <Text type="secondary">已跳过局域网远程插件：{updateResult.skippedRemoteShops.join('、')}</Text>
                      ) : null}
                    </Space>
                  }
                />
              ) : (
                <Alert type="error" showIcon message={`更新失败：${updateResult.message || updateResult.error || '未知错误'}`} />
              )
            ) : null}
          </Space>
        </ProCard>

        <Row gutter={[12, 12]}>
          <Col xs={24} xl={10}>
            <ProCard bordered title="中台运行信息" style={{ height: '100%' }}>
              <ProDescriptions
                column={1}
                dataSource={{
                  hubUrl: health?.hubUrl || '—',
                  pid: health?.pid ?? '—',
                  dataDir: health?.dataDir || '—',
                  db: 'SQLite WAL · hub.db',
                  auth: health?.ok ? '默认关闭；设置 NOMO_HUB_TOKEN 后写入需带 x-nomo-token' : '—',
                  api: ['health', 'shops', 'overview', 'events', 'commands'],
                }}
                columns={[
                  { title: '服务地址', dataIndex: 'hubUrl', copyable: true },
                  { title: '进程 PID', dataIndex: 'pid' },
                  { title: '数据目录', dataIndex: 'dataDir', copyable: true },
                  { title: '数据库', dataIndex: 'db' },
                  { title: '鉴权', dataIndex: 'auth' },
                  {
                    title: '接口',
                    dataIndex: 'api',
                    render: (_: any, entity: any) => (
                      <Space wrap>
                        {(entity.api || []).map((v: string) => <a key={v} href={`/api/${v}`} target="_blank" rel="noreferrer">{v}</a>)}
                      </Space>
                    ),
                  },
                ]}
              />
            </ProCard>
          </Col>
          <Col xs={24} xl={14}>
            <ProCard bordered title="集成能力清单" style={{ height: '100%' }}>
              <Space direction="vertical" size={10} style={{ width: '100%' }}>
                {capabilities.map(([name, desc]) => (
                  <Space key={name} align="start">
                    <Badge status="processing" />
                    <Text strong style={{ minWidth: 130, display: 'inline-block' }}>{name}</Text>
                    <Text type="secondary">{desc}</Text>
                  </Space>
                ))}
              </Space>
            </ProCard>
          </Col>
        </Row>

        <ProCard bordered title="插件配置与版本" bodyStyle={{ padding: 0 }}>
          <ProTable
            rowKey={(r: any) => r.shop.shop_key}
            columns={pluginColumns}
            dataSource={settingsRows}
            search={false}
            options={false}
            pagination={false}
            scroll={{ x: 1210 }}
            locale={{
              emptyText: <EmptyBlock title="暂无插件配置数据" description="插件启动后会自动上报不含密钥明文的配置快照" />,
            }}
          />
        </ProCard>

        <ProCard
          bordered
          title="上报事件流"
          extra={
            <Space>
              <Text type="secondary" style={{ fontSize: 14 }}>最近 80 条</Text>
              <Select
                allowClear
                placeholder="全部事件类型"
                style={{ width: 170 }}
                value={eventType || undefined}
                onChange={(v) => setEventType(v || '')}
                options={Object.entries(EVENT_TYPE_LABEL).map(([value, m]) => ({ value, label: m.label }))}
              />
            </Space>
          }
          bodyStyle={{ padding: 0 }}
        >
          <ProTable
            rowKey="id"
            size="small"
            columns={eventColumns}
            dataSource={events.data?.events || []}
            loading={events.loading && !events.data}
            search={false}
            options={false}
            pagination={{ pageSize: 12, showSizeChanger: true }}
            scroll={{ x: 780 }}
            locale={{ emptyText: <EmptyBlock title="暂无事件" description="扩展上报后会实时出现在这里" /> }}
          />
        </ProCard>
      </Space>
    </PageContainer>
  );
}
