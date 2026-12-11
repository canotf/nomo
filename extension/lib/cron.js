// 极简 cron 解析（5 段：分 时 日 月 周），按曼谷时区判断
const TZ = 'Asia/Shanghai';

function expandField(field, min, max) {
  const out = new Set();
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
    let start;
    let end;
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

export function parseCron(expr) {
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

export function isValidCron(expr) {
  return !!parseCron(expr);
}

function tzParts(date) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    minute: '2-digit',
    hour: '2-digit',
    day: '2-digit',
    month: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const map = {};
  for (const p of fmt.formatToParts(date)) map[p.type] = p.value;
  const dowMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    minute: Number(map.minute),
    hour: Number(map.hour) === 24 ? 0 : Number(map.hour),
    day: Number(map.day),
    month: Number(map.month),
    dow: dowMap[map.weekday] ?? 0,
  };
}

export function cronMatches(expr, date = new Date()) {
  const c = parseCron(expr);
  if (!c) return false;
  const t = tzParts(date);
  if (!c.minute.has(t.minute)) return false;
  if (!c.hour.has(t.hour)) return false;
  if (!c.month.has(t.month)) return false;
  // 日/周：有一个匹配即可（标准 cron 语义）
  const domOk = c.dom.has(t.day);
  const dowOk = c.dow.has(t.dow);
  const domRestricted = c.dom.size < 31;
  const dowRestricted = c.dow.size < 7;
  if (domRestricted && dowRestricted) return domOk || dowOk;
  return domOk && dowOk;
}

export function describeCron(expr) {
  if (!isValidCron(expr)) return '表达式无效';
  const c = parseCron(expr);
  const h = [...c.hour].sort((a, b) => a - b);
  const m = [...c.minute].sort((a, b) => a - b);
  const allDays = c.dom.size === 31 && c.month.size === 12 && c.dow.size === 7;
  const one = (set) => set.size === 1;
  const contiguous = h.length === h[h.length - 1] - h[0] + 1;

  if (one(c.minute) && allDays) {
    const mm = String(m[0]).padStart(2, '0');
    if (one(c.hour)) return `每天 ${String(h[0]).padStart(2, '0')}:${mm}（北京时间）`;
    if (contiguous) {
      return m[0] === 0
        ? `每天 ${h[0]}:00 – ${h[h.length - 1]}:00 整点（北京时间）`
        : `每天 ${h[0]}:${mm} – ${h[h.length - 1]}:${mm}，每小时（北京时间）`;
    }
    return `每天 ${h.join('/')} 点的第 ${mm} 分（北京时间）`;
  }
  if (one(c.minute) && one(c.hour) && !allDays) {
    return `按日期/星期触发：${String(h[0]).padStart(2, '0')}:${String(m[0]).padStart(2, '0')}（北京时间）`;
  }
  return '自定义表达式（北京时间）';
}
