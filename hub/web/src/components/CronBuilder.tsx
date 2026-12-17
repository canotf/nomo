import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Flex, InputNumber, Radio, Space, Tabs, Tag, Typography } from 'antd';
import {
  buildExpr,
  CRON_FIELDS,
  CRON_PRESETS,
  describeCron,
  formatFieldValue,
  isValidCron,
  parseExpr,
  type CronFieldDef,
  type CronFieldState,
  type CronState,
} from '@/utils/cron';

const { Text } = Typography;

function FieldPanel({
  field,
  state,
  onChange,
}: {
  field: CronFieldDef;
  state: CronFieldState;
  onChange: (next: CronFieldState) => void;
}) {
  const setType = (type: CronFieldState['type']) => {
    if (state.type === type) return;
    if (type === 'range') {
      onChange({ type, from: field.min, to: Math.min(field.min + 1, field.max) });
    } else if (type === 'step') {
      onChange({ type, step: 1 });
    } else if (type === 'list') {
      onChange({ type, values: new Set<number>() });
    } else {
      onChange({ type });
    }
  };

  const values = state.values || new Set<number>();
  const toggle = (v: number) => {
    const next = new Set(values);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    onChange({ ...state, values: next });
  };

  return (
    <Space direction="vertical" size={8} style={{ width: '100%' }}>
      <Radio.Group value={state.type} onChange={(e) => setType(e.target.value)} style={{ width: '100%' }}>
        <Space direction="vertical" size={8} style={{ width: '100%' }}>
          <Radio value="every">每{field.label}（*）</Radio>
          <Flex align="center" gap={10} wrap>
            <Radio value="range">范围</Radio>
            {state.type === 'range' ? (
              <Space size={6}>
                <Text>从</Text>
                <InputNumber
                  size="small"
                  min={field.min}
                  max={field.max}
                  value={state.from ?? field.min}
                  onChange={(v) => onChange({ ...state, from: Number(v ?? field.min) })}
                  style={{ width: 72 }}
                />
                <Text>到</Text>
                <InputNumber
                  size="small"
                  min={field.min}
                  max={field.max}
                  value={state.to ?? field.min}
                  onChange={(v) => onChange({ ...state, to: Number(v ?? field.min) })}
                  style={{ width: 72 }}
                />
              </Space>
            ) : null}
          </Flex>
          <Flex align="center" gap={10} wrap>
            <Radio value="step">周期</Radio>
            {state.type === 'step' ? (
              <Space size={6}>
                <Text>每</Text>
                <InputNumber
                  size="small"
                  min={1}
                  max={field.max}
                  value={state.step ?? 1}
                  onChange={(v) => onChange({ ...state, step: Number(v ?? 1) })}
                  style={{ width: 72 }}
                />
                <Text>{field.label}执行一次</Text>
              </Space>
            ) : null}
          </Flex>
          <Radio value="list">指定</Radio>
        </Space>
      </Radio.Group>

      {state.type === 'list' ? (
        <Flex vertical gap={8} style={{ width: '100%' }}>
          <Flex wrap gap={6}>
            {Array.from({ length: field.max - field.min + 1 }, (_, i) => field.min + i).map((v) => {
              const selected = values.has(v);
              return (
                <Button
                  key={v}
                  size="small"
                  type={selected ? 'primary' : 'default'}
                  onClick={() => toggle(v)}
                  style={{ minWidth: field.names ? 36 : 38, paddingInline: 6 }}
                >
                  {formatFieldValue(field, v)}
                </Button>
              );
            })}
          </Flex>
          <Space size={8}>
            <Button
              size="small"
              onClick={() => {
                const next = new Set<number>();
                for (let v = field.min; v <= field.max; v++) next.add(v);
                onChange({ ...state, values: next });
              }}
            >
              全选
            </Button>
            <Button size="small" onClick={() => onChange({ ...state, values: new Set<number>() })}>
              清空
            </Button>
          </Space>
        </Flex>
      ) : null}
    </Space>
  );
}

export default function CronBuilder({
  value,
  onChange,
}: {
  value?: string;
  onChange?: (value: string) => void;
}) {
  const initialExpr = value || '0 8-23 * * *';
  const [state, setState] = useState<CronState>(() => parseExpr(initialExpr));
  const [active, setActive] = useState('minute');
  const expr = useMemo(() => buildExpr(state), [state]);

  useEffect(() => {
    if (!value) {
      onChange?.(expr);
      return;
    }
    if (value !== expr) {
      setState(parseExpr(value));
    }
    // 只在外部传入的表达式变化时同步，避免覆盖用户正在编辑的状态
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const emit = (next: CronState) => {
    setState(next);
    const nextExpr = buildExpr(next);
    onChange?.(nextExpr);
  };

  const updateField = (key: string, next: CronFieldState) => {
    emit({ ...state, [key]: next });
  };

  const items = CRON_FIELDS.map((field) => ({
    key: field.key,
    label: field.label,
    children: (
      <FieldPanel field={field} state={state[field.key] || { type: 'every' }} onChange={(next) => updateField(field.key, next)} />
    ),
  }));

  return (
    <Space direction="vertical" size={10} style={{ width: '100%' }}>
      <Space wrap size={6}>
        {CRON_PRESETS.map((p) => (
          <Button
            key={p.value}
            size="small"
            type={expr === p.value ? 'primary' : 'default'}
            onClick={() => {
              const next = parseExpr(p.value);
              setState(next);
              onChange?.(p.value);
            }}
          >
            {p.label}
          </Button>
        ))}
      </Space>
      <Tabs
        type="card"
        size="small"
        activeKey={active}
        onChange={setActive}
        items={items}
      />
      <Alert
        type={isValidCron(expr) ? 'info' : 'error'}
        showIcon
        message={
          <Space wrap size={8}>
            <Text>表达式：</Text>
            <Tag color="purple" style={{ fontSize: 15, padding: '2px 8px', marginInlineEnd: 0 }}>{expr}</Tag>
            <Text type={isValidCron(expr) ? 'secondary' : 'danger'}>{describeCron(expr)}</Text>
          </Space>
        }
      />
    </Space>
  );
}
