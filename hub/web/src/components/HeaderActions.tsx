import React from 'react';
import { Badge, Button, Select, Space, Tag, Tooltip, Typography, message } from 'antd';
import { ReloadOutlined, ShopOutlined, WarningOutlined } from '@ant-design/icons';
import { useHub } from '@/context';
import { timeAgo } from '@/utils';

const { Text } = Typography;

export default function HeaderActions() {
  const { shops, selectedShopKey, setSelectedShopKey, lastUpdated, error, refresh } = useHub();
  const options = [
    {
      value: '',
      label: (
        <span>
          <ShopOutlined style={{ marginRight: 6 }} />
          全部店铺（{shops.length}）
        </span>
      ),
    },
    ...shops.map((s) => ({
      value: s.shop_key,
      label: (
        <span>
          <Badge status={s.online ? 'success' : 'default'} style={{ marginRight: 6 }} />
          {s.shop_name || s.seller_id || s.shop_key}
          {s.region ? ` · ${s.region}` : ''}
        </span>
      ),
    })),
  ];

  return (
    <Space size={8} wrap>
      {error ? (
        <Tooltip title={`中台服务连接失败：${error}`}>
          <Tag color="red" icon={<WarningOutlined />}>连接异常</Tag>
        </Tooltip>
      ) : (
        <Tooltip title="数据每 8 秒自动刷新">
          <Tag icon={<Badge status="success" />}>{lastUpdated ? timeAgo(lastUpdated) : '同步中'}</Tag>
        </Tooltip>
      )}
      <Select
        value={selectedShopKey}
        onChange={setSelectedShopKey}
        options={options}
        showSearch={false}
        style={{ width: 236 }}
        popupMatchSelectWidth={300}
      />
      <Button
        icon={<ReloadOutlined />}
        onClick={async () => {
          await refresh();
          message.success('列表已刷新');
        }}
      >
        刷新
      </Button>
    </Space>
  );
}
