const $ = (id) => document.getElementById(id);

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtLeft(ms) {
  if (!Number.isFinite(ms)) return '—';
  if (ms <= 0) return '已结束';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h >= 24) return `${Math.floor(h / 24)} 天 ${h % 24} 小时`;
  return h > 0 ? `${h} 小时 ${m} 分` : `${m} 分钟`;
}

function row(left, right, cls = '') {
  const d = document.createElement('div');
  d.className = 'row';
  const a = document.createElement('span');
  a.textContent = left;
  const b = document.createElement('span');
  b.className = 'right ' + cls;
  b.textContent = right;
  d.append(a, b);
  return d;
}

function empty(text) {
  const d = document.createElement('div');
  d.className = 'empty';
  d.textContent = text;
  return d;
}

// 防闪烁：数据没变不重绘
const SIG = {};
function withSig(key, data, fn) {
  const sig = JSON.stringify(data);
  if (SIG[key] === sig) return;
  SIG[key] = sig;
  fn();
}

function setSpin(key, on) {
  const el = document.querySelector(`.spin[data-spin="${key}"]`);
  if (el) el.classList.toggle('on', !!on);
}

function send(msg) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    setTimeout(() => finish({ timeout: true }), 25000);
    try {
      chrome.runtime.sendMessage(msg, (resp) => finish(resp || { error: (chrome.runtime.lastError || {}).message }));
    } catch (e) {
      finish({ error: String(e.message || e) });
    }
  });
}

/* ---------- 渲染 ---------- */
function renderChat(chat) {
  const box = $('chat');
  box.textContent = '';
  const total = Number(chat && chat.total) || 0;
  $('chat-badge').textContent = total ? `${total} 条` : '0';
  $('chat-badge').className = 'pill' + (total ? ' hot' : '');
  if (!total) return box.append(empty('暂无未读'));
  for (const r of (chat.rows || []).slice(0, 4)) box.append(row(r.name, `${r.count} 条`, 'red'));
}

function renderAds(ads) {
  const box = $('ads');
  box.textContent = '';
  if (!ads || ads.error) {
    const hint = { NO_ADS: '先打开一次广告后台', NO_BC: '打开一次 GMV Max 页面' }[ads && ads.error] || (ads && ads.error) || '';
    return box.append(empty(hint ? `读取失败（${hint}）` : '读取失败'));
  }
  box.append(
    row('花费', `${ads.cost} USD`),
    row('订单 / 收入', `${ads.orders} 单 / ${ads.revenue}`),
    row('ROI', String(ads.roi), Number(ads.roi) >= 2 ? 'green' : 'orange')
  );
}

function renderSeckill(seckill) {
  const box = $('seckill');
  box.textContent = '';
  const items = ((seckill && seckill.items) || []).slice(0, 4);
  seckillRows = [];
  if (!items.length) return box.append(empty('暂无进行中的秒杀'));
  for (const i of items) {
    const d = document.createElement('div');
    d.className = 'row';
    const a = document.createElement('span');
    a.textContent = i.name || i.id;
    const b = document.createElement('span');
    b.className = 'right';
    d.append(a, b);
    box.append(d);
    seckillRows.push({ end: Number(i.end || 0) * 1000, el: b });
  }
  tickSeckill();
}

// 秒级倒计时
let seckillRows = [];
function fmtCountdown(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '已结束';
  const total = Math.floor(ms / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n) => String(n).padStart(2, '0');
  return d > 0 ? `${d}天 ${p(h)}:${p(m)}:${p(s)}` : `${p(h)}:${p(m)}:${p(s)}`;
}

function tickSeckill() {
  const now = Date.now();
  for (const r of seckillRows) {
    const left = r.end - now;
    r.el.textContent = fmtCountdown(left);
    r.el.className = 'right ' + (left < 24 * 3600 * 1000 ? 'red' : 'green');
  }
}
setInterval(tickSeckill, 1000);

function renderOrders(erp) {
  const box = $('orders');
  box.textContent = '';
  if (!erp) return box.append(empty('未登录妙手 ERP'));
  for (const [label, val] of [
    ['待打单', erp['待打单']],
    ['待发货', erp['待发货']],
    ['交运', erp['交运']],
    ['已发货', erp['已发货']],
  ]) {
    const d = document.createElement('div');
    d.className = 'kpi';
    const b = document.createElement('b');
    b.textContent = val === undefined ? '—' : String(val);
    const s = document.createElement('span');
    s.textContent = label;
    d.append(b, s);
    box.append(d);
  }
}

function renderReturns(state) {
  const sec = $('returns-section');
  if (!sec) return;
  const mCount = Number(state && state.merchant && state.merchant.count) || 0;
  const pCount = Number(state && state.platform && state.platform.count) || 0;
  if (!mCount && !pCount) {
    sec.style.display = 'none';
    return;
  }
  sec.style.display = '';

  const unread = Number(state.unread) || 0;
  $('returns-badge').textContent = unread ? `新 ${unread}` : String(mCount + pCount);
  $('returns-badge').className = 'pill' + (unread ? ' hot' : '');

  const ackLink = $('returns-ack');
  if (ackLink) ackLink.style.display = unread ? '' : 'none';

  const read = new Set((state && state.read) || []);
  const mIds = (state && state.merchant && state.merchant.ids) || [];
  const pIds = (state && state.platform && state.platform.ids) || [];
  const mNew = mIds.filter((id) => !read.has(id)).length;
  const pNew = pIds.filter((id) => !read.has(id)).length;

  const box = $('returns');
  box.textContent = '';
  box.append(row('待商家处理', `${mCount} 单${mNew ? `（新 ${mNew}）` : ''}`, mNew ? 'red' : ''));
  box.append(row('待客户处理', `${pCount} 单${pNew ? `（新 ${pNew}）` : ''}`, pNew ? 'red' : ''));
}

function renderWallet(wallet) {
  const box = $('wallet');
  box.textContent = '';
  box.append(row('余额', wallet || '读取失败', wallet ? '' : 'orange'));
}

function renderMissions(m) {
  const sec = $('missions-section');
  const box = $('missions');
  if (!sec || !box) return;
  const tasks = (m && m.ok && m.items) || [];
  const claims = (m && m.ok && m.claims) || [];
  const total = ((m && m.ok ? Number(m.count) : 0) || 0) + claims.length;
  box.textContent = '';
  sec.style.display = total > 0 ? '' : 'none';
  if (!total) return;
  $('missions-badge').textContent = `${total} 个`;

  const openMissions = () =>
    chrome.tabs.create({
      url: (m && m.missionsUrl) || 'https://seller.tiktokshopglobalselling.com/challenges/missions?shop_region=TH',
    });

  // 已完成、待领取的，放在最上面
  for (const c of claims) {
    const d = document.createElement('div');
    d.className = 'mission claim';
    const t = document.createElement('div');
    t.className = 'm-title';
    t.textContent = c.title;
    const meta = document.createElement('div');
    meta.className = 'm-meta';
    meta.textContent = `奖励 ${c.amount || '—'} · 已完成，待领取`;
    const btn = document.createElement('button');
    btn.className = 'm-claim';
    btn.textContent = '去领取';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openMissions();
    });
    d.append(t, meta, btn);
    box.append(d);
  }

  for (const it of tasks) {
    const d = document.createElement('div');
    d.className = 'mission';
    const t = document.createElement('div');
    t.className = 'm-title';
    t.textContent = it.title;
    const r = document.createElement('div');
    r.className = 'm-meta';
    r.textContent = `奖励 ${it.reward || '—'}${it.rewardLeft ? ` · 剩余 ${it.rewardLeft}` : ''}`;
    const p = document.createElement('div');
    p.className = 'm-meta';
    p.textContent = `进度 ${it.cur}/${it.total} · ${fmtLeft(it.leftMs)}`;
    d.append(t, r, p);
    box.append(d);
  }
}

function renderRatings(r) {  const sec = $('ratings-section');
  const box = $('ratings');
  if (!sec || !box) return;
  const n = r && r.ok ? Number(r.count) || 0 : 0;
  box.textContent = '';
  // 没有未回复评价就不显示这一块
  sec.style.display = n > 0 ? '' : 'none';
  if (!n) return;
  $('ratings-badge').textContent = `${n} 条`;
  for (const it of (r.items || []).slice(0, 3)) {
    const star = Math.max(1, Math.min(5, it.star || 0));
    const name = (it.product || '').trim().slice(0, 16);
    box.append(row(`${'★'.repeat(star)} ${name}`, '待回复', 'orange'));
  }
}

async function paintCached() {
  const st = await chrome.storage.local.get(['snapshot', 'shopName', 'chatState', 'returnsState']);
  $('shop-name').textContent = st.shopName || '识别中…';
  withSig('returns', st.returnsState, () => renderReturns(st.returnsState));
  const snap = st.snapshot;
  if (snap) {
    withSig('chat', snap.chat, () => renderChat(snap.chat));
    withSig('ads', snap.data && snap.data.ads, () => renderAds(snap.data && snap.data.ads));
    withSig('seckill', snap.data && snap.data.seckill, () => renderSeckill(snap.data && snap.data.seckill));
    withSig('ratings', snap.data && snap.data.ratings, () => renderRatings(snap.data && snap.data.ratings));
    withSig('missions', snap.data && snap.data.missions, () => renderMissions(snap.data && snap.data.missions));
    withSig('orders', snap.data && snap.data.erp, () => renderOrders(snap.data && snap.data.erp));
    withSig('wallet', snap.data && snap.data.wallet, () => renderWallet(snap.data && snap.data.wallet));
    $('updated').textContent = fmtTime(snap.at);
    $('dot').className = 'dot ok';
  }
}

async function load(showSpinner = true) {
  if (showSpinner) for (const k of ['chat', 'ads', 'seckill', 'ratings', 'missions', 'orders', 'wallet']) setSpin(k, true);
  try {
    const dash = await send({ type: 'dashboard' });
    send({ type: 'returns-now' });
    if (dash && dash.ok && dash.data) {
      const d = dash.data;
      const st2 = await chrome.storage.local.get(['chatState', 'shopName', 'returnsState']);
      $('shop-name').textContent = st2.shopName || d.shop || '未识别';
      withSig('returns', st2.returnsState, () => renderReturns(st2.returnsState));
      withSig('chat', st2.chatState, () => renderChat(st2.chatState));
      withSig('ads', d.ads, () => renderAds(d.ads));
      withSig('seckill', d.seckill, () => renderSeckill(d.seckill));
      withSig('ratings', d.ratings, () => renderRatings(d.ratings));
      withSig('missions', d.missions, () => renderMissions(d.missions));
      withSig('orders', d.erp, () => renderOrders(d.erp));
      withSig('wallet', d.wallet, () => renderWallet(d.wallet));
      $('dot').className = 'dot ok';
      $('updated').textContent = fmtTime(new Date().toISOString());
      await chrome.storage.local.set({
        snapshot: { at: new Date().toISOString(), data: d, chat: st2.chatState },
      });
    } else {
      $('shop-name').textContent = dash && dash.error === 'NO_SHOP' ? '未识别到店铺' : '读取失败';
      $('updated').textContent = '';
    }
  } catch (e) {
    $('updated').textContent = '读取失败';
  } finally {
    for (const k of ['chat', 'ads', 'seckill', 'ratings', 'missions', 'orders', 'wallet', 'notify']) setSpin(k, false);
  }
}

/* ---------- 交互 ---------- */
$('refresh').addEventListener('click', () => load(true));

$('returns-ack')?.addEventListener('click', async () => {
  await send({ type: 'returns-ack' });
  await load(false);
});

$('returns-open')?.addEventListener('click', async () => {
  await send({ type: 'returns-ack' });
  chrome.tabs.create({ url: 'https://seller.tiktokshopglobalselling.com/order/return' });
});

$('ratings-open')?.addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://seller.tiktokshopglobalselling.com/product/rating' });
});

$('missions-open')?.addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://seller.tiktokshopglobalselling.com/challenges/missions?shop_region=TH' });
});

// 主题切换（明/暗），两个页面共用
async function applyTheme() {
  const { theme } = await chrome.storage.local.get('theme');
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  const btn = $('theme');
  if (btn) btn.textContent = t === 'light' ? '☀' : '☾';
}
$('theme')?.addEventListener('click', async () => {
  const { theme } = await chrome.storage.local.get('theme');
  await chrome.storage.local.set({ theme: theme === 'light' ? 'dark' : 'light' });
  await applyTheme();
});

// 侧边栏
$('side')?.addEventListener('click', async () => {  try {
    const win = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: win.id });
    window.close();
  } catch (e) {
    try {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
      window.close();
    } catch (e2) {
      /* ignore */
    }
  }
});

async function paintNotify() {
  const { notify } = await chrome.storage.local.get('notify');
  const cfg = Object.assign({ url: '', enabled: true }, notify || {});
  $('notify-url').value = cfg.url || '';
  const configured = !!(cfg.url && cfg.enabled !== false);
  const sec = $('notify-section');
  if (sec) sec.style.display = configured ? 'none' : '';
  $('notify-hint').textContent = configured ? '已配置（在 ⚙ 设置里修改）' : '未配置时不会推送任何消息';
}

$('settings')?.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

$('notify-save').addEventListener('click', async () => {
  const cur = (await chrome.storage.local.get('notify')).notify || {};
  const url = $('notify-url').value.trim();
  await send({ type: 'notify-config', notify: Object.assign({}, cur, { url, enabled: true }) });
  await paintNotify();
});

$('notify-test').addEventListener('click', async () => {
  const btn = $('notify-test');
  btn.disabled = true;
  btn.textContent = '发送中…';
  const cur = (await chrome.storage.local.get('notify')).notify || {};
  await send({ type: 'notify-config', notify: Object.assign({}, cur, { url: $('notify-url').value.trim(), enabled: true }) });
  const r = await send({ type: 'notify-test' });
  btn.disabled = false;
  btn.textContent = '测试';
  $('notify-hint').textContent = r && r.ok ? '已发送，请查看飞书群' : `发送失败：${(r && (r.error || r.status)) || '未知'}`;
});

$('report-now').addEventListener('click', async () => {
  const btn = $('report-now');
  btn.disabled = true;
  btn.textContent = '发送中…';
  const r = await send({ type: 'report-now' });
  btn.disabled = false;
  btn.textContent = '发一次日报';
  $('notify-hint').textContent = r && r.ok ? '日报已发送' : `发送失败：${(r && r.error) || '未知'}`;
});

async function paintUpdate() {
  const sec = $('update-section');
  if (!sec) return;
  const st = await chrome.storage.local.get(['updateInfo', 'updateDismissedVersion']);
  const info = st.updateInfo;
  if (!info || (info.version && st.updateDismissedVersion === info.version)) {
    sec.style.display = 'none';
    return;
  }
  sec.style.display = '';
  $('update-title').textContent = `发现新版本 v${info.version}`;
  $('update-notes').textContent =
    info.notes || `当前 v${info.current || '—'}，点击查看更新内容与下载地址。`;
}

$('update-open')?.addEventListener('click', async () => {
  const { updateInfo } = await chrome.storage.local.get('updateInfo');
  const url =
    (updateInfo && (updateInfo.url || updateInfo.download)) ||
    'https://gitee.com/gdpyy/nomo/releases';
  chrome.tabs.create({ url });
});

$('update-dismiss')?.addEventListener('click', async () => {
  const { updateInfo } = await chrome.storage.local.get('updateInfo');
  if (updateInfo) await chrome.storage.local.set({ updateDismissedVersion: updateInfo.version });
  paintUpdate();
});

try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.updateInfo || changes.updateDismissedVersion)) paintUpdate();
  });
} catch (e) {
  /* ignore */
}

paintCached();
paintNotify();
paintUpdate();
applyTheme();
load(true);
setInterval(() => load(false), 60000);
