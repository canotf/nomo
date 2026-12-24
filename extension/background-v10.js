// NOMO — 纯插件版后台
// 一个浏览器 = 一个店铺；所有数据用当前浏览器 Cookie 直连对应平台接口
// 通知：飞书机器人（每个浏览器单独配置 webhook）
import { annotatePdfBase64 } from './lib/annotate.js';
import { buildShopReport } from './lib/report.js';
import { buildDashboard } from './lib/dashboard.js';
import { getShopProfile, detectProfileDetailed } from './lib/shop.js';
import { cronMatches, isValidCron } from './lib/cron.js';
import { fetchReturnCounts } from './lib/returns.js';
import { fetchUnrepliedRatings, fetchLatestRatings } from './lib/ratings.js';
import { fetchMissions } from './lib/missions.js';
import { buildBigscreen } from './lib/bigscreen.js';
import { fetchGmvMax, fetchCampaignDetail } from './lib/gmvmax.js';
import {
  pushShopRegister,
  pushChatSnapshot,
  pushReturnsSnapshot,
  pushRatingsSnapshot,
  pushDashboardSnapshot,
  pushGmvMaxSnapshot,
  pushGmvCampaignSnapshot,
  pushGmvAuth,
  pushErpAuth,
  pushSettingsSnapshot,
  flushHub,
  getHubStatus,
  pollHubCommands,
  connectHubStream,
  reportHubCommand,
  normalizeHubUrl,
  testHubConnection,
  getHubBaseUrl,
  DEFAULT_HUB_URL_VALUE,
} from './lib/hub.js';
import { fetchUpdateManifest, isNewer, normalizeVersion, RELEASE_PAGE } from './lib/update.js';

const CHAT_ALARM = 'tts-chat';
const REPORT_ALARM = 'tts-report';
const RETURNS_ALARM = 'tts-returns';
const RATINGS_ALARM = 'tts-ratings';
const UPDATE_ALARM = 'tts-update';
const HUB_ALARM = 'tts-hub';
const HUB_SNAPSHOT_ALARM = 'tts-hub-snapshot';

/* ---------------- 通知 ---------------- */
async function notifyConfig() {
  const { notify } = await chrome.storage.local.get('notify');
  return Object.assign({ url: '', enabled: true }, notify || {});
}

async function sendNotify(text) {
  const cfg = await notifyConfig();
  if (!cfg.enabled) return { ok: false, error: 'DISABLED' };
  if (!cfg.url) return { ok: false, error: 'NO_WEBHOOK' };
  try {
    const r = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ msg_type: 'text', content: { text } }),
    });
    const t = await r.text();
    return { ok: r.ok, status: r.status, sample: t.slice(0, 120) };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

/* ---------------- 飞书应用上传图片（评价卡片） ---------------- */
let feishuTokenCache = { key: '', token: '', exp: 0 };

async function feishuToken(cfg) {
  const appId = String((cfg && cfg.appId) || '').trim();
  const appSecret = String((cfg && cfg.appSecret) || '').trim();
  if (!appId || !appSecret) return '';
  const key = appId + ':' + appSecret;
  if (feishuTokenCache.key === key && Date.now() < feishuTokenCache.exp) return feishuTokenCache.token;
  try {
    const r = await fetch('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
    });
    const j = await r.json();
    if (j && j.code === 0 && j.tenant_access_token) {
      const exp = Date.now() + Math.max(60, Number(j.expire || 7200) - 300) * 1000;
      feishuTokenCache = { key, token: j.tenant_access_token, exp };
      return j.tenant_access_token;
    }
  } catch (e) {
    /* ignore */
  }
  return '';
}

async function feishuImageKey(token, url) {
  if (!token || !url) return '';
  try {
    const r = await fetch(url);
    if (!r.ok) return '';
    const buf = await r.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > 9.5 * 1024 * 1024) return '';
    const type = r.headers.get('content-type') || 'image/jpeg';
    const fd = new FormData();
    fd.append('image_type', 'message');
    fd.append('image', new Blob([buf], { type }), 'review.jpg');
    const u = await fetch('https://open.feishu.cn/open-apis/im/v1/images', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token },
      body: fd,
    });
    const j = await u.json();
    return j && j.code === 0 && j.data ? j.data.image_key : '';
  } catch (e) {
    return '';
  }
}

async function sendFeishuCard(card) {
  const cfg = await notifyConfig();
  if (!cfg.enabled) return { ok: false, error: 'DISABLED' };
  if (!cfg.url) return { ok: false, error: 'NO_WEBHOOK' };
  try {
    const r = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ msg_type: 'interactive', card }),
    });
    const t = await r.text();
    let j = null;
    try {
      j = JSON.parse(t);
    } catch (e) {
      /* ignore */
    }
    const ok = r.ok && (!j || j.code === 0 || j.StatusCode === 0);
    return { ok, status: r.status, sample: t.slice(0, 160) };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

function orderUrlOf(id) {
  return `https://seller.tiktokshopglobalselling.com/order/detail?order_no=${encodeURIComponent(id)}&shop_region=TH`;
}

function reviewImagesRow(keys) {
  return {
    tag: 'column_set',
    flex_mode: 'none',
    horizontal_spacing: '4px',
    margin: '0px',
    columns: keys.map((k, i) => ({
      tag: 'column',
      width: 'auto',
      elements: [
        {
          tag: 'img',
          img_key: k,
          size: '96px 96px',
          scale_type: 'crop_center',
          preview: true,
          margin: '0px',
          alt: { tag: 'plain_text', content: `评价图片 ${i + 1}` },
        },
      ],
    })),
  };
}

function skuRow(productKey, sku) {
  const cols = [
    { tag: 'column', width: 'auto', elements: [{ tag: 'markdown', content: '**SKU：**', text_size: 'normal_v2', margin: '0px' }] },
  ];
  if (productKey) {
    cols.push({
      tag: 'column',
      width: 'auto',
      elements: [
        {
          tag: 'img',
          img_key: productKey,
          size: '52px 52px',
          scale_type: 'crop_center',
          preview: true,
          margin: '0px',
          alt: { tag: 'plain_text', content: '商品图片' },
        },
      ],
    });
  }
  cols.push({
    tag: 'column',
    width: 'weighted',
    weight: 4,
    vertical_align: 'center',
    elements: [{ tag: 'markdown', content: sku || '—', text_size: 'normal_v2', margin: '0px' }],
  });
  return { tag: 'column_set', flex_mode: 'none', horizontal_spacing: '6px', margin: '0px', columns: cols };
}

async function reviewCard(cfg, shop, review) {
  const token = await feishuToken(cfg);
  const orderUrl = review.orderId ? orderUrlOf(review.orderId) : '';
  const star = Math.max(1, Math.min(5, Number(review.star) || 0));
  const stars = '★'.repeat(star) + '☆'.repeat(5 - star);
  const text = String(review.text || '').trim().slice(0, 300) || '（无文字评价）';

  const elements = [];
  const meta = [];
  if (review.reviewTime) {
    const ts = Number(review.reviewTime) || 0;
    const ms = ts > 1e12 ? ts : ts * 1000;
    const d = new Date(ms);
    const p2 = (n) => String(n).padStart(2, '0');
    const t = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    meta.push(`时间：${t}`);
  }
  if (orderUrl) meta.push(`**订单号**：[${review.orderId}](${orderUrl})`);
  meta.push(`**评分**：${stars}${review.user ? `　用户：${review.user}` : ''}`);
  elements.push({ tag: 'markdown', content: meta.join('\n'), text_size: 'normal_v2', margin: '0px' });

  elements.push({ tag: 'markdown', content: `评价：${text}`, text_size: 'normal_v2', margin: '0px' });

  // 评价图片（跟在评价内容后面，96px 小图）
  const imgs = (review.images || []).slice(0, 3);
  const keys = [];
  if (token) {
    for (const u of imgs) keys.push(await feishuImageKey(token, u));
  }
  const uploaded = keys.filter(Boolean);
  if (uploaded.length) {
    elements.push(reviewImagesRow(uploaded));
  } else if (imgs.length) {
    elements.push({
      tag: 'markdown',
      content: imgs.map((u, i) => `[评价图片${i + 1}](${u})`).join('　'),
      text_size: 'normal_v2',
      margin: '0px',
    });
  }

  // SKU 行：SKU：[商品小图] [SKU 名]
  const productKey = token && review.productImg ? await feishuImageKey(token, review.productImg) : '';
  let skuText = review.sku || '—';
  if (!productKey && review.productImg) skuText += `　[商品图](${review.productImg})`;
  elements.push(skuRow(productKey, skuText));

  elements.push({
    tag: 'markdown',
    content: `**订单总金额**：${review.orderTotal || '—'}`,
    text_size: 'normal_v2',
    margin: '0px',
  });

  const color = star >= 5 ? 'green' : star >= 3 ? 'yellow' : 'red';
  return {
    schema: '2.0',
    config: { update_multi: true, enable_forward: true },
    header: { title: { tag: 'plain_text', content: `${shop} 新评价 ${stars}` }, template: color },
    body: {
      direction: 'vertical',
      padding: '6px 12px 6px 12px',
      vertical_spacing: '4px',
      elements,
    },
  };
}

async function sendTestReviewCard() {
  const p = await getShopProfile();
  if (!p || !p.sellerId) return { ok: false, error: 'NO_SHOP' };
  const r = await fetchLatestRatings({ withMedia: true });
  if (!r || !r.ok || !r.items || !r.items.length) return { ok: false, error: 'NO_REVIEW' };
  const card = await reviewCard(await notifyConfig(), p.shopName || p.sellerId, r.items[0]);
  const sent = await sendFeishuCard(card);
  return Object.assign({}, sent, { card });
}

/* ---------------- 聊天未读 ---------------- */
async function pollChat() {
  const p = await getShopProfile();
  if (!p || !p.sellerId) return;
  const seller = p.sellerId;
  const shop = p.shopName || p.sellerId;
  const base = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1/shop_im/shop/conversation';
  try {
    const [c, l] = await Promise.all([
      fetch(`${base}/get_wait_user_count?oec_seller_id=${seller}`, { credentials: 'include' }).then((r) => r.json()),
      fetch(`${base}/list_customer_service_conversation?oec_seller_id=${seller}&size=50`, { credentials: 'include' }).then((r) => r.json()),
    ]);
    const total = Number((c && c.data && c.data.shop_wait_user_count) || 0);
    const infos = (l && l.data && l.data.conversation_infos) || [];
    const rows = [];
    for (const cv of infos) {
      let n = 0;
      for (const k of ['unread_count', 'unread_num', 'unread_msg_count', 'not_read_count', 'unread']) {
        if (cv[k] != null && Number.isFinite(Number(cv[k]))) {
          n = Number(cv[k]);
          break;
        }
      }
      if (n > 0) {
        const name = cv.buyer_nickname || cv.customer_name || cv.im_buyer_id || '买家';
        rows.push({ name: String(name).slice(0, 30), count: n });
      }
    }
    const prev = (await chrome.storage.local.get('chatState')).chatState || { total: 0 };
    await chrome.storage.local.set({ chatState: { shop, total, rows, at: Date.now() } });
    await pushChatSnapshot(p, total, rows.sort((a, b) => b.count - a.count)).catch(() => {});
    if (total > Number(prev.total || 0) && rows.length) {
      const lines = rows.sort((a, b) => b.count - a.count).slice(0, 10).map((r) => `${r.name}：${r.count} 条`).join('\n');
      await sendNotify(`【${shop}】${rows.length} 人发来 ${total} 条未读\n${lines}`);
    }
  } catch (e) {
    /* 未登录/网络异常时静默 */
  }
}

/* ---------------- 日报 ---------------- */
async function sendReportNow() {
  const p = await getShopProfile();
  if (!p || !p.sellerId) return { ok: false, error: 'NO_SHOP' };
  try {
    const text = await buildShopReport(p.shopName || p.sellerId);
    const r = await sendNotify(text);
    await chrome.storage.local.set({ lastReport: { at: new Date().toISOString(), text, ok: !!r.ok } });
    return r;
  } catch (e) {
    return { ok: false, error: String(e.message || e).slice(0, 120) };
  }
}

async function maybeReport() {
  const now = new Date();
  const { reportCron } = await chrome.storage.local.get('reportCron');
  const expr = reportCron || '0 8-23 * * *';
  if (!cronMatches(expr, now)) return;
  const key = now.toISOString().slice(0, 16);
  const { lastReportAt } = await chrome.storage.local.get('lastReportAt');
  if (lastReportAt === key) return;
  await chrome.storage.local.set({ lastReportAt: key });
  await sendReportNow();
}

/* ---------------- 售后数量 ---------------- */
async function returnsViaTab(seller) {
  if (!seller) return null;
  try {
    const tabs = await chrome.tabs.query({ url: 'https://seller.tiktokshopglobalselling.com/*' });
    if (!tabs.length) return null;
    const tabId = tabs[0].id;

    // 1) 优先用已注入的内容脚本
    const viaScript = await new Promise((resolve) => {
      chrome.tabs.sendMessage(tabId, { type: 'returns-counts', seller }, (r) => {
        if (chrome.runtime.lastError) return resolve(null);
        resolve(r || null);
      });
    });
    if (viaScript && viaScript.ok) return viaScript;

    // 2) 内容脚本没注入（页面是在插件更新前打开的）→ 按需注入再查
    if (!chrome.scripting || !chrome.scripting.executeScript) return null;
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: async (sellerId) => {
        const base = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1/reverse';
        const qs = `locale=zh-CN&language=zh-CN&oec_seller_id=${sellerId}&aid=6556&app_name=i18n_ecom_shop`;
        const fetchIds = async (tab) => {
          const ids = [];
          const aliases = [];
          let total = 0;
          for (let page = 0; page < 10; page++) {
            const r = await fetch(`${base}/component/orders/list?${qs}`, {
              method: 'POST',
              credentials: 'include',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify({
                search_condition: { tab: { str_value_list: [tab] } },
                pagination_type: 0,
                offset: page * 50,
                count: 50,
                component_version: 'hit_ui_opt',
              }),
            });
            const j = await r.json();
            if (!j || j.code !== 0) throw new Error('API_' + ((j && j.code) || 'ERR'));
            const d = j.data || {};
            total = Number(d.total || 0);
            const cards = d.cards || [];
            for (const c of cards) {
              const biz = c.biz_data || {};
              const rev = biz.reverse_main_order_id ? String(biz.reverse_main_order_id) : '';
              const main = biz.main_order_id ? String(biz.main_order_id) : '';
              if (rev) aliases.push(rev);
              if (main) aliases.push(main);
              const id = rev || main;
              if (id) ids.push(id);
            }
            if (!cards.length || ids.length >= total) break;
          }
          return { ids: [...new Set(ids)], aliases: [...new Set(aliases)], total };
        };
        try {
          const [merchant, platform] = await Promise.all([fetchIds('800'), fetchIds('900')]);
          return { ok: true, merchant, platform };
        } catch (e) {
          return { ok: false, error: String(e.message || e) };
        }
      },
      args: [seller],
    });
    return res && res.result ? res.result : null;
  } catch (e) {
    return null;
  }
}

async function pollReturns() {
  const p = await getShopProfile();
  if (!p || !p.sellerId) return;
  const shop = p.shopName || p.sellerId;

  // 优先通过卖家页面的内容脚本查询（避开 CORS）
  let r = await returnsViaTab(p.sellerId);
  // 查询失败/没有卖家页时直接跳过：以前这里会把 read 清空，
  // 下一次查询成功就把同一批售后当成「新售后」再提醒一次（刷新插件必复现）
  if (!r || r.ok !== true) return;

  const mList = r.merchant || {};
  const pList = r.platform || {};
  const merchantIds = mList.ids || [];
  const platformIds = pList.ids || [];

  const st = await chrome.storage.local.get(['returnsState']);
  const prev = st.returnsState || {};
  const isFirst = !st.returnsState;

  // 已读集合只增不减：订单状态变化会换 ID（reverse_main_order_id ⇄ main_order_id），
  // 之前每次按当前列表裁剪已读，导致换 ID 后被当成新售后重复提醒
  const readSet = new Set((prev.read || []).filter(Boolean));
  if (isFirst) {
    for (const id of [...merchantIds, ...platformIds, ...(mList.aliases || []), ...(pList.aliases || [])]) readSet.add(id);
  }

  const unreadMerchant = merchantIds.filter((id) => !readSet.has(id));
  const unreadPlatform = platformIds.filter((id) => !readSet.has(id));
  const unread = unreadMerchant.length + unreadPlatform.length;

  const next = {
    shop,
    at: Date.now(),
    merchant: {
      ids: merchantIds,
      aliases: mList.aliases || [],
      count: Number(mList.total) || merchantIds.length,
    },
    platform: {
      ids: platformIds,
      aliases: pList.aliases || [],
      count: Number(pList.total) || platformIds.length,
    },
    read: [...readSet].slice(-4000),
    unread,
  };
  await chrome.storage.local.set({ returnsState: next });
  await pushReturnsSnapshot(p, {
    merchant: next.merchant.count,
    platform: next.platform.count,
    unread,
    merchantUnread: unreadMerchant.length,
    platformUnread: unreadPlatform.length,
    merchantIds: merchantIds,
    platformIds: platformIds,
  }).catch(() => {});

  const prevUnread = Number(prev.unread || 0);
  if (!isFirst && unread > prevUnread) {
    await sendNotify(
      `【${shop}】售后需要处理\n待商家处理：${merchantIds.length} 单（新 ${unreadMerchant.length}）\n待客户处理：${platformIds.length} 单（新 ${unreadPlatform.length}）`
    );
  }
}

async function ackReturns() {
  const st = await chrome.storage.local.get(['returnsState']);
  const cur = st.returnsState;
  if (!cur) return;
  const m = cur.merchant || {};
  const pf = cur.platform || {};
  const all = [...(m.ids || []), ...(m.aliases || []), ...(pf.ids || []), ...(pf.aliases || [])];
  cur.read = [...new Set([...(cur.read || []), ...all])].slice(-4000);
  cur.unread = 0;
  await chrome.storage.local.set({ returnsState: cur });
  const p = await getShopProfile().catch(() => null);
  if (p && p.sellerId) {
    const now = Date.now();
    await pushReturnsSnapshot(p, {
      merchant: Number(cur.merchant && cur.merchant.count) || 0,
      platform: Number(cur.platform && cur.platform.count) || 0,
      unread: 0,
      merchantIds: (cur.merchant && cur.merchant.ids) || [],
      platformIds: (cur.platform && cur.platform.ids) || [],
      eventId: `returns:tt:${p.sellerId}:${now}:ack`,
    }).catch(() => {});
  }
}

/* ---------------- 未回复评价（飞书提醒） ---------------- */
async function pollRatings() {
  const p = await getShopProfile();
  if (!p || !p.sellerId) return;

  const r = await fetchUnrepliedRatings({ withMedia: true }).catch(() => null);
  if (!r || !r.ok) return;

  const ids = (r.items || []).map((x) => x.id).filter(Boolean);
  const st = await chrome.storage.local.get('ratingsState');
  const prev = st.ratingsState;
  const now = Date.now();

  // 第一次只记录，不推送
  if (!prev) {
    await chrome.storage.local.set({ ratingsState: { ids, count: r.count, at: now } });
    await pushRatingsSnapshot(p, { count: r.count, items: r.items }).catch(() => {});
    return;
  }

  const prevIds = new Set(prev.ids || []);
  const fresh = (r.items || []).filter((x) => x.id && !prevIds.has(x.id));
  const increased = Number(r.count) > Number(prev.count || 0);

  if (increased || fresh.length) {
    const shop = p.shopName || p.sellerId;
    const cfg = await notifyConfig();
    const targets = (fresh.length ? fresh : r.items || []).slice(0, 3);
    let sent = 0;
    for (const item of targets) {
      try {
        const card = await reviewCard(cfg, shop, item);
        const rr = await sendFeishuCard(card);
        if (rr.ok) sent++;
      } catch (e) {
        /* 单条失败继续 */
      }
    }
    // 卡片发送失败（或没有可发的条目）时退回纯文本，保证不漏通知
    if (!sent) {
      const lines = targets
        .map((x) => `${'★'.repeat(Math.max(1, Math.min(5, x.star || 0)))} ${(x.product || '').slice(0, 24)}`)
        .join('\n');
      await sendNotify(`【${shop}】有 ${r.count} 条评价待回复${lines ? '\n' + lines : ''}`);
    }
  }

  await chrome.storage.local.set({ ratingsState: { ids, count: r.count, at: now } });
  await pushRatingsSnapshot(p, { count: r.count, items: r.items }).catch(() => {});
}

/* ---------------- 本地中台 ---------------- */
const GMVMAX_RANGE_KEY = 'gmvMaxRange';

// GMV Max 广告组：中台「GMV Max」页的数据源
// range 缺省时沿用上一次被要求的日期范围，否则默认今天（曼谷时区）
let gmvMaxLastAt = 0;
let gmvMaxLastKey = '';
async function pushGmvMaxNow(range) {
  const p = await getShopProfile();
  if (!p || !p.sellerId) return;
  pushGmvAuth(p).catch(() => {});
  const explicit = !!(range && range.start);
  const wanted = explicit
    ? range
    : (await chrome.storage.local.get(GMVMAX_RANGE_KEY))[GMVMAX_RANGE_KEY] || null;
  if (explicit) {
    await chrome.storage.local.set({ [GMVMAX_RANGE_KEY]: range }).catch(() => {});
  }

  // 指令触发的拉取之后通常还会跟着一次快照推送，60 秒内同一范围不重复打平台接口
  const key = `${p.sellerId}|${(wanted && wanted.start) || ''}|${(wanted && wanted.end) || ''}`;
  const now = Date.now();
  if (!explicit && key === gmvMaxLastKey && now - gmvMaxLastAt < 60000) return;
  gmvMaxLastKey = key;
  gmvMaxLastAt = now;

  try {
    const data = await fetchGmvMax(p, wanted);
    if (data) await pushGmvMaxSnapshot(p, data);
  } catch (e) {
    /* 中台没开或平台接口异常时静默，等下次定时器 */
  }
}

// 「数据分析」抽屉：按需拉单个广告计划的概览 + 商品明细，中台点开抽屉时下发
async function pushGmvCampaignNow(input) {
  const p = await getShopProfile();
  if (!p || !p.sellerId) return;
  pushGmvAuth(p).catch(() => {});
  try {
    const data = await fetchCampaignDetail(p, input || {});
    if (data) await pushGmvCampaignSnapshot(p, data);
  } catch (e) {
    /* 中台没开或平台接口异常时静默 */
  }
}

async function pushDashboardNow() {
  const p = await getShopProfile();
  if (!p || !p.sellerId) return;
  try {
    const data = await buildBigscreen(p);
    if (data && data.ok) await pushDashboardSnapshot(p, data);
  } catch (e) {
    /* 中台没开或平台接口异常时静默，等下次定时器 */
  }
}

const SETTINGS_STORAGE_KEYS = [
  'notify',
  'reportCron',
  'theme',
  'erpFeatures',
  'sampleQuickData',
  'updateConfig',
  'updateInfo',
  'updateCheckedAt',
  'updateError',
  'lastReport',
  'hubConfig',
];

async function pushSettingsNow() {
  const p = await getShopProfile().catch(() => null);
  if (!p || !p.sellerId) return;
  try {
    const st = await chrome.storage.local.get(SETTINGS_STORAGE_KEYS);
    await pushSettingsSnapshot(p, st);
  } catch (e) {
    /* 中台没开时静默 */
  }
}

let settingsPushTimer = null;
function scheduleSettingsPush() {
  clearTimeout(settingsPushTimer);
  settingsPushTimer = setTimeout(() => {
    pushSettingsNow().catch(() => {});
  }, 800);
}

function isAllowedHubUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'https:') return false;
    const h = u.hostname;
    return (
      h === 'seller.tiktokshopglobalselling.com' ||
      h === 'ads.tiktok.com' ||
      h.endsWith('.tiktokshopglobalselling.com') ||
      h.endsWith('.tiktok.com') ||
      h.endsWith('.91miaoshou.com') ||
      h === 'gitee.com' ||
      h.endsWith('.gitee.com') ||
      h === 'open.feishu.cn'
    );
  } catch (e) {
    return false;
  }
}

async function executeHubCommand(cmd) {
  const payload = (cmd && cmd.payload) || {};
  switch (cmd && cmd.type) {
    case 'refresh':
      await Promise.allSettled([pollChat(), pollReturns(), pollRatings()]);
      await pushDashboardNow().catch(() => {});
      await pushSettingsNow().catch(() => {});
      return { ok: true, message: '已刷新店铺数据' };
    case 'gmvmax-fetch': {
      // 中台 GMV Max 页切换日期范围时按需拉取
      await pushGmvMaxNow({ start: String(payload.start || ''), end: String(payload.end || '') }).catch(() => {});
      return { ok: true, message: 'GMV Max 数据已更新' };
    }
    case 'gmvmax-campaign': {
      // 中台点开「数据分析」抽屉时按需拉取单个广告计划
      await pushGmvCampaignNow({
        campaignId: String(payload.campaignId || ''),
        start: String(payload.start || ''),
        end: String(payload.end || ''),
      }).catch(() => {});
      return { ok: true, message: '广告计划数据已更新' };
    }
    case 'returns-ack':
      await ackReturns();
      return { ok: true, message: '售后已全部标记已读' };
    case 'report-now':
      return await sendReportNow();
    case 'notify-test': {
      const r = await sendNotify(`NOMO 中台测试消息 ${new Date().toLocaleString('zh-CN', { hour12: false })}`);
      return r;
    }
    case 'ratings-test-card':
      return await sendTestReviewCard();
    case 'check-update':
      return await checkUpdate('manual');
    case 'set-config': {
      const patch = {};
      if (payload.erpFeatures && typeof payload.erpFeatures === 'object') {
        const cur = (await chrome.storage.local.get('erpFeatures')).erpFeatures || {};
        const next = Object.assign({}, cur);
        for (const k of ['annotate', 'applyAll', 'moveBtn', 'idSearch']) {
          if (payload.erpFeatures[k] != null) next[k] = !!payload.erpFeatures[k];
        }
        patch.erpFeatures = next;
      }
      if (typeof payload.sampleQuickData === 'boolean') patch.sampleQuickData = payload.sampleQuickData;
      if (typeof payload.reportCron === 'string' && isValidCron(payload.reportCron)) {
        patch.reportCron = payload.reportCron;
      }
      if (payload.updateConfig && typeof payload.updateConfig === 'object') {
        const cur = (await chrome.storage.local.get('updateConfig')).updateConfig || {};
        patch.updateConfig = Object.assign({}, cur, {
          auto: payload.updateConfig.auto != null ? !!payload.updateConfig.auto : cur.auto !== false,
          feishu: payload.updateConfig.feishu != null ? !!payload.updateConfig.feishu : cur.feishu !== false,
        });
      }
      if (payload.notify && typeof payload.notify === 'object') {
        const cur = (await chrome.storage.local.get('notify')).notify || {};
        const next = Object.assign({ url: '', enabled: true }, cur);
        if (payload.notify.url != null) next.url = String(payload.notify.url || '').trim();
        if (payload.notify.enabled != null) next.enabled = !!payload.notify.enabled;
        if (payload.notify.appId != null) next.appId = String(payload.notify.appId || '').trim();
        if (payload.notify.appSecret != null) next.appSecret = String(payload.notify.appSecret || '').trim();
        patch.notify = next;
      }
      if (payload.hubConfig && typeof payload.hubConfig === 'object') {
        const cur = (await chrome.storage.local.get('hubConfig')).hubConfig || {};
        const next = {
          url: normalizeHubUrl(cur.url) || DEFAULT_HUB_URL_VALUE,
          token: String(cur.token || ''),
          enabled: cur.enabled !== false,
        };
        if (payload.hubConfig.url != null) {
          const u = normalizeHubUrl(payload.hubConfig.url);
          if (!u) return { ok: false, error: 'BAD_HUB_URL' };
          next.url = u;
        }
        if (payload.hubConfig.token != null) next.token = String(payload.hubConfig.token || '').trim();
        if (payload.hubConfig.enabled != null) next.enabled = !!payload.hubConfig.enabled;
        patch.hubConfig = next;
      }
      if (!Object.keys(patch).length) return { ok: false, error: 'NO_CONFIG_PATCH' };
      await chrome.storage.local.set(patch);
      await pushSettingsNow().catch(() => {});
      return { ok: true, updated: Object.keys(patch) };
    }
    case 'open-url': {
      const target = String(payload.url || '');
      if (!isAllowedHubUrl(target)) return { ok: false, error: 'URL_NOT_ALLOWED' };
      await chrome.tabs.create({ url: target });
      return { ok: true, url: target };
    }
    case 'reload-extension': {
      return { ok: true, message: '插件文件已更新，即将重新加载' };
    }
    default:
      return { ok: false, error: 'UNKNOWN_COMMAND' };
  }
}

// SSE 广播、30 秒定时器、启动补偿都可能同时触发处理指令；
// 必须串行执行，否则同一条指令通道里会并发打好几条 GMV Max stat 接口（平台会报系统错误）
let hubCommandsBusy = false;
let hubCommandsAgain = false;

async function handleHubCommandsOnce() {
  await flushHub().catch(() => {});
  const p = await getShopProfile().catch(() => null);
  if (!p || !p.sellerId) return;
  // 每 30 秒的 hub 心跳顺便刷新一次直连 Cookie（中台重启后也能自动补上）
  pushGmvAuth(p).catch(() => {});
  const reportUrl = await getHubBaseUrl();
  const cmds = await pollHubCommands(`tt:${p.sellerId}`);
  // 同一批里重复的 gmvmax-fetch（同一店铺同一日期范围）只拉一次
  const seenGmvFetch = new Set();
  let needsDashboard = false;
  for (const cmd of cmds) {
    try {
      if (cmd.type === 'gmvmax-fetch') {
        const dedupeKey = JSON.stringify(cmd.payload || {});
        if (seenGmvFetch.has(dedupeKey)) {
          await reportHubCommand(cmd.id, true, { ok: true, message: '重复请求已合并' }, undefined, reportUrl);
          continue;
        }
        seenGmvFetch.add(dedupeKey);
      } else {
        needsDashboard = true;
      }
      const r = await executeHubCommand(cmd);
      await reportHubCommand(cmd.id, !r || r.ok !== false, r || { ok: true }, undefined, reportUrl);
      if (cmd.type === 'reload-extension' && r && r.ok !== false) {
        setTimeout(() => {
          try {
            chrome.runtime.reload();
          } catch (e) {
            /* ignore */
          }
        }, 1200);
      }
    } catch (e) {
      await reportHubCommand(cmd.id, false, null, String((e && e.message) || e), reportUrl);
    }
  }
  // GMV Max 指令有自己的快照上报，不必每条指令都重建整个看板
  if (needsDashboard) pushDashboardNow().catch(() => {});
}

async function handleHubCommands() {
  if (hubCommandsBusy) {
    hubCommandsAgain = true;
    return;
  }
  hubCommandsBusy = true;
  try {
    do {
      hubCommandsAgain = false;
      await handleHubCommandsOnce();
    } while (hubCommandsAgain);
  } finally {
    hubCommandsBusy = false;
  }
}

try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (!Object.keys(changes).some((k) => SETTINGS_STORAGE_KEYS.includes(k))) return;
    scheduleSettingsPush();
  });
} catch (e) {
  /* ignore */
}

/* ---------------- 版本更新 ---------------- */
async function getUpdateConfig() {
  const { updateConfig } = await chrome.storage.local.get('updateConfig');
  return Object.assign({ auto: true, feishu: true }, updateConfig || {});
}

let updateChecking = null;

async function notifyUpdate(shop, info) {
  // 1) 浏览器通知：所有正在运行的客户端都能看到
  if (chrome.notifications && chrome.notifications.create) {
    try {
      await chrome.notifications.create(`nomo-update-${info.version}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon128.png'),
        title: `NOMO 有新版本 v${info.version}`,
        message: String(info.notes || '点击查看更新内容与下载地址').slice(0, 180),
        priority: 2,
      });
    } catch (e) {
      /* 通知被系统禁用时忽略 */
    }
  }

  // 2) 飞书（可选）：每个浏览器每个版本只发一次
  const cfg = await getUpdateConfig();
  if (!cfg.feishu || !shop) return;
  const lines = [`【${shop}】NOMO 有新版本 v${info.version}`, `当前 v${info.current}`];
  if (info.notes) lines.push(info.notes);
  lines.push(`更新：${info.url || info.download || RELEASE_PAGE}`);
  await sendNotify(lines.join('\n')).catch(() => {});
}

async function checkUpdate(reason = 'auto') {
  if (updateChecking) return updateChecking;
  updateChecking = (async () => {
    const cfg = await getUpdateConfig();
    if (reason !== 'manual' && !cfg.auto) {
      return { ok: false, error: 'DISABLED', current: chrome.runtime.getManifest().version };
    }

    const current = chrome.runtime.getManifest().version;
    try {
      const m = await fetchUpdateManifest();
      const latest = normalizeVersion(m.version);
      if (!latest) throw new Error('BAD_VERSION');
      const hasUpdate = isNewer(latest, current);
      const checkedAt = Date.now();

      if (!hasUpdate) {
        await chrome.storage.local.set({ updateInfo: null, updateCheckedAt: checkedAt, updateError: '' });
        try {
          await chrome.action.setTitle({ title: 'NOMO' });
        } catch (e) {
          /* ignore */
        }
        return { ok: true, current, latest, hasUpdate: false, checkedAt };
      }

      // 手动检查时重新显示被忽略过的版本
      if (reason === 'manual') await chrome.storage.local.remove('updateDismissedVersion');

      const info = {
        version: latest,
        current,
        notes: String(m.notes || '').trim(),
        url: String(m.url || m.download || RELEASE_PAGE).trim(),
        download: String(m.download || '').trim(),
        releasedAt: String(m.releasedAt || ''),
        sha256: String(m.sha256 || ''),
        source: reason,
        at: checkedAt,
      };
      await chrome.storage.local.set({ updateInfo: info, updateCheckedAt: checkedAt, updateError: '' });
      try {
        await chrome.action.setTitle({ title: `NOMO · 新版本 v${latest}` });
      } catch (e) {
        /* ignore */
      }

      // 同一个版本只提醒一次；用户主动忽略的版本不再弹通知
      const st = await chrome.storage.local.get(['updateNotifiedVersion', 'updateDismissedVersion']);
      if (st.updateDismissedVersion !== latest && st.updateNotifiedVersion !== latest) {
        const p = await getShopProfile().catch(() => null);
        const shop = p && (p.shopName || p.sellerId);
        await notifyUpdate(shop, info);
        await chrome.storage.local.set({ updateNotifiedVersion: latest });
      }

      return { ok: true, current, latest, hasUpdate: true, info, checkedAt };
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 200);
      await chrome.storage.local.set({ updateCheckedAt: Date.now(), updateError: msg });
      return { ok: false, error: msg, current };
    } finally {
      updateChecking = null;
    }
  })();
  return updateChecking;
}

/* ---------------- 启动 ---------------- */
function ensureAlarms() {
  chrome.alarms.create(CHAT_ALARM, { periodInMinutes: 1, delayInMinutes: 0.2 });
  chrome.alarms.create(REPORT_ALARM, { periodInMinutes: 1, delayInMinutes: 0.4 });
  chrome.alarms.create(RETURNS_ALARM, { periodInMinutes: 3, delayInMinutes: 0.6 });
  chrome.alarms.create(RATINGS_ALARM, { periodInMinutes: 5, delayInMinutes: 0.8 });
  chrome.alarms.create(UPDATE_ALARM, { periodInMinutes: 360, delayInMinutes: 1.5 });
  // 30 秒一次：中台点开「数据分析」抽屉时要尽快拿到数据
  chrome.alarms.create(HUB_ALARM, { periodInMinutes: 0.5, delayInMinutes: 0.3 });
  chrome.alarms.create(HUB_SNAPSHOT_ALARM, { periodInMinutes: 10, delayInMinutes: 1.2 });
}

// 插件更新/重载后，已打开的妙手页面不会自动注入内容脚本 → 面单标注、按钮都失效
// 处理方式：页面上有最新版本标记 → 跳过；有旧版本标记 → 刷新页面（旧钩子无法卸载）；
// 没有任何标记（页面打开时插件还没装/没更新）→ 直接补注入。
async function injectErpHooks() {
  if (!chrome.scripting || !chrome.scripting.executeScript) return;
  const ver = chrome.runtime.getManifest().version;
  try {
    const tabs = await chrome.tabs.query({ url: 'https://erp.91miaoshou.com/*' });
    for (const t of tabs) {
      if (!t.id) continue;
      let cur = null;
      try {
        const [r] = await chrome.scripting.executeScript({
          target: { tabId: t.id },
          world: 'ISOLATED',
          func: () => document.documentElement.getAttribute('data-tts-ext-ver'),
        });
        cur = r && r.result;
      } catch (e) {
        continue;
      }

      if (cur === ver) continue;

      // 没有版本标记时再确认一下页面里是不是还留着旧钩子（旧版本不写版本标记）
      let hasHook = false;
      try {
        const [r2] = await chrome.scripting.executeScript({
          target: { tabId: t.id },
          world: 'MAIN',
          func: () => !!(window.__ttsWaybillHook || window.__ttsBatchApply),
        });
        hasHook = !!(r2 && r2.result);
      } catch (e) {
        continue;
      }

      if (cur || hasHook) {
        // 旧版本的钩子还在页面里，刷一次最干净
        await chrome.tabs.reload(t.id).catch(() => {});
        continue;
      }

      await chrome.scripting
        .executeScript({ target: { tabId: t.id }, files: ['content-bridge.js'], world: 'ISOLATED' })
        .catch(() => {});
      await chrome.scripting
        .executeScript({ target: { tabId: t.id }, files: ['content-erp.js'], world: 'MAIN' })
        .catch(() => {});
      await chrome.scripting
        .executeScript({ target: { tabId: t.id }, files: ['content-erp-batch.js'], world: 'MAIN' })
        .catch(() => {});
      await chrome.scripting
        .executeScript({ target: { tabId: t.id }, files: ['content-erp-search.js'], world: 'MAIN' })
        .catch(() => {});
    }
  } catch (e) {
    /* ignore */
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureAlarms();
  injectErpHooks();
  getShopProfile().then((p) => {
    if (p && p.sellerId) {
      pushShopRegister(p);
      pushGmvAuth(p);
    }
    pollChat();
    pollReturns();
    pollRatings();
    pushDashboardNow();
    pushSettingsNow();
  });
  setTimeout(() => checkUpdate('auto'), 5000);
});
chrome.runtime.onStartup.addListener(() => {
  ensureAlarms();
  injectErpHooks();
  getShopProfile().then((p) => {
    if (p && p.sellerId) {
      pushShopRegister(p);
      pushGmvAuth(p);
    }
    pollChat();
    pollReturns();
    pollRatings();
    pushDashboardNow();
    pushSettingsNow();
  });
  setTimeout(() => checkUpdate('auto'), 5000);
});

// 后台每次被唤醒时也检查一遍（插件被手动重载时 onInstalled 不一定触发）
injectErpHooks();
setTimeout(() => checkUpdate('auto'), 12000);
// 顺手把店铺注册到本地中台；中台没开会留在 outbox 里等下次补发
getShopProfile()
  .then((p) => {
    if (p && p.sellerId) {
      pushShopRegister(p);
      pushSettingsNow();
      pushGmvAuth(p);
    }
  })
  .catch(() => {});
setTimeout(() => handleHubCommands(), 2500);

// 中台下发指令后会立刻 SSE 广播，这里常驻一条连接接住 → 指令秒达，不必等定时器
connectHubStream((evt) => {
  if (evt && evt.event === 'update' && evt.data && evt.data.reason === 'commands') {
    handleHubCommands().catch(() => {});
  }
});

// 长连接要靠 service worker 常驻才能活着：每 20 秒一次扩展 API 调用，把 30 秒空闲回收顶住
let keepAliveTimer = null;
function startKeepAlive() {
  if (keepAliveTimer) return;
  keepAliveTimer = setInterval(() => {
    try {
      chrome.runtime.getPlatformInfo(() => {});
    } catch (e) {
      /* ignore */
    }
  }, 20000);
}
startKeepAlive();

// 中台重启后内存里的妙手 Cookie 会丢（商品/订单页接口回 NO_AUTH）：
// SW 启动时 + 每 10 分钟（HUB_SNAPSHOT_ALARM）重推一次，自动恢复，无需手动刷新妙手页面
pushErpAuth().catch(() => {});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === CHAT_ALARM) pollChat();
  if (a.name === REPORT_ALARM) maybeReport();
  if (a.name === RETURNS_ALARM) pollReturns();
  if (a.name === RATINGS_ALARM) pollRatings();
  if (a.name === UPDATE_ALARM) checkUpdate('auto');
  if (a.name === HUB_ALARM) handleHubCommands();
  if (a.name === HUB_SNAPSHOT_ALARM) {
    pushDashboardNow();
    pushErpAuth().catch(() => {});
  }
});

// 点击浏览器通知 → 打开发行版页面
if (chrome.notifications && chrome.notifications.onClicked) {
  chrome.notifications.onClicked.addListener(async (id) => {
    if (!String(id).startsWith('nomo-update-')) return;
    const { updateInfo } = await chrome.storage.local.get('updateInfo');
    const url = (updateInfo && (updateInfo.url || updateInfo.download)) || RELEASE_PAGE;
    chrome.tabs.create({ url });
    chrome.notifications.clear(id);
  });
}

/* ---------------- 消息 ---------------- */
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === 'chat-badge') {
    setChatBadge(msg.store, msg.total);
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'erp-auth-push') {
    // 妙手页面加载时把 ERP Cookie 交给中台（商品列表直连用）
    pushErpAuth()
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    return true;
  }

  if (msg.type === 'notify-config') {
    (async () => {
      if (msg.notify) await chrome.storage.local.set({ notify: msg.notify });
      sendResponse({ ok: true, notify: await notifyConfig() });
    })();
    return true;
  }

  if (msg.type === 'notify-test') {
    sendNotify(`NOMO 测试消息 ${new Date().toLocaleString('zh-CN', { hour12: false })}`)
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    return true;
  }

  if (msg.type === 'dashboard') {
    (async () => {
      try {
        const p = await getShopProfile();
        if (!p || !p.sellerId) return sendResponse({ ok: false, error: 'NO_SHOP' });
        const data = await buildDashboard(p.shopName || p.sellerId);
        sendResponse({ ok: true, data });
      } catch (e) {
        sendResponse({ ok: false, error: String(e.message || e) });
      }
    })();
    return true;
  }

  if (msg.type === 'bigscreen') {
    (async () => {
      try {
        const p = await getShopProfile();
        if (!p || !p.sellerId) return sendResponse({ ok: false, error: 'NO_SHOP' });
        const data = await buildBigscreen(p, { force: !!msg.force });
        const st = await chrome.storage.local.get(['chatState', 'returnsState']);
        sendResponse({
          ok: true,
          data: Object.assign({}, data, {
            chat: st.chatState || null,
            returns: st.returnsState || null,
          }),
        });
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  if (msg.type === 'report-now') {
    sendReportNow()
      .then((r) => sendResponse(r || { ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    return true;
  }

  if (msg.type === 'chat-poll') {
    pollChat().then(() => sendResponse({ ok: true }));
    return true;
  }

  // 商机中心表格视图：一键翻译（后台请求免 CORS；只送商品标题等公开文本）
  if (msg.type === 'opp-translate') {
    (async () => {
      try {
        const texts = Array.isArray(msg.texts) ? msg.texts.slice(0, 50) : [];
        const out = new Array(texts.length).fill('');
        let idx = 0;
        const worker = async () => {
          while (idx < texts.length) {
            const i = idx++;
            const t = texts[i];
            if (!t) continue;
            try {
              const u =
                'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=' +
                encodeURIComponent(String(t).slice(0, 500));
              const r = await fetch(u);
              const j = await r.json();
              out[i] = ((j && j[0]) || []).map((seg) => (seg && seg[0]) || '').join('');
            } catch (e) {
              /* 单条失败保留空串 */
            }
          }
        };
        await Promise.all([worker(), worker(), worker(), worker(), worker()]);
        sendResponse({ ok: true, texts: out });
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  if (msg.type === 'hub-status') {
    getHubStatus()
      .then((r) => sendResponse({ ok: true, ...r }))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }

  if (msg.type === 'hub-flush') {
    flushHub()
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }

  if (msg.type === 'hub-test') {
    testHubConnection(msg.url, msg.token)
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }

  if (msg.type === 'detect-shop') {
    getShopProfile(0).then((p) => sendResponse({ ok: !!(p && p.sellerId), shop: p ? p.shopName || p.sellerId : null }));
    return true;
  }

  if (msg.type === 'shop-diag') {
    detectProfileDetailed()
      .then(async (d) => {
        if (d.profile) {
          await chrome.storage.local.set({
            shopProfile: d.profile,
            shopName: d.profile.shopName || d.profile.sellerId,
            shopDetectedAt: d.profile.at,
          });
        }
        chrome.storage.local.set({ shopDiag: { at: Date.now(), ...d } });
        sendResponse({ ok: true, ...d });
      })
      .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    return true;
  }

  if (msg.type === 'returns-ack') {
    ackReturns().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'returns-now') {
    pollReturns().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'ratings-poll') {
    pollRatings().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'ratings-test-card') {
    sendTestReviewCard()
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }

  if (msg.type === 'discount-context') {
    (async () => {
      try {
        const p = await getShopProfile();
        if (!p || !p.sellerId) return sendResponse({ ok: false, error: 'NO_SHOP' });
        let task = null;
        try {
          const m = await fetchMissions();
          if (m && m.ok) task = (m.items || []).find((x) => /商品折扣/.test(x.title || '')) || null;
        } catch (e) {
          /* 任务读不到时由页面按 50 个处理 */
        }
        sendResponse({ ok: true, sellerId: p.sellerId, shopName: p.shopName || '', task });
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  }

  if (msg.type === 'annotate-pdf') {
    annotatePdfBase64(msg.pdfBase64, msg.markers || [])
      .then((r) => sendResponse({ ok: true, ...r }))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e).slice(0, 200) }));
    return true;
  }

  if (msg.type === 'check-update') {
    checkUpdate(msg.manual ? 'manual' : 'auto')
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }

  if (msg.type === 'update-config') {
    (async () => {
      const cur = await getUpdateConfig();
      const next = Object.assign({}, cur, msg.config || {});
      await chrome.storage.local.set({ updateConfig: next });
      sendResponse({ ok: true, config: next });
    })().catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }

  if (msg.type === 'dismiss-update') {
    chrome.storage.local
      .set({ updateDismissedVersion: msg.version || '' })
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }

  if (msg.type === 'open-update') {
    (async () => {
      const { updateInfo } = await chrome.storage.local.get('updateInfo');
      const url = (updateInfo && (updateInfo.url || updateInfo.download)) || RELEASE_PAGE;
      chrome.tabs.create({ url });
      sendResponse({ ok: true, url });
    })().catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }

  return false;
});

/* ---------------- 角标 ---------------- */
async function setChatBadge(store, total) {
  try {
    const n = Number(total) || 0;
    await chrome.action.setBadgeText({ text: n ? String(n) : '' });
    await chrome.action.setBadgeBackgroundColor({ color: n ? '#e05a5a' : '#16a34a' });
  } catch (e) {
    /* ignore */
  }
}
