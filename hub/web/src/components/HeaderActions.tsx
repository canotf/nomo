import React from 'react';
import { Badge, Button, Select, Space, Tooltip, Typography, message } from 'antd';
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
          <Space size={6}>
            <WarningOutlined style={{ color: '#ff4d4f' }} />
            <Text type="danger">连接异常</Text>
          </Space>
        </Tooltip>
      ) : (
        <Space size={6}>
          <Badge status="success" />
          <Text type="secondary">{lastUpdated ? timeAgo(lastUpdated) : '同步中'}</Text>
        </Space>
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
