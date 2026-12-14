// 大屏渲染：读后台聚合数据 → 画 KPI / 趋势 / 广告 / 订单 / 热卖 / 待处理
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Bangkok';

function localGmtLabel() {
  const offset = -new Date().getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `GMT${sign}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`;
}
const STAGE_W = 1600;
const STAGE_H = 900;
const REFRESH_MS = 60 * 1000;

const $ = (id) => document.getElementById(id);
const stage = $('stage');

let lastData = null;
let loading = false;
let firstPaint = false;
let lastLoadAt = 0;

/* ---------------- 工具 ---------------- */

function esc(s) {
  return String(s == null ? '' : s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function fmtNum(v, digits = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function compact(v) {
  const n = Math.abs(Number(v) || 0);
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(Math.round(n));
}

const CURRENCY_SIGN = {
  THB: '฿',
  USD: '$',
  CNY: '¥',
  MYR: 'RM',
  PHP: '₱',
  VND: '₫',
  IDR: 'Rp',
  SGD: 'S$',
  GBP: '£',
  EUR: '€',
};

function signOf(cur) {
  return CURRENCY_SIGN[String(cur || '').toUpperCase()] || (cur ? String(cur) + ' ' : '');
}

function money(v, cur, digits = 0) {
  return signOf(cur) + fmtNum(v, digits);
}

function hourNow() {
  const h = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    hour12: false,
  }).format(new Date());
  return Number(h) % 24;
}

function dayKey(offsetDays = 0) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + offsetDays * 86400000));
}

function fmtDelta(cur, prev) {
  if (prev == null) return '';
  if (!prev) return '<span class="delta flat">昨日 0</span>';
  const pct = ((cur - prev) / prev) * 100;
  const cls = pct > 0.5 ? 'up' : pct < -0.5 ? 'down' : 'flat';
  const txt = `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
  return `<span class="delta ${cls}">${txt}</span>`;
}

function fmtLeft(ms) {
  if (!ms || ms <= 0) return '已结束';
  const total = Math.floor(ms / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (d > 0) return `${d}天${h}时`;
  if (h > 0) return `${h}时${m}分`;
  return `${m}分`;
}

/* ---------------- 时钟 / 缩放 ---------------- */

function tickClock() {
  const now = new Date();
  const date = new Intl.DateTimeFormat('zh-CN', {
    timeZone: TZ,
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).format(now);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);
  $('clock-date').textContent = `${date} · ${localGmtLabel()}`;
  $('clock-time').textContent = time;
}

function fitStage() {
  const scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  stage.style.setProperty('--scale', String(Math.max(scale, 0.1)));
}

/* ---------------- KPI ---------------- */

function kpiCard({ label, value, unit, sub, delta, accent, index }) {
  return (
    `<article class="kpi-card ${accent || ''}">` +
    `<div class="kpi-top"><span class="kpi-label">${esc(label)}</span>` +
    `<span class="kpi-index">${esc(index || '')}</span></div>` +
    `<div class="kpi-value">${value}${unit ? `<small>${esc(unit)}</small>` : ''}</div>` +
    `<div class="kpi-bottom"><span>${sub || ''}</span>${delta || ''}</div>` +
    `</article>`
  );
}

function renderKpis(d) {
  const o = d.orders || {};
  const today = o.today || { count: 0, gmv: 0 };
  const yest = o.yesterday || { count: 0, gmv: 0 };
  const cur = o.currency || 'THB';
  const ok = !!o.ok;
  const orderSourceLabel = o.source === 'tk' ? 'TikTok 订单' : o.source === 'erp' ? '妙手 ERP' : '订单未连接';

  const ads = d.ads || {};
  const adsOk = !!ads && !ads.error;
  const chat = d.chat || {};
  const chatTotal = num(chat.total);
  const chatPeople = (chat.rows || []).length;

  const ret = d.returns || {};
  const retM = num(ret.merchant && ret.merchant.count);
  const retP = num(ret.platform && ret.platform.count);

  const ratings = d.ratings || {};
  const rateCount = ratings.ok ? num(ratings.count) : null;
  const rateItems = (ratings.ok && ratings.items) || [];
  const avgStar = rateItems.length
    ? rateItems.reduce((s, r) => s + num(r.star), 0) / rateItems.length
    : 0;

  let walletNum = '';
  let walletCur = 'USD';
  if (d.wallet) {
    const m = String(d.wallet).match(/([\d.,]+)\s*([A-Za-z]{3})?/);
    if (m) {
      walletNum = m[1];
      walletCur = (m[2] || 'USD').toUpperCase();
    }
  }

  const cards = [
    kpiCard({
      label: '今日 GMV',
      value: ok ? money(today.gmv, cur) : '—',
      accent: 'violet',
      index: '01',
      sub: ok ? `昨日 ${money(yest.gmv, cur)}` : orderSourceLabel,
      delta: ok ? fmtDelta(today.gmv, yest.gmv) : '',
    }),
    kpiCard({
      label: '今日订单',
      value: ok ? fmtNum(today.count) : '—',
      unit: ok ? '单' : '',
      accent: 'cyan',
      index: '02',
      sub: ok ? `昨日 ${fmtNum(yest.count)} 单` : orderSourceLabel,
      delta: ok ? fmtDelta(today.count, yest.count) : '',
    }),
    kpiCard({
      label: '广告花费',
      value: adsOk ? money(ads.cost, 'USD', 2) : '—',
      accent: 'orange',
      index: '03',
      sub: adsOk ? `${fmtNum(ads.orders)} 单 · CPO $${fmtNum(ads.cpo, 2)}` : adsHint(ads.error),
    }),
    kpiCard({
      label: '广告 ROI',
      value: adsOk ? fmtNum(ads.roi, 2) : '—',
      accent: 'green',
      index: '04',
      sub: adsOk ? `收入 $${fmtNum(ads.revenue, 2)}` : adsHint(ads.error),
    }),
    kpiCard({
      label: '未读消息',
      value: fmtNum(chatTotal),
      unit: '条',
      accent: 'red',
      index: '05',
      sub: chatPeople ? `${chatPeople} 人待回复` : '全部已读',
    }),
    kpiCard({
      label: '售后待处理',
      value: fmtNum(retM + retP),
      unit: '单',
      accent: 'orange',
      index: '06',
      sub: `商家 ${retM} · 平台 ${retP}${num(ret.unread) ? ` · 新 ${num(ret.unread)}` : ''}`,
    }),
    kpiCard({
      label: '待回复评价',
      value: rateCount == null ? '—' : fmtNum(rateCount),
      unit: rateCount == null ? '' : '条',
      accent: 'violet',
      index: '07',
      sub: rateCount == null ? '卖家后台未登录' : avgStar ? `最近 ${avgStar.toFixed(1)} 星` : '暂无评价',
    }),
    kpiCard({
      label: '广告余额',
      value: d.wallet ? `${walletNum}<small>${esc(walletCur)}</small>` : '—',
      accent: 'cyan',
      index: '08',
      sub: d.wallet ? '广告账户可用' : '未读取到余额',
    }),
  ];

  $('kpis').innerHTML = cards.join('');
}

function adsHint(err) {
  if (!err) return '广告未就绪';
  if (err === 'NO_ADS') return '先打开一次广告后台';
  if (err === 'NO_BC') return '先打开一次 GMV Max 页';
  if (err === 'NO_SHOP') return '未识别店铺';
  if (/^GMV_/.test(err)) return '广告后台未登录';
  return `读取失败 ${esc(err)}`;
}

/* ---------------- 小时趋势 ---------------- */

function renderHourly(o) {
  const el = $('hourly-chart');
  const meta = $('hourly-meta');
  el.onpointermove = null;
  el.onpointerdown = null;
  el.onpointerleave = null;

  if (!o || !o.ok) {
    el.innerHTML = '<div class="chart-empty">订单读取失败：请先登录 TikTok 卖家后台或妙手 ERP，再点右上角刷新</div>';
    meta.textContent = '订单未连接';
    return;
  }

  const cur = o.currency || 'THB';
  const hourly = o.hourly || [];
  const gmv = hourly.map((h) => num(h.gmv));
  const orders = hourly.map((h) => num(h.orders));
  const totalG = gmv.reduce((a, b) => a + b, 0);
  const totalO = orders.reduce((a, b) => a + b, 0);

  meta.innerHTML = `${money(totalG, cur)} · ${fmtNum(totalO)} 单`;

  if (!totalG && !totalO) {
    el.innerHTML = '<div class="chart-empty">今天还没有订单，等第一单进来</div>';
    return;
  }

  const W = 1000;
  const H = 280;
  const PL = 58;
  const PR = 42;
  const PT = 18;
  const PB = 30;
  const iw = W - PL - PR;
  const ih = H - PT - PB;
  const maxG = Math.max(...gmv, 1);
  const maxO = Math.max(...orders, 1);
  const maxOAxis = Math.ceil(maxO / 4) * 4;
  const x = (i) => PL + (iw * i) / 23;
  const yG = (v) => PT + ih - (v / maxG) * ih;
  const yO = (v) => PT + ih - (v / maxOAxis) * ih;
  const base = PT + ih;
  const nowH = hourNow();

  const parts = [];
  parts.push(
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="今日小时趋势">`
  );
  parts.push(
    `<defs><linearGradient id="gmvGradient" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0%" stop-color="#7c3aed" stop-opacity="0.5"/>` +
      `<stop offset="100%" stop-color="#7c3aed" stop-opacity="0.02"/>` +
      `</linearGradient></defs>`
  );

  // 横向网格 + 左侧 GMV 轴 + 右侧订单轴
  for (let i = 0; i <= 4; i++) {
    const v = (maxG / 4) * (4 - i);
    const vo = (maxOAxis / 4) * (4 - i);
    const y = PT + (ih / 4) * i;
    parts.push(`<line class="grid-line" x1="${PL}" y1="${y.toFixed(1)}" x2="${W - PR}" y2="${y.toFixed(1)}"/>`);
    parts.push(
      `<text class="axis-label" x="${PL - 10}" y="${(y + 3).toFixed(1)}" text-anchor="end">${compact(v)}</text>`
    );
    parts.push(
      `<text class="axis-label orders-axis" x="${W - PR + 10}" y="${(y + 3).toFixed(1)}" text-anchor="start">${Math.round(vo)}</text>`
    );
  }

  // 悬浮高亮背景
  parts.push(
    `<rect class="hover-band" id="hour-band" x="${PL}" y="${PT}" width="0" height="${ih}" rx="4" opacity="0"/>`
  );

  // 订单柱（背景）
  const bw = (iw / 24) * 0.52;
  for (let i = 0; i < 24; i++) {
    if (!orders[i]) continue;
    const h = (orders[i] / maxOAxis) * ih;
    parts.push(
      `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="#25f4ee" opacity="0.14"/>`
    );
  }

  // GMV 面积 + 折线
  const gmvPts = gmv.map((v, i) => `${x(i).toFixed(1)},${yG(v).toFixed(1)}`);
  parts.push(
    `<path class="area" d="M ${x(0).toFixed(1)} ${base.toFixed(1)} L ${gmvPts.join(' L ')} L ${x(23).toFixed(1)} ${base.toFixed(1)} Z"/>`
  );
  parts.push(`<path class="line-gmv" d="M ${gmvPts.join(' L ')}"/>`);

  // 订单折线
  const orderPts = orders.map((v, i) => `${x(i).toFixed(1)},${yO(v).toFixed(1)}`);
  parts.push(`<path class="line-orders" d="M ${orderPts.join(' L ')}"/>`);

  // 当前小时
  parts.push(
    `<line x1="${x(nowH).toFixed(1)}" y1="${PT}" x2="${x(nowH).toFixed(1)}" y2="${base}" stroke="#b79cff" stroke-width="1" stroke-dasharray="3 4" opacity="0.55"/>`
  );
  parts.push(
    `<circle class="dot" cx="${x(nowH).toFixed(1)}" cy="${yG(gmv[nowH]).toFixed(1)}" r="3.6"/>`
  );

  // 悬浮点
  parts.push(`<circle class="hover-dot" id="hour-dot-gmv" cx="${x(nowH).toFixed(1)}" cy="${base}" r="4" opacity="0"/>`);
  parts.push(`<circle class="hover-dot orders-dot" id="hour-dot-orders" cx="${x(nowH).toFixed(1)}" cy="${base}" r="3.4" opacity="0"/>`);

  // 时间轴
  for (const i of [0, 3, 6, 9, 12, 15, 18, 21, 23]) {
    const anchor = i === 0 ? 'start' : i === 23 ? 'end' : 'middle';
    parts.push(
      `<text class="axis-label" x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="${anchor}">${String(i).padStart(2, '0')}</text>`
    );
  }

  parts.push(`</svg>`);
  el.innerHTML = parts.join('');

  bindHourlyHover(el, cur, { W, H, PL, PR, PT, PB, iw, ih, x, yG, yO, gmv, orders, totalG, totalO });
}

function bindHourlyHover(el, cur, data) {
  const svg = el.querySelector('svg');
  if (!svg) return;
  const band = svg.querySelector('#hour-band');
  const dotG = svg.querySelector('#hour-dot-gmv');
  const dotO = svg.querySelector('#hour-dot-orders');

  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  el.appendChild(tip);

  let active = -1;

  const hide = () => {
    active = -1;
    if (band) band.setAttribute('opacity', '0');
    if (dotG) dotG.setAttribute('opacity', '0');
    if (dotO) dotO.setAttribute('opacity', '0');
    tip.classList.remove('on');
  };

  const place = (ev) => {
    const rect = el.getBoundingClientRect();
    const scale = el.clientWidth ? rect.width / el.clientWidth : 1;
    const tw = tip.offsetWidth || 160;
    const th = tip.offsetHeight || 96;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    let lx = (ev.clientX - rect.left) / (scale || 1) + 14;
    let ly = (ev.clientY - rect.top) / (scale || 1) - 12;
    if (lx + tw > cw - 4) lx = lx - tw - 28;
    if (lx < 4) lx = 4;
    if (ly + th > ch - 4) ly = ch - th - 4;
    if (ly < 4) ly = 4;
    tip.style.left = `${lx.toFixed(1)}px`;
    tip.style.top = `${ly.toFixed(1)}px`;
  };

  const move = (ev) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const loc = pt.matrixTransform(ctm.inverse());
    if (loc.x < data.PL - 18 || loc.x > data.PL + data.iw + 18) {
      hide();
      return;
    }

    let h = Math.round(((loc.x - data.PL) / data.iw) * 23);
    h = Math.max(0, Math.min(23, h));

    if (h !== active) {
      active = h;
      const cx = data.x(h);
      const step = data.iw / 23;
      const bx = Math.min(Math.max(cx - step / 2, data.PL), data.PL + data.iw - step);
      if (band) {
        band.setAttribute('x', bx.toFixed(1));
        band.setAttribute('width', step.toFixed(1));
        band.setAttribute('opacity', '1');
      }
      if (dotG) {
        dotG.setAttribute('cx', cx.toFixed(1));
        dotG.setAttribute('cy', data.yG(data.gmv[h]).toFixed(1));
        dotG.setAttribute('opacity', '1');
      }
      if (dotO) {
        dotO.setAttribute('cx', cx.toFixed(1));
        dotO.setAttribute('cy', data.yO(data.orders[h]).toFixed(1));
        dotO.setAttribute('opacity', '1');
      }

      const vG = data.gmv[h] || 0;
      const vO = data.orders[h] || 0;
      const avg = vO ? vG / vO : null;
      const pad = (n) => String(n).padStart(2, '0');
      tip.innerHTML =
        `<div class="tip-head"><b>${pad(h)}:00 – ${pad((h + 1) % 24)}:00</b><span>${esc(localGmtLabel())}</span></div>` +
        `<div class="tip-row"><span><i></i>GMV</span><b>${money(vG, cur, vG % 1 ? 2 : 0)}</b></div>` +
        `<div class="tip-row"><span><i class="orders"></i>订单</span><b>${fmtNum(vO)} 单</b></div>` +
        `<div class="tip-row"><span><i class="avg"></i>客单价</span><b>${avg == null ? '—' : money(avg, cur, 0)}</b></div>`;
      tip.classList.add('on');
    }
    place(ev);
  };

  el.onpointermove = move;
  el.onpointerdown = move;
  el.onpointerleave = hide;
}

/* ---------------- 广告 ---------------- */

function renderAds(ads) {
  const el = $('ads-body');
  const meta = $('ads-meta');

  if (!ads || ads.error) {
    meta.textContent = 'GMV MAX';
    el.innerHTML =
      `<div class="ad-error">广告数据未就绪<br><span>${adsHint(ads && ads.error)}</span></div>`;
    return;
  }

  const cost = num(ads.cost);
  const revenue = num(ads.revenue);
  const roi = num(ads.roi);
  const cpo = num(ads.cpo);
  const orders = num(ads.orders);
  const deg = Math.min(Math.max(roi / 4, 0), 1) * 360;

  meta.textContent = '今日 · 商品广告';

  el.innerHTML =
    `<div class="ad-metrics">` +
    `<div class="ad-metric"><span>花费</span><b>$${fmtNum(cost, 2)}</b></div>` +
    `<div class="ad-metric"><span>广告收入</span><b>$${fmtNum(revenue, 2)}</b></div>` +
    `<div class="ad-metric"><span>广告订单</span><b>${fmtNum(orders)}</b></div>` +
    `<div class="ad-metric"><span>单均成本</span><b>$${fmtNum(cpo, 2)}</b></div>` +
    `</div>` +
    `<div class="ad-bottom">` +
    `<div class="roi-ring" style="--roi-deg:${deg.toFixed(1)}deg"><div class="roi-center"><b>${fmtNum(roi, 2)}</b><span>ROI</span></div></div>` +
    `<div class="ad-note">广告收入 ÷ 广告花费<br><b>${cost ? (revenue / cost).toFixed(2) : '—'}</b> 倍回流<br>数据口径：GMV Max</div>` +
    `</div>`;
}

/* ---------------- 订单状态 ---------------- */

function renderStatus(orders, erp) {
  const el = $('status-body');
  const meta = $('status-meta');

  // TK 优先：使用 TikTok 原生订单状态
  if (orders && orders.ok && Array.isArray(orders.status) && orders.status.length) {
    const rows = orders.status;
    const max = Math.max(...rows.map((r) => num(r.count)), 1);
    const total = rows.reduce((s, r) => s + num(r.count), 0);
    const clsOf = (name) =>
      ({ 待付款: '', 待发货: 'cyan', 已发货: 'orange', 已完成: 'green', 已取消: 'red' }[name] || '');
    meta.textContent = `TK · 合计 ${fmtNum(total)} 单`;
    el.innerHTML = rows
      .map((r) => {
        const v = num(r.count);
        const w = Math.max((v / max) * 100, v ? 3 : 0);
        return (
          `<div class="status-row">` +
          `<span class="status-name">${esc(r.name)}</span>` +
          `<div class="status-track"><div class="status-fill ${clsOf(r.name)}" style="width:${w.toFixed(1)}%"></div></div>` +
          `<span class="status-value">${fmtNum(v)}</span>` +
          `</div>`
        );
      })
      .join('');
    return;
  }

  if (!erp) {
    meta.textContent = '订单未连接';
    el.innerHTML = '<div class="status-empty">TikTok 卖家后台未登录<br>登录后自动显示待付款 / 待发货 / 已发货 / 已完成</div>';
    return;
  }

  const rows = [
    ['待打单', ''],
    ['待发货', 'cyan'],
    ['交运', 'orange'],
    ['已发货', 'green'],
  ];
  const max = Math.max(...rows.map(([k]) => num(erp[k])), 1);
  const total = rows.reduce((s, [k]) => s + num(erp[k]), 0);
  meta.textContent = `妙手 · 合计 ${fmtNum(total)} 单`;

  el.innerHTML = rows
    .map(([k, cls]) => {
      const v = num(erp[k]);
      const w = Math.max((v / max) * 100, v ? 3 : 0);
      return (
        `<div class="status-row">` +
        `<span class="status-name">${k}</span>` +
        `<div class="status-track"><div class="status-fill ${cls}" style="width:${w.toFixed(1)}%"></div></div>` +
        `<span class="status-value">${fmtNum(v)}</span>` +
        `</div>`
      );
    })
    .join('');
}

/* ---------------- 取消订单 ---------------- */

function renderCancel(o) {
  const el = $('cancel-body');
  const meta = $('cancel-meta');

  if (!o || !o.ok || !o.cancelled) {
    meta.textContent = '—';
    el.innerHTML = '<div class="cancel-empty">取消订单统计需要登录 TikTok 卖家后台<br>登录后显示近 7 天取消趋势</div>';
    return;
  }

  const c = o.cancelled;
  const days = c.days || [];
  const max = Math.max(...days.map((d) => num(d.count)), 1);
  const statusTotal = (o.status || []).reduce((s, r) => s + num(r.count), 0);
  const rate = statusTotal ? (num(c.total) / statusTotal) * 100 : null;

  meta.textContent = '近 7 天';

  const bars = days
    .map((d) => {
      const v = num(d.count);
      const h = v ? Math.max((v / max) * 100, 8) : 0;
      return (
        `<div class="cancel-col${d.today ? ' today' : ''}" title="${esc(d.label)}：${v} 单">` +
        `<span class="cancel-count">${v || ''}</span>` +
        `<div class="cancel-bar-wrap"><div class="cancel-bar${v ? '' : ' zero'}" style="height:${v ? h.toFixed(1) : 2}%"></div></div>` +
        `<span class="cancel-day">${esc(d.label || '')}</span>` +
        `</div>`
      );
    })
    .join('');

  const footer = num(c.last7)
    ? c.topReason
      ? `近7天取消主因：<b>${esc(c.topReason.name)}</b>（${fmtNum(c.topReason.count)} 单）`
      : '近7天暂无取消原因记录'
    : '近7天没有取消订单';

  el.innerHTML =
    `<div class="cancel-top">` +
    `<div class="cancel-total"><b>${fmtNum(c.total)}<small>单</small></b><span>累计取消</span></div>` +
    `<div class="cancel-stats">` +
    `<div><span>今日</span><b>${fmtNum(c.today)}</b></div>` +
    `<div><span>近7天</span><b>${fmtNum(c.last7)}</b></div>` +
    `<div><span>取消率</span><b>${rate == null ? '—' : rate.toFixed(1) + '%'}</b></div>` +
    `</div>` +
    `</div>` +
    `<div class="cancel-chart">${bars}</div>` +
    `<div class="cancel-reason">${footer}</div>`;
}

/* ---------------- 今日热卖 ---------------- */

function renderProducts(o) {
  const el = $('products-body');

  if (!o || !o.ok) {
    el.innerHTML = '<div class="products-empty">订单数据未连接<br>连接后显示今日 GMV Top 5</div>';
    return;
  }

  const list = (o.topProducts || []).filter((p) => num(p.gmv) > 0 || num(p.units) > 0).slice(0, 5);
  if (!list.length) {
    el.innerHTML = '<div class="products-empty">今天还没有商品销量</div>';
    return;
  }

  const cur = o.currency || 'THB';
  el.innerHTML = list
    .map((p, i) => {
      let imgUrl = p.img ? String(p.img).trim() : '';
      if (imgUrl.startsWith('//')) imgUrl = 'https:' + imgUrl;
      const img = imgUrl
        ? `<img class="product-img" src="${esc(imgUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
        : `<span class="product-img"></span>`;
      return (
        `<div class="product-row">` +
        `<span class="product-rank">${i + 1}</span>` +
        img +
        `<div class="product-main">` +
        `<div class="product-title">${esc(p.title || p.id)}</div>` +
        `<div class="product-sub">${esc(p.skuCount > 1 ? `${p.skuCount} 个 SKU` : p.sku || p.id || '')}</div>` +
        `</div>` +
        `<div class="product-nums"><b>${money(p.gmv, cur)}</b>${fmtNum(p.units)} 件</div>` +
        `</div>`
      );
    })
    .join('');

  // 图片挂了就换成占位块，避免出现破图
  el.querySelectorAll('img.product-img').forEach((img) => {
    img.addEventListener('error', () => {
      const ph = document.createElement('span');
      ph.className = 'product-img';
      img.replaceWith(ph);
    });
  });
}

/* ---------------- 待处理 ---------------- */

function renderPending(d) {
  const el = $('pending-body');

  const chatTotal = num(d.chat && d.chat.total);
  const retM = num(d.returns && d.returns.merchant && d.returns.merchant.count);
  const retP = num(d.returns && d.returns.platform && d.returns.platform.count);
  const retTotal = retM + retP;
  const retNew = num(d.returns && d.returns.unread);
  const ratingCount = d.ratings && d.ratings.ok ? num(d.ratings.count) : 0;

  const total = chatTotal + retTotal + ratingCount;
  const a1 = total ? (chatTotal / total) * 360 : 0;
  const a2 = total ? ((chatTotal + retTotal) / total) * 360 : 0;
  const a3 = total ? ((chatTotal + retTotal + ratingCount) / total) * 360 : 0;

  const m = d.missions && d.missions.ok ? d.missions.items || [] : [];
  const first = m[0];
  const claims = (d.missions && d.missions.ok && d.missions.claims) || [];
  const claimAmount = (d.missions && d.missions.claimTotal) || '';

  const missionHTML = first
    ? `<div class="mission">` +
      `<div class="mission-head"><span>店铺任务</span><b>${m.length} 个进行中</b></div>` +
      `<div class="mission-title">${esc(first.title)}</div>` +
      `<div class="mission-bar"><i style="width:${(first.total ? Math.min((first.cur / first.total) * 100, 100) : 0).toFixed(1)}%"></i></div>` +
      `<div class="mission-meta">${fmtNum(first.cur)} / ${fmtNum(first.total)} · 剩余 ${fmtLeft(first.leftMs)}` +
      (claims.length ? ` · ${claims.length} 个奖励可领${claimAmount ? `（${esc(claimAmount)}）` : ''}` : '') +
      `</div></div>`
    : `<div class="mission"><div class="mission-head"><span>店铺任务</span><b>—</b></div>` +
      `<div class="mission-title">暂无进行中的任务</div></div>`;

  el.innerHTML =
    `<div class="pending-top">` +
    `<div class="pending-donut" style="--d1:${a1.toFixed(1)}deg;--d2:${a2.toFixed(1)}deg;--d3:${a3.toFixed(1)}deg">` +
    `<div class="pending-center"><b>${fmtNum(total)}</b><span>待处理</span></div>` +
    `</div>` +
    `<div class="pending-legend">` +
    `<div class="pending-row"><span><i></i>未读消息</span><b>${fmtNum(chatTotal)}</b></div>` +
    `<div class="pending-row"><span><i class="cyan"></i>售后待处理</span><b>${fmtNum(retTotal)}</b></div>` +
    `<div class="pending-row"><span><i class="orange"></i>待回复评价</span><b>${fmtNum(ratingCount)}</b></div>` +
    (retNew ? `<div class="pending-row"><span><i></i>其中新增售后</span><b>${fmtNum(retNew)}</b></div>` : '') +
    `</div></div>` +
    missionHTML;
}

/* ---------------- 底部 ---------------- */

function renderTicker(d) {
  const o = d.orders || {};
  const lines = [];

  if (o.ok) {
    lines.push(`今日 GMV ${money((o.today || {}).gmv, o.currency)}，${fmtNum((o.today || {}).count)} 单`);
    const top = (o.topProducts || [])[0];
    if (top) lines.push(`热卖第一：${top.title || top.id}，${fmtNum(top.units)} 件`);
    const c = o.cancelled;
    if (c && num(c.today)) lines.push(`今日取消 ${fmtNum(c.today)} 单，累计取消 ${fmtNum(c.total)} 单`);
    if (o.source === 'tk') lines.push('订单数据源：TikTok 卖家后台');
    else if (o.tkError) lines.push(`TK 订单未读取（${o.tkError}），已回退妙手`);
  } else {
    lines.push(
      o.source === 'tk'
        ? 'TikTok 卖家后台未登录，GMV 与热卖数据暂时缺失'
        : '订单数据未连接，GMV 与热卖数据暂时缺失'
    );
  }

  const chatTotal = num(d.chat && d.chat.total);
  if (chatTotal) lines.push(`${chatTotal} 条客户消息未读`);

  const retTotal = num(d.returns && d.returns.merchant && d.returns.merchant.count) +
    num(d.returns && d.returns.platform && d.returns.platform.count);
  if (retTotal) lines.push(`售后待处理 ${retTotal} 单`);

  const ratings = d.ratings || {};
  if (ratings.ok && num(ratings.count)) lines.push(`${fmtNum(ratings.count)} 条评价待回复`);

  const seckill = (d.seckill && d.seckill.items) || [];
  if (seckill.length) lines.push(`秒杀「${seckill[0].name || seckill[0].id}」剩余 ${fmtLeft(seckill[0].dueInMs)}`);

  if (d.ads && !d.ads.error) {
    lines.push(`广告花费 $${fmtNum(d.ads.cost, 2)}，ROI ${fmtNum(d.ads.roi, 2)}`);
  }

  if (o.failures && o.failures.length) {
    lines.push(`订单部分读取失败：${o.failures.map((f) => f.tab || f.page || '').filter(Boolean).join(' / ')}`);
  }

  const one = lines.join('　·　') + '　·　';
  $('ticker-track').textContent = one + one;
}

function renderSources(d) {
  const o = d.orders || {};
  const orderLabel = o.source === 'tk' ? '订单 TK' : o.source === 'erp' ? '订单 妙手' : '订单';
  const orderCls = !o.ok
    ? 'bad'
    : o.source === 'tk'
      ? (o.failures && o.failures.length ? 'warn' : 'ok')
      : 'warn';
  const items = [
    { label: '广告', cls: d.ads && !d.ads.error ? 'ok' : d.ads && d.ads.error === 'NO_ADS' ? 'warn' : 'bad' },
    { label: orderLabel, cls: orderCls },
    { label: '聊天', cls: d.chat ? 'ok' : 'warn' },
    { label: '评价', cls: d.ratings && d.ratings.ok ? 'ok' : 'warn' },
    { label: '任务', cls: d.missions && d.missions.ok ? 'ok' : 'warn' },
    { label: '秒杀', cls: d.seckill && d.seckill.ok ? 'ok' : 'warn' },
  ];
  $('sources').innerHTML = items
    .map((s) => `<span class="source ${s.cls}"><i></i>${esc(s.label)}</span>`)
    .join('');
}

const SITE_LABEL = {
  TH: '泰国',
  VN: '越南',
  MY: '马来',
  PH: '菲律宾',
  ID: '印尼',
  SG: '新加坡',
  UK: '英国',
  US: '美国',
  SA: '沙特',
};

function regionText(d) {
  const o = d.orders || {};
  const site = String(o.site || '').toUpperCase();
  if (site) return SITE_LABEL[site] ? `${site} · ${SITE_LABEL[site]}` : site;
  const r = String((d.shop && d.shop.region) || '').toUpperCase();
  if (!r || !SITE_LABEL[r]) return '';
  return `${r} · ${SITE_LABEL[r]}`;
}

/* ---------------- 总渲染 ---------------- */

function render(d) {
  const shop = d.shop || {};
  $('shop-name').textContent = shop.shopName || shop.sellerId || '未识别店铺';
  $('shop-region').textContent = regionText(d);

  renderKpis(d);
  renderHourly(d.orders);
  renderAds(d.ads);
  renderStatus(d.orders, d.erp);
  renderCancel(d.orders);
  renderProducts(d.orders);
  renderPending(d);
  renderTicker(d);
  renderSources(d);

  const at = d.at ? new Date(d.at) : new Date();
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(at);
  $('top-updated').textContent = `数据 ${time} · ${localGmtLabel()}`;
}

/* ---------------- 取数 ---------------- */

function send(msg) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    setTimeout(() => finish({ ok: false, error: 'TIMEOUT' }), 90000);
    try {
      chrome.runtime.sendMessage(msg, (r) => {
        const err = chrome.runtime.lastError;
        finish(r || { ok: false, error: (err && err.message) || 'NO_RESPONSE' });
      });
    } catch (e) {
      finish({ ok: false, error: String(e.message || e) });
    }
  });
}

async function load(force = false) {
  if (loading) return;
  loading = true;
  lastLoadAt = Date.now();
  const btn = $('refresh');
  btn.disabled = true;
  btn.textContent = '…';

  try {
    const resp = await send({ type: 'bigscreen', force });

    if (!resp || resp.ok === false) {
      const err = (resp && resp.error) || 'NO_RESPONSE';
      if (err === 'NO_SHOP') {
        stage.classList.add('no-shop');
      } else {
        $('top-updated').textContent = `刷新失败 ${err}`;
        stage.classList.remove('no-shop');
        if (!firstPaint) {
          $('ticker-track').textContent = `数据读取失败：${err}　·　请确认已登录 TikTok 卖家后台 / 妙手 ERP 后刷新　·　`;
        }
      }
      stage.classList.add('ready');
      firstPaint = true;
      return;
    }

    lastData = resp.data || {};
    render(lastData);
    stage.classList.remove('no-shop');
    stage.classList.add('ready');
    firstPaint = true;
  } catch (e) {
    $('top-updated').textContent = `刷新失败 ${String((e && e.message) || e).slice(0, 40)}`;
    stage.classList.add('ready');
    firstPaint = true;
  } finally {
    loading = false;
    btn.disabled = false;
    btn.textContent = '↻';
  }
}

/* ---------------- 初始化 ---------------- */

$('refresh').addEventListener('click', () => load(true));

$('fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch (e) {
    /* 用户拒绝或浏览器不支持 */
  }
});

$('open-dashboard').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('popup.html') });
});

$('empty-refresh').addEventListener('click', () => load(true));

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && (!lastData || Date.now() - lastLoadAt > REFRESH_MS)) load(false);
});

window.addEventListener('resize', fitStage);
$('hourly-kicker').textContent = `TODAY / ${localGmtLabel()}`;
tickClock();
setInterval(tickClock, 1000);
fitStage();
load(false);
setInterval(() => {
  if (!document.hidden) load(false);
}, REFRESH_MS);
