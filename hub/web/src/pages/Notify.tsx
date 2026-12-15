import React, { useMemo, useState } from 'react';
import { Button, Col, Row, Space, Tag, Typography, message } from 'antd';
import {
  BellOutlined,
  CheckCircleOutlined,
  EditOutlined,
  SendOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import {
  ModalForm,
  PageContainer,
  ProCard,
  ProForm,
  ProFormSwitch,
  ProFormText,
  ProTable,
} from '@ant-design/pro-components';
import { useHub } from '@/context';
import { fmtCronLabel, shopSettings, shopName, timeAgo } from '@/utils';
import { isValidCron } from '@/utils/cron';
import { EmptyBlock, KpiGrid, ShopCell, StatCard } from '@/components/common';
import CommandTable from '@/components/CommandTable';
import CronBuilder from '@/components/CronBuilder';

const { Text } = Typography;

export default function Notify() {
  const { scopedShops, selectedShopKey, runCommand } = useHub();
  const [editing, setEditing] = useState<any>(null);

  const rows = useMemo(
    () =>
      scopedShops.map((s) => {
        const settings = shopSettings(s);
        return {
          shop: s,
          settings,
          notify: settings?.notify || null,
          cron: settings?.reportCron || '',
          lastReport: settings?.lastReport || null,
          updateConfig: settings?.updateConfig || { auto: true, feishu: true },
          updateInfo: settings?.updateInfo || null,
          ts: s.snapshots?.['settings.snapshot']?.ts || 0,
        };
      }),
    [scopedShops]
  );

  const configured = rows.filter((r) => r.notify?.configured).length;
  const appReady = rows.filter((r) => r.notify?.hasApp).length;
  const reportOk = rows.filter((r) => r.lastReport && r.lastReport.ok).length;
  const updates = rows.filter((r) => r.updateInfo).length;

  const target = (type: string) => {
    if (selectedShopKey) runCommand({ shopKey: selectedShopKey, type });
    else if (scopedShops.length) runCommand({ shopKeys: scopedShops.map((s) => s.shop_key), type });
  };

  const submitEdit = async (v: any) => {
    const payload: any = {
      reportCron: String(v.cron || '').trim() || '0 8-23 * * *',
      updateConfig: { auto: !!v.updateAuto, feishu: !!v.updateFeishu },
      notify: { enabled: !!v.notifyEnabled },
    };
    if (String(v.url || '').trim()) payload.notify.url = String(v.url).trim();
    if (String(v.appId || '').trim()) payload.notify.appId = String(v.appId).trim();
    if (String(v.appSecret || '').trim()) payload.notify.appSecret = String(v.appSecret).trim();
    const ok = await runCommand({ shopKey: editing.shop.shop_key, type: 'set-config', payload });
    if (ok) {
      setEditing(null);
      message.info('配置指令已排队，插件拉取后约 1 分钟生效');
    }
    return true;
  };

  const columns: any[] = [
    {
      title: '店铺',
      key: 'shop',
      width: 205,
      fixed: 'left',
      render: (_: any, r: any) => <ShopCell shop={r.shop} />,
    },
    {
      title: '飞书机器人',
      key: 'notify',
      width: 136,
      render: (_: any, r: any) => {
        if (!r.notify) return <Text type="secondary">未上报</Text>;
        return (
          <Space direction="vertical" size={2}>
            <Tag color={r.notify.configured ? 'green' : 'default'}>{r.notify.configured ? '已配置' : '未配置'}</Tag>
            {r.notify.configured ? (
              <Text type="secondary" style={{ fontSize: 14 }}>{r.notify.hasApp ? '已启用评价图片上传' : '评价图片使用链接'}</Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: '日报 Cron',
      key: 'cron',
      width: 155,
      render: (_: any, r: any) => (
        <Space direction="vertical" size={0}>
          <span>{fmtCronLabel(r.cron)}</span>
          <Text code type="secondary">{r.cron || '0 8-23 * * *'}</Text>
        </Space>
      ),
    },
    {
      title: '最近日报',
      key: 'lastReport',
      width: 150,
      render: (_: any, r: any) =>
        r.lastReport ? (
          <Space direction="vertical" size={2}>
            <Tag color={r.lastReport.ok ? 'green' : 'red'}>{r.lastReport.ok ? '发送成功' : '发送失败'}</Tag>
            <Text type="secondary" style={{ fontSize: 14 }}>{String(r.lastReport.at || '').replace('T', ' ').slice(0, 16)}</Text>
          </Space>
        ) : (
          <Text type="secondary">尚未发送</Text>
        ),
    },
    {
      title: '版本更新',
      key: 'update',
      width: 155,
      render: (_: any, r: any) => (
        <Space direction="vertical" size={2}>
          <span>当前 {r.shop.version ? `v${r.shop.version}` : '—'}</span>
          {r.updateInfo ? (
            <Tag color="orange">发现 v{r.updateInfo.version}</Tag>
          ) : (
            <Text type="secondary" style={{ fontSize: 14 }}>
              {r.updateConfig?.auto !== false ? '自动检查已开启' : '自动检查已关闭'}
              {r.settings?.updateCheckedAt ? ` · ${timeAgo(r.settings.updateCheckedAt)}` : ''}
            </Text>
          )}
          {r.settings?.updateError ? <Text type="danger" style={{ fontSize: 14 }}>检查失败：{r.settings.updateError}</Text> : null}
        </Space>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 270,
      fixed: 'right',
      render: (_: any, r: any) => (
        <Space size={0} wrap>
          <Button type="link" size="small" icon={<SendOutlined />} onClick={() => runCommand({ shopKey: r.shop.shop_key, type: 'notify-test' })}>
            测试消息
          </Button>
          <Button type="link" size="small" icon={<SendOutlined />} onClick={() => runCommand({ shopKey: r.shop.shop_key, type: 'ratings-test-card' })}>
            评价卡片
          </Button>
          <Button type="link" size="small" icon={<BellOutlined />} onClick={() => runCommand({ shopKey: r.shop.shop_key, type: 'report-now' })}>
            立即日报
          </Button>
          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => setEditing(r)}>
            修改配置
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <PageContainer
      title="飞书与日报"
      subTitle="集中查看各店铺的飞书机器人配置、日报计划与版本更新状态，测试与修改配置均通过指令下发"
      extra={
        <Space>
          <Button icon={<SendOutlined />} onClick={() => target('notify-test')} disabled={!scopedShops.length}>测试消息</Button>
          <Button icon={<BellOutlined />} onClick={() => target('report-now')} disabled={!scopedShops.length}>发送日报</Button>
          <Button icon={<SyncOutlined />} onClick={() => target('check-update')} disabled={!scopedShops.length}>检查更新</Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <KpiGrid>
          <StatCard title="已配置飞书" value={configured} suffix={`/ ${rows.length} 家`} icon={<BellOutlined />} accent="#1677ff" footer={`${appReady} 家启用评价图片上传`} />
          <StatCard title="日报发送成功" value={reportOk} suffix="家" icon={<CheckCircleOutlined />} accent="#16a34a" footer="最近一次日报状态" />
          <StatCard title="发现新版本" value={updates} suffix="家" accent="#faad14" footer="版本检查每 6 小时自动执行" />
          <StatCard title="配置上报店铺" value={rows.filter((r) => r.ts).length} suffix={`/ ${rows.length} 家`} accent="#7c3aed" footer="配置快照不包含 Webhook 与 App Secret 明文" />
        </KpiGrid>

        <ProCard bordered title="店铺通知配置" bodyStyle={{ padding: 0 }}>
          <ProTable
            rowKey={(r: any) => r.shop.shop_key}
            columns={columns}
            dataSource={rows}
            search={false}
            options={false}
            pagination={false}
            scroll={{ x: 1060 }}
            locale={{
              emptyText: <EmptyBlock title="暂无通知配置数据" description="扩展启动后会自动把各店铺的飞书与日报配置（不含密钥明文）同步到中台" />,
            }}
          />
        </ProCard>

        <ProCard bordered title="最近指令记录" extra={<Text type="secondary" style={{ fontSize: 14 }}>每 8 秒自动刷新</Text>} bodyStyle={{ padding: 0 }}>
          <CommandTable shopKey={selectedShopKey || undefined} limit={20} />
        </ProCard>
      </Space>

      <ModalForm
        key={editing?.shop.shop_key || 'notify-form'}
        title={`修改通知配置 · ${editing ? shopName(editing.shop) : ''}`}
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onFinish={submitEdit}
        modalProps={{ destroyOnClose: true, okText: '发送配置指令', cancelText: '取消', width: 720 }}
        initialValues={
          editing
            ? {
                cron: editing.cron || '0 8-23 * * *',
                notifyEnabled: editing.notify?.enabled !== false,
                updateAuto: editing.updateConfig?.auto !== false,
                updateFeishu: editing.updateConfig?.feishu !== false,
                url: '',
                appId: '',
                appSecret: '',
              }
            : {}
        }
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 14 }}>
          中台不保存飞书 Webhook / App Secret 明文。Webhook 与 App 凭证留空表示保持不变；填写后通过本机回环指令下发到对应浏览器。
        </Typography.Paragraph>
        <ProFormSwitch label="飞书通知开关" name="notifyEnabled" />
        <ProFormText label="飞书机器人 Webhook（留空保持不变）" name="url" placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..." allowClear />
        <Row gutter={12}>
          <Col span={12}>
            <ProFormText label="飞书 App ID（可选）" name="appId" placeholder="留空保持不变" allowClear />
          </Col>
          <Col span={12}>
            <ProFormText.Password label="飞书 App Secret（可选）" name="appSecret" placeholder="留空保持不变" allowClear />
          </Col>
        </Row>
        <ProForm.Item
          label="日报 Cron 表达式（可视化配置）"
          name="cron"
          rules={[
            { required: true, message: '请配置日报触发时间' },
            {
              validator: async (_: any, val: any) => {
                if (!isValidCron(String(val || ''))) throw new Error('Cron 表达式无效');
              },
            },
          ]}
        >
          <CronBuilder />
        </ProForm.Item>
        <Row gutter={12}>
          <Col span={12}>
            <ProFormSwitch label="自动检查更新" name="updateAuto" />
          </Col>
          <Col span={12}>
            <ProFormSwitch label="新版本飞书提醒" name="updateFeishu" />
          </Col>
        </Row>
      </ModalForm>
    </PageContainer>
  );
}
