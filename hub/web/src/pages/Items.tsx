import React, { useEffect, useMemo, useState } from 'react';
import { Button, Image, Input, Select, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { PageContainer, ProCard } from '@ant-design/pro-components';
import { fetchErpShops, fetchItemCounts, searchItems } from '@/services/api';
import { EmptyBlock, erpErrorText } from '@/components/common';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { fmtNum } from '@/utils';
import type { ErpShop, ItemRow } from '@/types';

const { Text, Link } = Typography;

const SHOP_STORE = 'nomo.items.shops';
const PAGE_SIZE = 20;

/** 状态 Tab（实测枚举） */
const STATUS_TABS = [
  { key: 'onsale', label: '在售' },
  { key: 'forsale', label: '仓库' },
  { key: 'suspendSales', label: '停售' },
  { key: 'draft', label: '草稿' },
  { key: 'deleted', label: '已删除' },
];

/** 排序字段（实测有效） */
const SORT_OPTIONS = [
  { label: '默认', value: '' },
  { label: '创建时间', value: 'gmtCreate' },
  { label: '修改时间', value: 'gmtModified' },
  { label: '库存', value: 'stock' },
  { label: '价格', value: 'originalPrice' },
  { label: '销量', value: 'sellCnt' },
];

/** 可复制文本 */
function CopyText({ value, label }: { value: string; label: string }) {
  return (
    <Tooltip title={`复制${label}`}>
      <Text
        copyable={{ text: value, tooltips: [`复制${label}`, '已复制'] }}
        style={{ fontSize: 12, fontFamily: 'Consolas, monospace' }}
      >
        {value}
      </Text>
    </Tooltip>
  );
}

export default function Items() {
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [shops, setShops] = useState<ErpShop[]>([]);
  const [shopIds, setShopIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [platformItemId, setPlatformItemId] = useState('');
  const [skuNum, setSkuNum] = useState('');
  const [sortField, setSortField] = useState('');
  const [sortType, setSortType] = useState<'asc' | 'desc'>('desc');
  const [status, setStatus] = useState('onsale');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [rows, setRows] = useState<ItemRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');

  // 店铺列表（含与我们系统店铺的匹配）；缓存避免每次刷新都打接口
  useEffect(() => {
    let alive = true;
    const cached = sessionStorage.getItem(SHOP_STORE);
    if (cached) {
      try {
        setShops(JSON.parse(cached));
        setLoading(false);
      } catch (e) {
        /* ignore */
      }
    }
    fetchErpShops()
      .then((r) => {
        if (!alive) return;
        setShops(r.shops || []);
        sessionStorage.setItem(SHOP_STORE, JSON.stringify(r.shops || []));
        setError(r.error || '');
      })
      .catch((e) => alive && setError(erpErrorText(String(e.message || e))))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const shopOptions = useMemo(
    () =>
      shops.map((s) => ({
        value: s.msShopId,
        label: s.ourShopName ? `${s.name}（${s.ourShopName}）` : `${s.name}（未匹配）`,
        sellerId: s.sellerId,
      })),
    [shops]
  );

  const filters = useMemo(
    () => ({ shopIds, title, platformItemId, skuNum, skuNumRp: 'eq' as const }),
    [shopIds, title, platformItemId, skuNum]
  );

  async function load(nextPage = page) {
    setSearching(true);
    setError('');
    try {
      const r = await searchItems({
        ...filters,
        sortField,
        sortType,
        status,
        page: nextPage,
        pageSize: PAGE_SIZE,
      });
      setRows(r.rows || []);
      setTotal(r.total || 0);
      setPage(nextPage);
      if (r.error) setError(erpErrorText(r.error));
      // 状态计数后台补，不阻塞列表
      fetchItemCounts(filters)
        .then((c) => c.ok && setCounts(c.counts || {}))
        .catch(() => {});
    } catch (e) {
      setRows([]);
      setTotal(0);
      setError(erpErrorText(String((e as Error).message || e)));
    } finally {
      setSearching(false);
    }
  }

  // 首次进页 + 店铺就绪后自动查一次
  useEffect(() => {
    if (!loading) load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  const columns = [
    {
      title: '产品信息',
      dataIndex: 'title',
      width: 380,
      render: (_: unknown, r: ItemRow) => (
        <div style={{ display: 'flex', gap: 10 }}>
          <Image src={r.picUrl} width={56} height={56} style={{ borderRadius: 4, objectFit: 'cover', flex: 'none' }} fallback="" preview={{ mask: '查看' }} />
          <div style={{ minWidth: 0 }}>
            <Tooltip title={r.title}>
              <div
                style={{
                  fontSize: 12,
                  lineHeight: 1.5,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {r.itemUrl ? (
                  <Link href={r.itemUrl} target="_blank" rel="noopener" style={{ fontSize: 12 }}>
                    {r.title}
                  </Link>
                ) : (
                  r.title
                )}
              </div>
            </Tooltip>
            <Space size={8} style={{ marginTop: 2 }}>
              <CopyText label="产品ID" value={r.platformItemId} />
            </Space>
          </div>
        </div>
      ),
    },
    {
      title: '店铺',
      width: 140,
      render: (_: unknown, r: ItemRow) => (
        <div>
          <div style={{ fontSize: 12 }}>{r.shopName || r.msShopId}</div>
          <Tag color={r.site === 'TH' ? 'green' : 'blue'} style={{ marginTop: 2, fontSize: 12 }}>
            {r.site}
          </Tag>
        </div>
      ),
    },
    {
      title: '类目',
      dataIndex: 'breadcrumb',
      width: 180,
      ellipsis: true,
      render: (v: string) => (
        <Tooltip title={v}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {v || '—'}
          </Text>
        </Tooltip>
      ),
    },
    {
      title: '价格',
      dataIndex: 'originalPrice',
      width: 100,
      sorter: true,
      render: (v: number, r: ItemRow) => (
        <Text style={{ fontSize: 12 }}>
          {r.currency} {fmtNum(v)}
        </Text>
      ),
    },
    {
      title: '库存',
      dataIndex: 'stock',
      width: 90,
      sorter: true,
      render: (v: number) => <Text style={{ fontSize: 12 }}>{fmtNum(v)}</Text>,
    },
    {
      title: 'SKU数',
      dataIndex: 'skuCount',
      width: 80,
      render: (v: number) => <Text style={{ fontSize: 12 }}>{fmtNum(v)}</Text>,
    },
    {
      title: '销量',
      dataIndex: 'sellCnt',
      width: 80,
      sorter: true,
      render: (v: number) => <Text style={{ fontSize: 12 }}>{fmtNum(v)}</Text>,
    },
    {
      title: '更新时间',
      dataIndex: 'gmtModified',
      width: 130,
      render: (v: string) => (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {v || '—'}
        </Text>
      ),
    },
    {
      title: '操作',
      width: 110,
      render: (_: unknown, r: ItemRow) => (
        <Space direction="vertical" size={2}>
          {r.itemUrl ? (
            <Link href={r.itemUrl} target="_blank" rel="noopener" style={{ fontSize: 12 }}>
              查看商品
            </Link>
          ) : null}
          <CopyText label="产品ID" value={r.platformItemId} />
        </Space>
      ),
    },
  ];

  return (
    <PageContainer title="商品列表">
      <ProCard bodyStyle={{ padding: 16 }}>
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Space size={12} wrap>
            <Select
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="店铺（可多选）"
              style={{ minWidth: 320 }}
              value={shopIds}
              onChange={setShopIds}
              options={shopOptions}
            />
            <Input
              placeholder="产品名称（多个用逗号分隔）"
              allowClear
              style={{ width: 260 }}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onPressEnter={() => load(1)}
            />
            <Input
              placeholder="产品ID（多个用逗号分隔）"
              allowClear
              style={{ width: 220 }}
              value={platformItemId}
              onChange={(e) => setPlatformItemId(e.target.value)}
              onPressEnter={() => load(1)}
            />
            <Input
              placeholder="SKUID（多个用逗号分隔）"
              allowClear
              style={{ width: 220 }}
              value={skuNum}
              onChange={(e) => setSkuNum(e.target.value)}
              onPressEnter={() => load(1)}
            />
            <Select
              style={{ width: 130 }}
              value={sortField}
              onChange={setSortField}
              options={SORT_OPTIONS}
              placeholder="排序字段"
            />
            <Select
              style={{ width: 90 }}
              value={sortType}
              onChange={setSortType}
              options={[
                { label: '降序', value: 'desc' },
                { label: '升序', value: 'asc' },
              ]}
              disabled={!sortField}
            />
            <Button type="primary" icon={<SearchOutlined />} loading={searching} onClick={() => load(1)}>
              搜索
            </Button>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                setTitle('');
                setPlatformItemId('');
                setSkuNum('');
                setSortField('');
                setSortType('desc');
                setShopIds([]);
                setTimeout(() => load(1), 0);
              }}
            >
              重置
            </Button>
          </Space>

          <Space size={0} wrap>
            {STATUS_TABS.map((t) => {
              const on = status === t.key;
              const cnt = counts[t.key];
              return (
                <Button
                  key={t.key}
                  type={on ? 'primary' : 'text'}
                  size="small"
                  style={{ marginRight: 8 }}
                  onClick={() => {
                    setStatus(t.key);
                    setTimeout(() => load(1), 0);
                  }}
                >
                  {t.label}
                  {cnt != null ? ` (${fmtNum(cnt)})` : ''}
                </Button>
              );
            })}
          </Space>

          {error ? (
            <Text type="danger" style={{ fontSize: 12 }}>
              {error}
            </Text>
          ) : null}

          {loading || searching ? (
            <LoadingSkeleton loading variant="table" />
          ) : rows.length === 0 ? (
            <EmptyBlock title="暂无商品" />
          ) : (
            <Table<ItemRow>
              rowKey="itemId"
              size="small"
              loading={searching}
              columns={columns as never}
              dataSource={rows}
              pagination={{
                current: page,
                pageSize: PAGE_SIZE,
                total,
                showSizeChanger: false,
                showTotal: (t) => `共 ${fmtNum(t)} 个商品`,
                onChange: (p) => load(p),
              }}
              scroll={{ x: 1300 }}
              onChange={(_p, _f, sorter: never) => {
                const s = Array.isArray(sorter) ? sorter[0] : sorter;
                if (s && s.field) {
                  setSortField(String(s.field));
                  setSortType(s.order === 'ascend' ? 'asc' : 'desc');
                  setTimeout(() => load(1), 0);
                }
              }}
            />
          )}
        </Space>
      </ProCard>
    </PageContainer>
  );
}
