export interface CronFieldDef {
  key: string;
  label: string;
  min: number;
  max: number;
  pad: number;
  names?: string[];
}

export interface CronFieldState {
  type: 'every' | 'range' | 'step' | 'list';
  from?: number;
  to?: number;
  step?: number;
  values?: Set<number>;
}

export type CronState = Record<string, CronFieldState>;

export const CRON_FIELDS: CronFieldDef[] = [
  { key: 'minute', label: '分钟', min: 0, max: 59, pad: 2 },
  { key: 'hour', label: '小时', min: 0, max: 23, pad: 2 },
  { key: 'day', label: '日', min: 1, max: 31, pad: 2 },
  { key: 'month', label: '月', min: 1, max: 12, pad: 2 },
  { key: 'week', label: '周', min: 0, max: 6, pad: 0, names: ['日', '一', '二', '三', '四', '五', '六'] },
];

const ORDER = ['minute', 'hour', 'day', 'month', 'week'];
const TZ = 'Asia/Shanghai';

export function emptyCronState(): CronState {
  return {
    minute: { type: 'every' },
    hour: { type: 'every' },
    day: { type: 'every' },
    month: { type: 'every' },
    week: { type: 'every' },
  };
}

function fieldExpr(st: CronFieldState | undefined): string {
  if (!st) return '*';
  if (st.type === 'range') {
    const a = Number(st.from);
    const b = Number(st.to);
    if (Number.isFinite(a) && Number.isFinite(b) && a <= b) return `${a}-${b}`;
    return '*';
  }
  if (st.type === 'step') {
    const n = Number(st.step);
    if (!Number.isFinite(n) || n <= 0) return '*';
    return `*/${n}`;
  }
  if (st.type === 'list') {
    const vals = [...(st.values || [])].sort((a, b) => a - b);
    return vals.length ? vals.join(',') : '*';
  }
  return '*';
}

export function buildExpr(state: CronState): string {
  return ORDER.map((k) => fieldExpr(state[k])).join(' ');
}

export function parseExpr(expr?: string): CronState {
  const st = emptyCronState();
  const parts = String(expr || '').trim().split(/\s+/);
  if (parts.length !== 5) return st;
  ORDER.forEach((k, i) => {
    const p = parts[i];
    if (!p || p === '*') return;
    if (/^\*\/\d+$/.test(p)) {
      st[k] = { type: 'step', step: Number(p.slice(2)) };
    } else if (/^\d+-\d+$/.test(p)) {
      const [a, b] = p.split('-').map(Number);
      st[k] = { type: 'range', from: a, to: b };
    } else if (/^\d+(,\d+)*$/.test(p)) {
      st[k] = { type: 'list', values: new Set(p.split(',').map(Number)) };
    } else {
      const n = Number(p);
      st[k] = { type: 'list', values: new Set(Number.isFinite(n) ? [n] : []) };
    }
  });
  return st;
}

function expandField(field: string, min: number, max: number) {
  const out = new Set<number>();
  for (const part of String(field).split(',')) {
    const p = part.trim();
    if (!p) return null;
    let step = 1;
    let range = p;
    const m = /^(.+)\/(\d+)$/.exec(p);
    if (m) {
      range = m[1];
      step = Number(m[2]);
    }
    let start: number;
    let end: number;
    if (range === '*') {
      start = min;
      end = max;
    } else if (range.includes('-')) {
      const [a, b] = range.split('-').map(Number);
      start = a;
      end = b;
    } else {
      start = Number(range);
      end = start;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
    if (start < min || end > max || start > end) return null;
    for (let v = start; v <= end; v += step) out.add(v);
  }
  return out.size ? out : null;
}

export function parseCron(expr: string) {
  const parts = String(expr || '').trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const minute = expandField(parts[0], 0, 59);
  const hour = expandField(parts[1], 0, 23);
  const dom = expandField(parts[2], 1, 31);
  const month = expandField(parts[3], 1, 12);
  const dow = expandField(parts[4], 0, 6);
  if (!minute || !hour || !dom || !month || !dow) return null;
  return { minute, hour, dom, month, dow };
}

export function isValidCron(expr: string): boolean {
  return !!parseCron(expr);
}

export function describeCron(expr: string): string {
  if (!isValidCron(expr)) return '表达式无效';
  const c = parseCron(expr)!;
  const h = [...c.hour].sort((a, b) => a - b);
  const m = [...c.minute].sort((a, b) => a - b);
  const allDays = c.dom.size === 31 && c.month.size === 12 && c.dow.size === 7;
  const one = (set: Set<number>) => set.size === 1;
  const contiguous = h.length === h[h.length - 1] - h[0] + 1;

  if (one(c.minute) && allDays) {
    const mm = String(m[0]).padStart(2, '0');
    if (one(c.hour)) return `每天 ${String(h[0]).padStart(2, '0')}:${mm}（北京时间）`;
    if (contiguous) {
      return m[0] === 0
        ? `每天 ${h[0]}:00 至 ${h[h.length - 1]}:00 整点（北京时间）`
        : `每天 ${h[0]}:${mm} 至 ${h[h.length - 1]}:${mm}，每小时（北京时间）`;
    }
    return `每天 ${h.join('/')} 点的第 ${mm} 分（北京时间）`;
  }
  if (one(c.minute) && one(c.hour) && !allDays) {
    return `按日期 / 星期触发 ${String(h[0]).padStart(2, '0')}:${String(m[0]).padStart(2, '0')}（北京时间）`;
  }
  return '自定义表达式（北京时间）';
}

export function formatFieldValue(f: CronFieldDef, v: number): string {
  return f.names ? f.names[v] : String(v).padStart(f.pad, '0');
}

export const CRON_PRESETS = [
  { label: '每天 8–23 点整点（默认）', value: '0 8-23 * * *' },
  { label: '每小时', value: '0 * * * *' },
  { label: '每天 09:00', value: '0 9 * * *' },
  { label: '每 30 分钟', value: '*/30 * * * *' },
  { label: '工作日 09:00', value: '0 9 * * 1-5' },
];

export { TZ };
