import React from 'react';
import { Tag, Tooltip, Typography } from 'antd';
import { ProTable } from '@ant-design/pro-components';
import { useHub } from '@/context';
import { fetchCommands } from '@/services/api';
import { usePoll } from '@/hooks';
import { COMMAND_LABELS, COMMAND_STATUS, fmtDateTime, shopName } from '@/utils';
import type { CommandRecord } from '@/types';

const { Text } = Typography;

function resultText(c: CommandRecord): string {
  if (!c.result) return '—';
  const data = c.result.data;
  if (data == null) return c.result.ok ? '成功' : '失败';
  if (typeof data === 'string') return data;
  if (typeof data === 'object') {
    if (data.error) return String(data.error);
    if (data.message) return String(data.message);
    if (data.updated) return `已更新：${data.updated.join(', ')}`;
    if (data.hasUpdate) return `发现新版本 v${data.latest}`;
    if (data.ok === false) return '失败';
    return '成功';
  }
  return String(data);
}

export default function CommandTable({ shopKey, limit = 30 }: { shopKey?: string; limit?: number }) {
  const { shops } = useHub();
  const poll = usePoll(() => fetchCommands({ shopKey, limit }), [shopKey, limit], 0, true, ['commands']);
  const shopMap = new Map(shops.map((s) => [s.shop_key, s]));
  const columns: any[] = [
    {
      title: '时间',
      dataIndex: 'createdAt',
      width: 160,
      render: (_: any, r: CommandRecord) => <Text type="secondary">{fmtDateTime(r.createdAt)}</Text>,
    },
    {
      title: '店铺',
      dataIndex: 'shopKey',
      width: 170,
      render: (_: any, r: CommandRecord) => {
        const s = shopMap.get(r.shopKey);
        return s ? shopName(s) : r.shopKey;
      },
    },
    {
      title: '指令',
      dataIndex: 'type',
      width: 170,
      render: (_: any, r: CommandRecord) => COMMAND_LABELS[r.type] || r.type,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 130,
      render: (_: any, r: CommandRecord) => {
        const m = COMMAND_STATUS[r.status] || { color: 'default', label: r.status };
        return <Tag color={m.color}>{m.label}</Tag>;
      },
    },
    {
      title: '结果',
      key: 'result',
      render: (_: any, c: CommandRecord) => {
        const text = resultText(c);
        return (
          <Tooltip title={c.result ? JSON.stringify(c.result) : ''}>
            <Text type={c.status === 'failed' ? 'danger' : undefined}>{text}</Text>
          </Tooltip>
        );
      },
    },
  ];
  return (
    <ProTable
      rowKey="id"
      size="small"
      columns={columns}
      dataSource={poll.data?.commands || []}
      loading={poll.loading && !poll.data}
      pagination={false}
      search={false}
      options={false}
      scroll={{ x: 760 }}
      style={{ padding: 0 }}
    />
  );
}
