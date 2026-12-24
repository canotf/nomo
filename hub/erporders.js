'use strict';
// 妙手 ERP 订单处理数据（erp.91miaoshou.com 内部接口，只读查询 + 显式写操作）
// Cookie 由插件经 /api/erp/auth 上报（仅内存）。实测（2026-12）：x-www-form-urlencoded，Cookie 即可。
//
// 实测要点：
// - appPackageTab 取值：waitProcess 待处理 / waitShip 待打单发货 / submitPlatform 交运平台 /
//   waitReceiverConfirm 已发货 / isolation 已搁置 / closed 平台售后 / all 全部
// - 下单时间 gmtOrderStartFrom/To 用 'YYYY-MM-DD HH:mm:ss' 字符串（纯日期不生效）
// - shopIds 数组或逗号均可；platformOrderSns/platformItemId 有配套 Rp(eq/ss) 匹配方式
// - SKU id 参数是 platformSkuIdForSearch（平台 SKU ID，实测可用——与商品列表的 skuNum 不同！）
// - 计数接口 getAppPackageTabAndCountMap 一次返回全部 Tab 数
const crypto = require('node:crypto');
const ERP_HOST = 'https://erp.91miaoshou.com';
const ORDER_LIST = '/api/order/package/render_list/searchOrderPackageList';
const ORDER_TAB_COUNTS = '/api/order/package/getAppPackageTabAndCountMap';
const WAYBILL_PDF = '/api/platform/tiktok/order/waybill/getWaybillPdfBase64';
const WAYBILL_META = '/api/platform/tiktok/order/waybill/getOpOrderPackageIdAndLogisticsTemplateConfigInfoMap';
const APPLY_TRACKING = '/api/order/package/logistics/batchApplyTrackingNo';
const BIG_BAG = '/api/platform/tiktok/order/big_bag';
const ORDER_TIP_MSG = '/api/order/purchase/checkRsyncOrderTipMsg';
// 实测自妙手「TikTok 发货预报」页：商家自送/集货点（DROP_OFF）+ 商家自送/Seller Delivery
const HANDOVER_DROP_OFF = '3';
const DROP_OFF_PROVIDER = '7241159984803743490';
// 官方站点分组（SITE_TYPE_LIST）：同组内允许多站点混组
const SITE_TYPES = [
  { key: 'GB', sites: ['GB'] },
  { key: 'SG_MY_TH_PH_VN_JP', sites: ['SG', 'MY', 'TH', 'PH', 'VN', 'JP'] },
  { key: 'DE_FR_IT_ES', sites: ['DE', 'FR', 'IT', 'ES'] },
];
const REQUEST_TIMEOUT_MS = 30000;

// 状态 Tab（label 对齐妙手「订单处理」页；key = 计数接口的 map key，实测 submitPlatform/shipSuccess 都能查列表，计数 key 是 shipSuccess）
const ORDER_TABS = [
  { key: 'waitProcess', label: '待处理' },
  { key: 'waitShip', label: '待打单发货' },
  { key: 'shipSuccess', label: '交运平台' },
  { key: 'waitReceiverConfirm', label: '已发货' },
  { key: 'isolation', label: '已搁置' },
  { key: 'closed', label: '平台售后' },
];

function erpHeaders(auth) {
  return {
    accept: 'application/json',
    'content-type': 'application/x-www-form-urlencoded',
    origin: ERP_HOST,
    referer: `${ERP_HOST}/order/package/all`,
    'user-agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    cookie: String((auth && auth.cookie) || ''),
  };
}

/** qs.stringify 等价（官方 axios 拦截器用 qs.stringify 编码，支持数组/嵌套对象） */
function appendParams(body, key, val) {
  if (Array.isArray(val)) {
    val.forEach((x, i) => appendParams(body, `${key}[${i}]`, x));
  } else if (val && typeof val === 'object') {
    for (const [k, v] of Object.entries(val)) appendParams(body, `${key}[${k}]`, v);
  } else if (val != null && val !== '') {
    body.append(key, String(val));
  }
}
function formBody(params) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) appendParams(body, k, v);
  return body.toString();
}

async function erpPost(pathname, auth, params) {
  const r = await fetch(`${ERP_HOST}${pathname}`, {
    method: 'POST',
    headers: erpHeaders(auth),
    body: formBody(params),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

// 产品规格中文兜底翻译（妙手自带「文本转译」走账号设置，未开启时接口不返回 skuSubCnName；
// 这里补调妙手自己的文本翻译批量接口，只翻译规格文本并做内存缓存，失败不影响订单列表加载）
const TRANSLATE_BATCH = '/api/common/translate/translateTextBatch';
const SPEC_TRANS_CACHE_MAX = 5000;
const specTransCache = new Map();

async function attachTranslatedSpecs(auth, rows) {
  const need = new Set();
  for (const r of rows || []) {
    for (const it of (r && r.items) || []) {
      const orig = String(it.skuSubName || '').trim();
      if (!orig || it.skuSubCnName) continue;
      if (/[\u4e00-\u9fff]/.test(orig)) continue; // 已是中文
      if (!specTransCache.has(orig)) need.add(orig);
    }
  }
  const todo = Array.from(need).filter(Boolean).slice(0, 100);
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    try {
      // 妙手前端 axios 拦截器会把 POST 数据统一用 qs.stringify 转成 form-urlencoded，数组是 key[0]/key[1]
      const j = await erpPost(TRANSLATE_BATCH, auth, {
        sourceTextList: batch,
        targetLanguage: 'zh',
      });
      if (!j || j.result !== 'success') {
        console.warn('[orders] translateTextBatch failed:', j && j.code, j && j.reason);
        continue;
      }
      const map =
        (j && (j.sourceAndTranslatedTextMap || (j.data && j.data.sourceAndTranslatedTextMap))) || {};
      for (const src of batch) {
        const dst = String(map[src] || '').trim();
        if (dst) {
          if (specTransCache.size >= SPEC_TRANS_CACHE_MAX) specTransCache.clear();
          specTransCache.set(src, dst);
        }
      }
    } catch (e) {
      /* 翻译失败保留原文 */
    }
  }
  for (const r of rows || []) {
    for (const it of (r && r.items) || []) {
      if (it.skuSubCnName) continue;
      const orig = String(it.skuSubName || '').trim();
      const dst = orig ? specTransCache.get(orig) : '';
      if (dst) it.skuSubCnName = dst;
    }
  }
}

/**
 * 订单包裹搜索（服务端筛选 + 分页 + 排序）。
 * opts: { tab, shopIds[], platformOrderSns, orderSnsRp, platformItemId, itemIdRp,
 *         platformSkuId, appPackageNos, gmtStartFrom, gmtStartTo, page, pageSize }
 */
async function fetchOrderPackages(auth, opts) {
  const o = opts || {};
  const params = {
    pageSize: Math.min(200, Math.max(10, Number(o.pageSize) || 20)),
    page: Math.max(1, Number(o.page) || 1),
    appPackageTab: String(o.tab || 'all'),
    platformOrderSns: String(o.platformOrderSns || ''),
    platformOrderSnsRp: o.orderSnsRp === 'ss' ? 'ss' : 'eq',
    platformItemId: String(o.platformItemId || ''),
    platformItemIdRp: o.itemIdRp === 'ss' ? 'ss' : 'eq',
    platformSkuIdForSearch: String(o.platformSkuId || ''),
    appPackageNos: String(o.appPackageNos || ''),
    appPackageNosRp: 'eq',
    gmtOrderStartFrom: String(o.gmtStartFrom || ''),
    gmtOrderStartTo: String(o.gmtStartTo || ''),
    sortField: 'gmtOrderStart',
    sortType: o.sortType === 'asc' ? 'asc' : 'desc',
    waitProcessTab: 'all',
    supplierProcessStatus: 'all',
    isLogisticsCompanyGroupMode: '1',
    priceType: 'profit',
    source: 'orderProcess',
    isOpenNewSearchPanel: '1',
  };
  const shopIds = (o.shopIds || []).map(String).filter(Boolean);
  if (shopIds.length) params.shopIds = shopIds;

  let j = await erpPost(ORDER_LIST, auth, params);
  if (!j || j.result !== 'success') {
    await new Promise((r) => setTimeout(r, 1500));
    j = await erpPost(ORDER_LIST, auth, params);
  }
  if (!j || j.result !== 'success') return { rows: [], total: 0, error: 'FAILED' };
  const rows = (j.packageList || []).map(shapeOrder);
  await attachTranslatedSpecs(auth, rows).catch(() => {});
  return {
    rows,
    total: Number(j.total) || (j.packageList || []).length,
    error: '',
  };
}

/** 各状态 Tab 计数（一次接口全返回） */
async function fetchOrderTabCounts(auth) {
  const r = await fetch(`${ERP_HOST}${ORDER_TAB_COUNTS}?platform=&isFromAppPackageTabAll=1`, {
    method: 'GET',
    headers: erpHeaders(auth),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await r.text();
  let j = null;
  try {
    j = JSON.parse(text);
  } catch (e) {
    j = null;
  }
  if (!j || j.result !== 'success') return { counts: {}, error: 'FAILED' };
  return { counts: j.appPackageTabAndCountMap || {}, error: '' };
}

/**
 * 妙手消息提醒（新订单等未读提醒；官方 WS 推送失败时的兜底接口，只读）
 * 实测 2026-12：POST form-urlencoded，返回 orderTipMsgList（最多 20 条，按新到旧）、total、lastOrderTipMsgId。
 * source=new_order 为新订单；after_sales 等为其他提醒。
 */
async function fetchOrderTipMsgs(auth, params = {}) {
  const body = {};
  if (params && params.wsClientId) body.wsClientId = String(params.wsClientId);
  const j = await erpPost(ORDER_TIP_MSG, auth, body).catch(() => null);
  if (!j || j.result !== 'success') {
    return { ok: false, list: [], total: 0, lastOrderTipMsgId: '', error: (j && j.reason) || 'FAILED' };
  }
  return {
    ok: true,
    list: Array.isArray(j.orderTipMsgList) ? j.orderTipMsgList : [],
    total: Number(j.total) || 0,
    isCountLimit: Number(j.isCountLimit) || 0,
    lastOrderTipMsgId: String(j.lastOrderTipMsgId || ''),
    error: '',
  };
}

/**
 * 获取面单（实测自官方「下载面单」真实链路，printType=requestDownWaybill，不触发打印）：
 *   1) createPrintDownloadPerformanceLog 建日志拿 printDownloadPerformanceLogId
 *   2) getWaybillPdfUrl(isNewVersion=2) 拿 {url, taskId}
 *   3) GET pdf?taskId 轮询任务结果（filename / pdfAndZipOssPath / successOpOrderPackageIds）
 *   4) 拼官方下载地址（实测自前端包 hooks-DPjIJZ94.js：
 *      `${Jd}?filename=&fileOssPath=&isInline=`，Jd=/api/order/waybill/downloadFileByNameAndUrl）
 * 返回 { ok, url, filename, successIds }；url 由浏览器新标签打开（isInline=1 内联预览，可直接打印）。
 */
async function fetchWaybillPdf(auth, packageIds) {
  const ids = (packageIds || []).map(String).filter(Boolean);
  if (!ids.length) return { ok: false, error: 'NO_IDS' };
  const idParams = {};
  ids.forEach((id, i) => {
    idParams[`opOrderPackageIds[${i}]`] = id;
  });

  // 1) 建日志
  const logRes = await erpPost('/api/order/package/createPrintDownloadPerformanceLog', auth, {
    ...idParams,
    printType: 'requestDownWaybill',
  });
  const logId = logRes && logRes.printDownloadPerformanceLogId;
  if (!logId) return { ok: false, error: (logRes && logRes.reason) || 'NO_LOG_ID' };

  // 2) 拿 PDF 任务 URL（官方实测参数：isNewVersion=2）
  const urlRes = await erpPost('/api/order/waybill/getWaybillPdfUrl', auth, {
    ...idParams,
    isNewVersion: '2',
    printDownloadPerformanceLogId: String(logId),
  });
  const taskId = urlRes && urlRes.taskId;
  const url = urlRes && urlRes.url;
  if (!url || !taskId) return { ok: false, error: (urlRes && urlRes.reason) || 'NO_PDF_URL' };

  // 3) 轮询任务结果（最多 ~30 秒），拿文件名 + OSS 路径
  let filename = '';
  let ossPath = '';
  let successIds = [];
  for (let i = 0; i < 15; i++) {
    await new Promise((r) => setTimeout(r, i === 0 ? 800 : 1500));
    const r = await fetch(`${ERP_HOST}${url.replace(ERP_HOST, '')}`, {
      method: 'GET',
      headers: erpHeaders(auth),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch(() => null);
    if (!r) continue;
    const j = await r.json().catch(() => null);
    if (j && j.result === 'success') {
      filename = String(j.filename || '');
      ossPath = String(j.pdfAndZipOssPath || '');
      successIds = Array.isArray(j.successOpOrderPackageIds) ? j.successOpOrderPackageIds.map(String) : [];
      break;
    }
    if (j && j.result === 'fail') return { ok: false, error: j.reason || 'TASK_FAILED' };
  }
  if (!ossPath) return { ok: false, error: 'NO_PDF_PATH' };

  // 4) 官方下载地址（isInline=1 浏览器内联预览面单，可直接打印）
  const qs = new URLSearchParams({ filename, fileOssPath: ossPath, isInline: '1' });
  const downloadUrl = `${ERP_HOST}/api/order/waybill/downloadFileByNameAndUrl?${qs.toString()}`;
  return { ok: true, url: downloadUrl, taskId: String(taskId), filename, successIds };
}

/** 记录「面单已打印」（官方绩效日志 printType=requestPrintWaybill，实测会写 gmtPrintWaybill；
 * 注意 printType 枚举：requestDownWaybill=下载 / requestPrintWaybill=打印 / downloadAssemblyList /
 * printWaybillAndAssemblyList；updateOpOrderPackagesWaybillPrint 是清打印记录的，别调） */
async function recordWaybillPrint(auth, ids) {
  const list = (ids || []).map(String).filter(Boolean);
  if (!list.length) return { ok: false, error: 'NO_IDS' };
  const params = { printType: 'requestPrintWaybill' };
  list.forEach((id, i) => {
    params[`opOrderPackageIds[${i}]`] = id;
  });
  const j = await erpPost('/api/order/package/createPrintDownloadPerformanceLog', auth, params).catch(() => null);
  return { ok: !!(j && j.result === 'success' && j.printDownloadPerformanceLogId) };
}

/** 下载面单文件字节（浏览器跨域带不了 erp Cookie，由中台代取，用于当前页吊起打印窗口） */
async function downloadWaybillFile(auth, fileUrl) {
  const u = String(fileUrl || '');
  if (!u.startsWith(`${ERP_HOST}/api/order/waybill/downloadFileByNameAndUrl`)) return null;
  const r = await fetch(u, {
    headers: erpHeaders(auth),
    signal: AbortSignal.timeout(60000),
  }).catch(() => null);
  if (!r || !r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  return { buf, type: r.headers.get('content-type') || 'application/pdf' };
}

/* ---------------- 面单标注（与插件 extension/lib/annotate.js + content-erp.js 同口径） ---------------- */

/** 只保留 WinAnsi 能画的字符，避免旧版中文标记导致 drawText 抛错 */
function asciiOnly(text) {
  return String(text == null ? '' : text)
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 妙手给的是 "2026-12-08 12:21:08"，面单上只打到分钟 */
function whenOf(s) {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(s || ''));
  return m ? `${m[1]} ${m[2]}` : '';
}

function markerOf(skuCount, qty, orderTime, sample) {
  const label =
    skuCount >= 2 && qty > skuCount
      ? 'MULTI-ORDER+ITEM'
      : skuCount >= 2
        ? 'MULTI-ORDER'
        : skuCount === 1 && qty >= 2
          ? 'MULTI-ITEM'
          : '';
  const time = whenOf(orderTime);
  const parts = [];
  if (sample) parts.push('SAMPLE');
  if (label) parts.push(label);
  if (time) parts.push(time);
  return parts.join('  ');
}

/** 包裹明细（对齐插件旁听的 getOpOrderPackageIdAndLogisticsTemplateConfigInfoMap） */
async function fetchWaybillPackageMeta(auth, ids) {
  const out = new Map();
  if (!ids.length) return out;
  const body = new URLSearchParams();
  body.append('printDownloadPerformanceLogId', '');
  ids.forEach((id, i) => body.append(`opOrderPackageIds[${i}]`, id));
  let j = null;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(`${ERP_HOST}${WAYBILL_META}`, {
        method: 'POST',
        headers: erpHeaders(auth),
        body: body.toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await r.text();
      try {
        j = JSON.parse(text);
      } catch (e) {
        j = null;
      }
      if (j && j.opOrderPackageIdAndLogisticsTemplateConfigInfoMap) break;
    } catch (e) {
      j = null;
    }
    if (i === 0) await new Promise((r) => setTimeout(r, 600));
  }
  const map = j && j.opOrderPackageIdAndLogisticsTemplateConfigInfoMap;
  if (!map) return out;
  for (const [pkgId, info] of Object.entries(map)) {
    const udi = (info && info.userDefinedInfo) || {};
    const rawItems = udi.items;
    const items = Array.isArray(rawItems)
      ? rawItems
      : rawItems && typeof rawItems === 'object'
        ? Object.values(rawItems)
        : [];
    const common = udi.commonMessage || {};
    if (!common.platformOrderSn) continue;
    const qty =
      Number(udi.totalQuantity) || items.reduce((a, it) => a + (Number(it.itemQuantity) || 0), 0);
    out.set(String(pkgId), {
      skuCount: items.length,
      qty,
      when: common.gmtOrderStart || '',
    });
  }
  return out;
}

/** 样品标记（对齐插件：订单列表 tagFieldAndValueMap.tiktokIsSampleOrder === '1'） */
async function fetchWaybillSampleFlags(auth, ids) {
  const flags = new Map();
  let missing = ids.slice();
  if (!missing.length) return flags;
  const tabs = ['waitShip', 'waitProcess', 'waitReceiverConfirm', 'submitPlatform', 'shipSuccess', 'all'];
  for (const tab of tabs) {
    if (!missing.length) break;
    const params = { pageSize: 100, page: 1, appPackageTab: tab };
    missing.forEach((id, i) => {
      params[`opOrderPackageIds[${i}]`] = id;
    });
    const j = await erpPost(ORDER_LIST, auth, params).catch(() => null);
    const list = (j && j.packageList) || [];
    for (const p of list) {
      const id = String((p && p.opOrderPackageId) || '');
      if (!id) continue;
      const tag = (p && p.tagFieldAndValueMap) || {};
      flags.set(id, String(tag.tiktokIsSampleOrder || '') === '1');
    }
    missing = missing.filter((id) => !flags.has(id));
  }
  return flags;
}

/**
 * 给面单 PDF 写入标注（SAMPLE / MULTI-ORDER / MULTI-ITEM / MULTI-ORDER+ITEM + 下单时间）。
 * markers 与打印请求里的包裹顺序一致，每页一条；标注失败由调用方回退原 PDF。
 */
async function annotateWaybillPdf(auth, pdfBuf, packageIds) {
  const ids = (packageIds || []).map(String).filter(Boolean);
  if (!ids.length || !pdfBuf || !pdfBuf.length) return null;
  const [meta, samples] = await Promise.all([
    fetchWaybillPackageMeta(auth, ids).catch(() => new Map()),
    fetchWaybillSampleFlags(auth, ids).catch(() => new Map()),
  ]);
  const markers = ids.map((id) => {
    const info = meta.get(String(id));
    return info ? markerOf(info.skuCount, info.qty, info.when, samples.get(String(id))) : null;
  });
  if (!markers.some(Boolean)) return { buf: pdfBuf, pages: 0, marked: 0 };

  // 延迟加载：不打印面单时无需加载 pdf-lib
  const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');
  const pdf = await PDFDocument.load(pdfBuf, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pages = pdf.getPageCount();
  let marked = 0;
  for (let i = 0; i < pages; i++) {
    const text = asciiOnly(markers[i]);
    if (!text) continue;
    const page = pdf.getPage(i);
    // 页脚横线上方（表格最后一行下方的空白带），离页面边缘有距离，不会被打印机裁掉
    page.drawText(text, { x: 14, y: 26, size: 7, font, color: rgb(0, 0, 0) });
    marked++;
  }
  if (!marked) return { buf: pdfBuf, pages, marked: 0 };
  const out = Buffer.from(await pdf.save());
  console.log('[NOMO] 面单已标注', marked, '/', pages, JSON.stringify(markers).slice(0, 200));
  return { buf: out, pages, marked };
}

/**
 * 发货（写操作；接口 & 参数实测自官方前端包 hooks-DEj8gede.js：
 * /order/package/shipPackages，payload = opOrderPackageIds + virtualPackageIds +
 * isVirtualShipment=0 + isQoo10=false + manualAndThirdWarehouseOrderCount=0）
 */
const SHIP_PACKAGES = '/api/order/package/shipPackages';
async function shipOrders(auth, ids) {
  const list = (ids || []).map(String).filter(Boolean);
  if (!list.length) return { ok: false, error: 'NO_IDS' };
  const params = {
    opOrderPackageIds: list,
    virtualPackageIds: [],
    isVirtualShipment: '0',
    isQoo10: 'false',
    manualAndThirdWarehouseOrderCount: '0',
  };
  const j = await erpPost(SHIP_PACKAGES, auth, params).catch(() => null);
  if (!j) return { ok: false, error: 'FAILED' };
  const ok = j.result === 'success' || j.success === true || j.code === 0;
  const taskId = String(j.taskId || (j.data && j.data.taskId) || '');
  return { ok, taskId, result: String(j.result || ''), message: String(j.message || ''), raw: j };
}

/** 面单打印记录（官方接口：/order/package/getOpOrderPackageIdAndPrintWaybillLogListMap），返回原始响应 */
async function fetchWaybillPrintLogs(auth, ids) {
  const list = (ids || []).map(String).filter(Boolean);
  if (!list.length) return null;
  const params = {};
  list.forEach((id, i) => {
    params[`opOrderPackageIds[${i}]`] = id;
  });
  return erpPost('/api/order/package/getOpOrderPackageIdAndPrintWaybillLogListMap', auth, params).catch(() => null);
}

/** 打印记录原始结构 → 妙手同款「第N次打印: 时间」（字段名兜底：任意 *time/gmt* 字符串字段） */
function shapePrintLogLines(raw) {
  const out = {};
  const map =
    (raw && raw.opOrderPackageIdAndPrintWaybillLogListMap) ||
    (raw && raw.data && raw.data.opOrderPackageIdAndPrintWaybillLogListMap) ||
    (raw && raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? raw.data : null) ||
    (raw && typeof raw === 'object' ? raw : {});
  for (const [k, v] of Object.entries(map)) {
    if (!Array.isArray(v)) continue;
    const times = [];
    for (const log of v) {
      if (!log || typeof log !== 'object') continue;
      const hit = Object.entries(log).find(
        ([kk, vv]) => /time|gmt/i.test(kk) && typeof vv === 'string' && /^\d{4}-\d{2}/.test(vv)
      );
      if (hit) times.push(hit[1]);
    }
    times.sort((a, b) => (a < b ? 1 : -1)); // 新 → 旧
    out[k] = times.map((t, i) => `第${times.length - i}次打印: ${t}`);
  }
  return out;
}

/** 申请运单号（写操作——由页面用户显式点击触发） */
async function applyTrackingNo(auth, packageIds) {
  const ids = (packageIds || []).map(String).filter(Boolean);
  if (!ids.length) return { ok: false, error: 'NO_IDS' };
  const params = {};
  ids.forEach((id, i) => {
    params[`opOrderPackageIds[${i}]`] = id;
  });
  const j = await erpPost(APPLY_TRACKING, auth, params);
  if (!j) return { ok: false, error: 'FAILED' };
  return { ok: j.result === 'success', result: String(j.result || ''), message: String(j.message || '') };
}

/**
 * 移入待打单（写操作；接口实测自官方前端包 2026-12：Q1=/order/package）。
 * 同步接口 moveOpOrderPackagesToWaitShip；返回 taskId（大批量转异步任务）时
 * 轮询 getMoveOpOrderPackagesToWaitShipAsyncTaskResult 直到任务结束。
 */
const MOVE_WAITSHIP = '/api/order/package/moveOpOrderPackagesToWaitShip';
const MOVE_WAITSHIP_TASK_RESULT = '/api/order/package/getMoveOpOrderPackagesToWaitShipAsyncTaskResult';
async function moveWaitShipOrders(auth, ids) {
  if (!ids.length) return { ok: false, error: 'NO_IDS' };
  const params = {};
  ids.forEach((id, i) => {
    params[`opOrderPackageIds[${i}]`] = id;
  });
  const j = await erpPost(MOVE_WAITSHIP, auth, params);
  if (!j) return { ok: false, error: 'FAILED' };
  const ok = j.result === 'success' || j.success === true || j.code === 0;
  const taskId = String(j.taskId || (j.data && j.data.taskId) || '');
  // 大批量时官方转异步任务：轮询任务结果（官方走 WebSocket 推送进度，这里用轮询代替）
  if (taskId) {
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const t = await erpPost(MOVE_WAITSHIP_TASK_RESULT, auth, { taskId }).catch(() => null);
      if (!t) continue;
      const st = String(t.status || (t.data && t.data.status) || '');
      const progress = Number((t.data && t.data.progressResult && t.data.progressResult.progress) || 0);
      if (st && st !== 'wait' && st !== 'processing') break;
      if (progress >= 100) break;
    }
  }
  return { ok: ok || !!taskId, taskId, result: String(j.result || ''), message: String(j.message || '') };
}

/** 官方字段 → 内部形状（存库 + 返回前端） */
function shapeOrder(p) {
  const oi = p.orderInfo || {};
  const ci = p.consigneeInfo || {};
  const ad = p.orderPackageAmountDetail || {}; // 金额明细（含 CNY 对照、预估结算/利润）
  const num = (v) => Number(v) || 0;
  // items 是 {itemId: {...}} 的 map（不是数组）
  const rawItems = p.items && typeof p.items === 'object' ? Object.values(p.items) : Array.isArray(p.items) ? p.items : [];
  const items = rawItems.map((it) => ({
    platformItemId: String(it.platformItemId || ''),
    platformSkuId: String(it.platformSkuId || ''),
    title: String(it.title || ''),
    skuSubName: String(it.skuSubName || ''),
    skuSubCnName: String(it.skuSubCnName || ''),
    quantity: Number(it.quantity) || 0,
    price: Number(it.discountedPrice) || 0,
    originalPrice: Number(it.originalPrice) || 0,
    picUrl: String(it.picUrlThumb || it.picUrl || ''),
  }));
  return {
    packageId: String(p.opOrderPackageId || ''),
    msShopId: String(p.shopId || ''),
    appPackageNo: String(p.appPackageNo || ''),
    platformPackageNo: String(p.platformPackageNo || ''),
    platformOrderSn: String(oi.platformOrderSn || p.platformOrderSn || ''),
    appPackageStatus: String(p.appPackageStatus || ''),
    appPackageStatusText: String(p.appPackageStatusText || ''),
    appPackageTab: String(p.appPackageTab || ''),
    platformPackageStatus: String(p.platformPackageStatus || ''),
    logisticsNo: String(p.logisticsNo || ''),
    logisticsCompany: String(p.displayLogisticsCompany || p.logisticsCompany || ''),
    fulfillmentType: String(p.fulfillmentType || ''),
    itemQuantity: Number(p.itemQuantity) || 0,
    orderAmount: num(oi.orderAmount),
    cnyOrderAmount: num(ad.CNYOrderAmount),
    payAmount: num(oi.payAmount),
    currency: String(oi.currency || p.currency || ''),
    paymentMethod: String(oi.paymentMethod || ''),
    isCod: !!(oi.isCod || oi.isCod === 'true'),
    // 金额明细（currency 币种；cny* 为人民币对照）
    discountAmount: num(ad.discountAmount),
    cnyDiscountAmount: num(ad.CNYDiscountAmount),
    buyerShippingFee: num(ad.buyerPaidShippingFee) || num(ad.estimatedShippingFee),
    cnyBuyerShippingFee: num(ad.CNYEstimatedShippingFee),
    commissionFee: num(ad.estimatedCommissionFee),
    cnyCommissionFee: num(ad.CNYEstimatedCommissionFee),
    taxFee: oi.taxAmount != null ? num(oi.taxAmount) : num(ad.buyTaxAmount),
    settleAmount: num(ad.escrowAmount),
    cnySettleAmount: num(ad.CNYEscrowAmount),
    profit: num(ad.orderProfit), // 预估利润（CNY）
    exchangeRate: num(ad.exchangeRate) || num(oi.exchangeRate),
    // 收件人（官方已脱敏）
    consigneeCountry: String(ci.countryName || ci.country || ''),
    consigneeName: String(ci.name || ''),
    consigneePhone: String(ci.phone || ci.phone1 || ''),
    consigneeState: String(ci.state || ''),
    consigneeCity: String(ci.city || ''),
    consigneeZip: String(ci.zipcode || ''),
    buyerMessage: String(oi.buyerMessage || ''),
    // 物流
    shippingMethod: String(p.shippingMethod || oi.shippingMethod || ''),
    deliveryOptionName: String(p.deliveryOptionName || ''),
    // 时间
    gmtOrderStart: String(oi.gmtOrderStart || ''),
    gmtPay: String(oi.gmtPay || ''),
    gmtLastDelivery: String(p.gmtLastDelivery || oi.gmtLastDelivery || ''),
    gmtLastCancel: String(p.gmtLastCancel || oi.gmtLastCancel || ''),
    gmtDelivery: String(p.gmtDelivery || ''),
    gmtCreate: String(p.gmtCreate || ''),
    gmtModified: String(p.gmtModified || ''),
    // 打印标记（非空 = 已打印）
    gmtPrintWaybill: String(p.gmtPrintWaybill || ''),
    gmtPrintPickingList: String(p.gmtPrintPickingList || ''),
    // 运单号申请状态（非空 = 已申请过运单号）
    gmtApplyLogisticsNo: String(p.gmtApplyLogisticsNo || ''),
    // 发货方式分类：local 本土店 / domestic 跨境店国内发货 / overseas 跨境店海外仓发货
    // （isCb=1 跨境；跨境再按仓属性分：中国仓/直邮 = 国内发货，其余 = 海外仓发货）
    shipType: (() => {
      const isCb = String(oi.isCb || '') === '1';
      if (!isCb) return 'local';
      const wh = String((p.opOrderTiktok || {}).warehouseName || '');
      const wst = String(p.tiktokWarehouseShippingType || '');
      if (/海外|overseas/i.test(wh) || /overseas/i.test(wst)) return 'overseas';
      return 'domestic';
    })(),
    detailUrl: String(oi.platformOrderDetailUrl || ''),
    // 表头信息
    shopName: String(p.shopName || ''),
    platformName: String(p.platformName || ''),
    siteName: String(p.siteName || ''),
    items,
  };
}

/* ---------------- 发货预报 / 大包（妙手「TikTok 发货预报」页） ---------------- */

function bigBagHeaders(auth) {
  return { ...erpHeaders(auth), referer: `${ERP_HOST}/purchase/tiktokBigBag/index` };
}

async function bigBagPost(action, auth, params) {
  const r = await fetch(`${ERP_HOST}${BIG_BAG}/${action}`, {
    method: 'POST',
    headers: bigBagHeaders(auth),
    body: formBody(params),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

async function bigBagGet(action, auth, params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) {
    if (v != null && v !== '') qs.append(k, String(v));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const r = await fetch(`${ERP_HOST}${BIG_BAG}/${action}${suffix}`, {
    method: 'GET',
    headers: bigBagHeaders(auth),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

/** 站点 → 官方大包站点类型（GB / SG_MY_TH_PH_VN_JP / DE_FR_IT_ES） */
function siteTypeOf(site) {
  const s = String(site || '').toUpperCase();
  return (SITE_TYPES.find((t) => t.sites.includes(s)) || {}).key || '';
}

/**
 * 查询待组包包裹信息（官方 searchWaitAddToBigBagOrderPackageInfoList）。
 * 按 50 个一组分页拉尽；返回 byId / infos / missing（缺失的包裹 ID 绝不允许进入预报）。
 */
async function searchWaitAddToBigBagOrderPackageInfoList(auth, packageIds) {
  const ids = [...new Set((packageIds || []).map(String).filter(Boolean))];
  if (!ids.length) return { ok: false, error: 'NO_IDS', infos: [], missing: [] };
  const infos = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const j = await bigBagPost('searchWaitAddToBigBagOrderPackageInfoList', auth, {
      page: 1,
      pageSize: 50,
      containOrderPackageIdList: chunk,
    }).catch(() => null);
    if (!j || j.result !== 'success') {
      return { ok: false, error: (j && (j.reason || j.errorMsg)) || 'INFO_FAILED', infos: [], missing: ids };
    }
    infos.push(...(j.orderPackageInfoList || []));
    await new Promise((res) => setTimeout(res, 150));
  }
  const byId = new Map(infos.map((x) => [String(x.opOrderPackageId), x]));
  const missing = ids.filter((id) => !byId.has(id));
  return { ok: !missing.length, infos, byId, missing, error: '' };
}

/** 官方校验规则（TiktokBigBagDialog H()）：已组包 / 非跨境 / 非 RTS / 不支持站点 / 无面单 */
function validateForecastInfos(infos) {
  const errors = [];
  const unsupported = new Set(['BR', 'MX', 'SA', 'AE', 'AU', 'NZ', 'US', 'CA']);
  for (const x of infos || []) {
    const id = String(x.opOrderPackageId || '');
    const no = String(x.appPackageNo || '');
    let reason = '';
    if (Number(x.isExistInBigBag)) reason = '该包裹已被组包';
    else if (String(x.isCb || '') !== '1') reason = '仅TikTok跨境订单支持组包';
    else if (String(x.platformPackageStatus || '') !== 'PROCESSING') reason = '包裹为非RTS订单，不支持组包';
    else if (unsupported.has(String(x.site || '').toUpperCase())) reason = `该包裹站点为“${x.siteName || x.site}”，TikTok官方暂不支持发货预报`;
    else if (!siteTypeOf(x.site)) reason = '该站点暂不支持组包';
    else if (!x.waybillOssPath) reason = 'ERP未获取到面单，需先打印包裹面单后再预报';
    if (reason) errors.push({ opOrderPackageId: id, appPackageNo: no, platformOrderSn: String(x.platformOrderSn || ''), reason });
  }
  return errors;
}

/** 按 globalShopId + 官方站点类型分组构造 bigBagList（每组上限 5000 包裹） */
function buildBigBagList(infos) {
  const groups = new Map();
  for (const x of infos) {
    const site = siteTypeOf(x.site);
    const key = `${x.globalShopId}__${site}`;
    if (!groups.has(key)) {
      groups.set(key, {
        globalShopId: String(x.globalShopId || ''),
        site,
        shopName: String(x.platformShopName || ''),
        opOrderPackageIds: [],
      });
    }
    groups.get(key).opOrderPackageIds.push(String(x.opOrderPackageId));
  }
  const out = [];
  for (const g of groups.values()) {
    for (let i = 0; i < g.opOrderPackageIds.length; i += 5000) {
      out.push({
        globalShopId: g.globalShopId,
        site: g.site,
        opOrderPackageIds: g.opOrderPackageIds.slice(i, i + 5000),
        shippingProviderId: DROP_OFF_PROVIDER,
      });
    }
  }
  return out;
}

/** 预报前核对：收集并校验，不写任何数据（用于零遗漏校验） */
async function prepareForecast(auth, packageIds) {
  const ids = [...new Set((packageIds || []).map(String).filter(Boolean))];
  if (!ids.length) return { ok: false, error: 'NO_IDS' };
  const r = await searchWaitAddToBigBagOrderPackageInfoList(auth, ids);
  if (!r.ok) {
    return {
      ok: false,
      error: r.error,
      targetCount: ids.length,
      foundCount: r.infos.length,
      missing: r.missing,
      invalid: [],
    };
  }
  const invalid = validateForecastInfos(r.infos);
  const bigBagList = buildBigBagList(r.infos);
  return {
    ok: r.missing.length === 0 && invalid.length === 0,
    error: r.missing.length ? 'MISSING_PACKAGES' : invalid.length ? 'INVALID_PACKAGES' : '',
    targetCount: ids.length,
    foundCount: r.infos.length,
    missing: r.missing,
    invalid,
    bigBagList,
    handoverMethodDetail: HANDOVER_DROP_OFF,
    isSubmit: 1,
  };
}

/** 创建并提交发货预报（唯一一次写操作；uniqueTaskId = UUID v4，同官方 randomUUID()） */
async function batchAddBigBag(auth, bigBagList) {
  if (!Array.isArray(bigBagList) || !bigBagList.length) return { ok: false, error: 'NO_BIG_BAGS' };
  const uniqueTaskId = crypto.randomUUID();
  const j = await bigBagPost('batchAddBigBag', auth, {
    handoverMethodDetail: HANDOVER_DROP_OFF,
    isSubmit: 1,
    bigBagList,
    uniqueTaskId,
  }).catch(() => null);
  if (!j || j.result !== 'success') {
    return { ok: false, error: (j && (j.reason || j.errorMsg)) || 'ADD_FAILED', uniqueTaskId };
  }
  return { ok: true, uniqueTaskId, result: j };
}

/** 轮询预报进度（官方 getBatchAddBigBagProcess，process==100 结束） */
async function getBatchAddBigBagProcess(auth, uniqueTaskId) {
  if (!uniqueTaskId) return { ok: false, error: 'NO_TASK_ID' };
  let last = null;
  for (let i = 0; i < 40; i++) {
    await new Promise((res) => setTimeout(res, i === 0 ? 800 : 2500));
    const j = await bigBagGet('getBatchAddBigBagProcess', auth, { uniqueTaskId }).catch(() => null);
    if (!j || j.result !== 'success') continue;
    last = j;
    if (Number(j.process) === 100 || (Array.isArray(j.resultList) && j.resultList.length >= Number(j.totalCount || 0))) {
      return { ok: true, result: j };
    }
  }
  return { ok: !!last, result: last, error: last ? '' : 'PROCESS_TIMEOUT' };
}

/**
 * 大包列表查询（官方 searchBigBagList，参数对齐妙手「TikTok 发货预报」页）。
 * 实测：gmtFrom/gmtTo 必须与 gmtType 同传才生效；sites 必须与 globalShopId 同传，否则接口 500。
 */
async function searchBigBagList(auth, params) {
  const o = params || {};
  const req = {
    page: o.page || 1,
    pageSize: o.pageSize || 50,
    sortField: o.sortField || 'gmt_create',
    sortType: o.sortType || 'desc',
    appStatus: o.appStatus || '',
    hasPrint: o.hasPrint || '',
    globalShopId: o.globalShopId || '',
    appBigBagSn: o.appBigBagSn || '',
    appBigBagSnRp: o.appBigBagSn ? (o.appBigBagSnRp || 'ss') : '',
    firstMileBundleId: o.firstMileBundleId || '',
    firstMileBundleIdRp: o.firstMileBundleId ? (o.firstMileBundleIdRp || 'ss') : '',
    trackingNumber: o.trackingNumber || '',
    trackingNumberRp: o.trackingNumber ? (o.trackingNumberRp || 'ss') : '',
    platformOrderSn: o.platformOrderSn || '',
    platformOrderSnRp: o.platformOrderSn ? (o.platformOrderSnRp || 'ss') : '',
    appPackageNo: o.appPackageNo || '',
    appPackageNoRp: o.appPackageNo ? (o.appPackageNoRp || 'eq') : '',
    logisticsNo: o.logisticsNo || '',
    logisticsNoRp: o.logisticsNo ? (o.logisticsNoRp || 'eq') : '',
    note: o.note || '',
    noteRp: o.note ? (o.noteRp || 'ss') : '',
  };
  if (o.gmtFrom || o.gmtTo) {
    req.gmtType = o.gmtType || 'gmt_create';
    req.gmtFrom = o.gmtFrom || '';
    req.gmtTo = o.gmtTo || '';
  }
  if (o.globalShopId && Array.isArray(o.sites) && o.sites.length) req.sites = o.sites;
  const j = await bigBagPost('searchBigBagList', auth, req).catch(() => null);
  if (!j || j.result !== 'success') return { ok: false, error: (j && j.reason) || 'BIG_BAG_FAILED', rows: [], total: 0 };
  return {
    ok: true,
    rows: (j.bigBagList || []).map(shapeBigBag),
    total: Number(j.total) || (j.bigBagList || []).length,
  };
}

/** 大包状态计数 + 全球店铺计数（官方 getAppStatusAndCountMap / getGlobalShopIdCountList） */
async function fetchBigBagCounts(auth) {
  const [s, g] = await Promise.all([
    bigBagGet('getAppStatusAndCountMap', auth).catch(() => null),
    bigBagGet('getGlobalShopIdCountList', auth).catch(() => null),
  ]);
  const statusCounts = (s && s.appStatusAndCountMap) || {};
  const total = Object.values(statusCounts).reduce((a, b) => a + (Number(b) || 0), 0);
  return {
    ok: !!(s && s.result === 'success'),
    statusCounts,
    total,
    shopCounts: (g && g.globalShopIdCountList) || [],
    shopIdAndAppStatusCountMap: (s && s.shopIdAndAppStatusCountMap) || {},
  };
}

/** 按大包单号批量查大包（跨页拉尽，按店铺分组返回） */
async function fetchBigBagsBySns(auth, sns) {
  const list = [...new Set((sns || []).map(String).filter(Boolean))];
  const out = [];
  for (const sn of list) {
    let page = 1;
    for (let guard = 0; guard < 10; guard++) {
      const r = await searchBigBagList(auth, { appBigBagSn: sn, page, pageSize: 50 });
      if (!r.ok || !r.rows.length) break;
      out.push(...r.rows);
      if (out.length >= r.total || r.rows.length < 50) break;
      page++;
    }
    await new Promise((res) => setTimeout(res, 120));
  }
  const uniq = [...new Map(out.map((b) => [b.id, b])).values()];
  return { ok: true, bigBags: uniq, groups: groupBigBagsByShop(uniq) };
}

function shapeBigBag(b) {
  return {
    id: String(b.tiktokBigBagId || ''),
    sn: String(b.appBigBagSn || ''),
    firstMileBundleId: String(b.firstMileBundleId || ''),
    globalShopId: String(b.globalShopId || ''),
    shopName: String(b.shopName || b.platformShopName || ''),
    site: String(b.site || ''),
    siteName: String(b.siteName || ''),
    appStatus: String(b.appStatus || ''),
    handoverMethodDetail: String(b.handoverMethodDetail || ''),
    shippingProviderName: String(b.shippingProviderName || ''),
    packageCount: Number(b.packageCount) || 0,
    packageCountForShipped: Number(b.packageCountForShipped) || 0,
    trackingNumber: String(b.trackingNumber || ''),
    hasPrint: String(b.hasPrint || ''),
    gmtSubmit: String(b.gmtSubmit || ''),
    gmtPrint: String(b.gmtPrint || ''),
    gmtOutStorage: String(b.gmtOutStorage || ''),
    gmtCreate: String(b.gmtCreate || ''),
    note: String(b.note || ''),
    waybillUrl: String(b.waybillUrl || ''),
    submitFailReason: String(b.submitFailReason || ''),
    packages: (b.packageList || []).map((p) => ({
      packageId: String(p.opOrderPackageId || ''),
      appPackageNo: String(p.appPackageNo || ''),
      platformOrderSn: String(p.platformOrderSn || ''),
      logisticsNo: String(p.logisticsNo || ''),
      isShipped: String(p.isShipped || ''),
    })),
  };
}

function groupBigBagsByShop(list) {
  const map = new Map();
  for (const b of list || []) {
    const key = `${b.globalShopId}|${b.shopName}`;
    if (!map.has(key)) map.set(key, { globalShopId: b.globalShopId, shopName: b.shopName || b.globalShopId, bigBags: [] });
    map.get(key).bigBags.push(b);
  }
  return [...map.values()];
}

/** 按大包 ID 在列表中找 waybillUrl（TikTok 签名 PDF） */
async function findBigBagWaybillUrl(auth, id) {
  for (let p = 1; p <= 10; p++) {
    const r = await searchBigBagList(auth, { page: p, pageSize: 50 });
    if (!r.ok || !r.rows.length) break;
    const hit = r.rows.find((b) => b.id === String(id));
    if (hit) return hit.waybillUrl || '';
    if (r.rows.length < 50) break;
  }
  return '';
}

/** 打印交接单（官方 batchPrintWaybill 返回 pdfBase64；旧大包失败时回退 waybillUrl 签名 PDF） */
async function fetchBigBagLabel(auth, ids, waybillUrlMap) {
  const list = [...new Set((ids || []).map(String).filter(Boolean))];
  if (!list.length) return null;
  const j = await bigBagPost('batchPrintWaybill', auth, { tiktokBigBagIds: list }).catch(() => null);
  const errors = (j && j.errors) || [];
  if (j && j.pdfBase64) {
    const buf = Buffer.from(String(j.pdfBase64).replace(/[\n\r]/g, ''), 'base64');
    if (buf.length > 4 && buf.slice(0, 4).toString() === '%PDF') {
      return { buf, type: 'application/pdf', errors, source: 'batchPrintWaybill' };
    }
  }
  // 回退：TikTok 签名 PDF（中台直接代取字节，浏览器跨域带不了 Cookie）
  for (const id of list) {
    const u = (waybillUrlMap && waybillUrlMap[id]) || (await findBigBagWaybillUrl(auth, id));
    if (!u || !/^https?:\/\//i.test(u)) continue;
    const rr = await fetch(u, { signal: AbortSignal.timeout(60000) }).catch(() => null);
    if (!rr || !rr.ok) continue;
    const buf = Buffer.from(await rr.arrayBuffer());
    if (buf.length > 4 && buf.slice(0, 4).toString() === '%PDF') {
      return { buf, type: rr.headers.get('content-type') || 'application/pdf', errors, source: 'waybillUrl' };
    }
  }
  return { buf: null, errors, source: '' };
}

/** 完整预报流程：核对 → 创建提交 → 轮询进度 → 按大包单号查回大包并分组 */
async function runForecast(auth, packageIds) {
  const pre = await prepareForecast(auth, packageIds);
  if (!pre.ok) return { ok: false, error: pre.error, ...pre };
  const added = await batchAddBigBag(auth, pre.bigBagList);
  if (!added.ok) return { ok: false, error: added.error, uniqueTaskId: added.uniqueTaskId };
  const proc = await getBatchAddBigBagProcess(auth, added.uniqueTaskId);
  const result = proc.result || {};
  const rlist = Array.isArray(result.resultList) ? result.resultList : Array.isArray(added.result.resultList) ? added.result.resultList : [];
  const sns = rlist.map((x) => String(x.appBigBagSn || '')).filter(Boolean);
  const bags = sns.length ? await fetchBigBagsBySns(auth, sns) : { bigBags: [], groups: [] };
  return {
    ok: true,
    uniqueTaskId: added.uniqueTaskId,
    targetCount: pre.targetCount,
    bigBagList: pre.bigBagList,
    resultList: rlist,
    addSuccessCount: Number(result.addSuccessCount ?? added.result.addSuccessCount ?? rlist.filter((x) => x.addResult).length),
    submitSuccessCount: Number(result.submitSuccessCount ?? 0),
    submitFailCount: Number(result.submitFailCount ?? 0),
    totalCount: Number(result.totalCount ?? sns.length),
    process: result.process,
    shipPackageRet: result.shipPackageRet || added.result.shipPackageRet || null,
    bigBagSns: sns,
    bigBags: bags.bigBags,
    groups: bags.groups,
  };
}

module.exports = {
  ORDER_TABS,
  fetchOrderPackages,
  fetchOrderTabCounts,
  fetchOrderTipMsgs,
  fetchWaybillPdf,
  applyTrackingNo,
  moveWaitShipOrders,
  recordWaybillPrint,
  downloadWaybillFile,
  annotateWaybillPdf,
  shipOrders,
  fetchWaybillPrintLogs,
  shapePrintLogLines,
  prepareForecast,
  runForecast,
  fetchBigBagsBySns,
  fetchBigBagLabel,
  searchBigBagList,
  fetchBigBagCounts,
};
