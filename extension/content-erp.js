// 妙手 ERP 面单标注——页面内钩子（MAIN world）
//
// 判定依据（重要）：多单/多件一律以**妙手接口的订单明细**为准，不从 PDF 猜。
//   1. 页面打印前会请求 getOpOrderPackageIdAndLogisticsTemplateConfigInfoMap，
//      返回每个包裹的 platformOrderSn / totalQuantity / items；
//   2. 打印请求 getWaybillPdfBase64 的 body 里带 opOrderPackageIds；
//   3. 这里把 2 个信息合起来算出「订单号 -> 多单/多件/多单多件」，
//      连同 PDF 一起交给本地服务，服务只负责在对应页面上画字。
(() => {
  if (window.__ttsWaybillHook) return;
  window.__ttsWaybillHook = true;

  const CACHE_URL = 'getOpOrderPackageIdAndLogisticsTemplateConfigInfoMap';
  const PDF_URL = 'getWaybillPdfBase64';
  const LIST_URL = 'searchOrderPackageList';
  const LIST_API = '/api/order/package/render_list/searchOrderPackageList';

  // ---- 旁听订单列表请求：批量按钮复用页面当前的筛选条件 ----
  // 页面用 XHR 或 fetch 都可能，两个都拦；只记录，不改请求。
  try {
    const origFetch = window.fetch;
    if (origFetch && !origFetch.__ttsListHooked) {
      const wrapped = function (input, init) {
        let isList = false;
        try {
          const u = String(input && input.url ? input.url : input);
          isList = u.includes(LIST_URL);
          if (isList && init && typeof init.body === 'string') {
            window.__ttsLastListBody = init.body;
          }
        } catch (e) {
          /* ignore */
        }
        const p = origFetch.apply(this, arguments);
        if (isList) {
          try {
            p.then((res) => {
              if (res && res.ok)
                res
                  .clone()
                  .text()
                  .then((text) => {
                    cacheSamples(text);
                    cacheListIds(text);
                  })
                  .catch(() => {});
            }).catch(() => {});
          } catch (e) {
            /* ignore */
          }
        }
        return p;
      };
      wrapped.__ttsListHooked = true;
      window.fetch = wrapped;
    }
  } catch (e) {
    /* ignore */
  }
  // 页面真实用的缓存接口地址（带平台前缀），默认先按 tiktok 猜
  let cacheBase = '/api/platform/tiktok/order/waybill/' + CACHE_URL;

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;

  /** pkgId -> { orderSn, skuCount, qty } */
  const pkgCache = new Map();
  /** pkgId -> 是否样品订单（来自订单列表 tagFieldAndValueMap.tiktokIsSampleOrder） */
  const sampleCache = new Map();

  // 订单列表里带样品标记：tagFieldAndValueMap.tiktokIsSampleOrder === '1'
  function cacheSamples(text) {
    try {
      const j = JSON.parse(text);
      const list = (j && j.packageList) || [];
      const itemMap = window.__ttsOrderItemMap || (window.__ttsOrderItemMap = {});
      for (const p of list) {
        const id = String((p && p.opOrderPackageId) || '');
        if (!id) continue;
        const tag = (p && p.tagFieldAndValueMap) || {};
        sampleCache.set(id, String(tag.tiktokIsSampleOrder || '') === '1');

        // 订单商品明细：给订单列表的「搜索此 SKUID / 产品ID」用
        const raw = p && p.items;
        const items = raw && typeof raw === 'object' ? Object.values(raw) : [];
        itemMap[id] = items
          .map((it) => ({
            productId: String((it && it.platformItemId) || ''),
            skuId: String((it && it.platformSkuId) || ''),
            title: String((it && it.title) || ''),
            skuName: String((it && it.skuSubName) || ''),
            quantity: Number((it && it.quantity) || 0),
            index: Number((it && it.platformOrderItemIndex) || 0),
          }))
          .filter((x) => x.productId || x.skuId)
          .sort((a, b) => a.index - b.index);
      }
    } catch (e) {
      /* ignore */
    }
  }

  // 当前页订单 ID 列表（只由主列表响应更新，样品补查不覆盖）
  function cacheListIds(text) {
    try {
      const j = JSON.parse(text);
      const list = (j && j.packageList) || [];
      window.__ttsLastListIds = list
        .map((p) => String((p && p.opOrderPackageId) || ''))
        .filter(Boolean);
    } catch (e) {
      /* ignore */
    }
  }

  function parseForm(body) {
    const out = {};
    if (!body || typeof body !== 'string') return out;
    for (const part of body.split('&')) {
      if (!part) continue;
      const i = part.indexOf('=');
      const k = decodeURIComponent(i < 0 ? part : part.slice(0, i));
      const v = decodeURIComponent(i < 0 ? '' : part.slice(i + 1));
      out[k] = v;
    }
    return out;
  }

  // ERP 接口偶发抖动会让标记数据缺失（面单看起来就是没标注），失败退避重试一次
  async function fetchOk(url, init) {
    let lastErr = null;
    for (let i = 0; i < 2; i++) {
      try {
        const r = await fetch(url, init);
        if (r.ok) return r;
        lastErr = new Error('HTTP ' + r.status);
      } catch (e) {
        lastErr = e;
      }
      if (i === 0) await new Promise((x) => setTimeout(x, 600));
    }
    throw lastErr || new Error('FETCH_FAILED');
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

  // 妙手给的是 "2026-12-08 12:21:08"，面单上只打到分钟
  function whenOf(s) {
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(s || ''));
    return m ? `${m[1]} ${m[2]}` : '';
  }

  function cachePackages(text) {
    try {
      const j = JSON.parse(text);
      const map = j && j.opOrderPackageIdAndLogisticsTemplateConfigInfoMap;
      if (!map) return;
      for (const [pkgId, info] of Object.entries(map)) {
        const udi = (info && info.userDefinedInfo) || {};
        const items = udi.items || [];
        const common = udi.commonMessage || {};
        const orderSn = common.platformOrderSn || '';
        if (!orderSn) continue;
        const qty =
          Number(udi.totalQuantity) || items.reduce((a, it) => a + (Number(it.itemQuantity) || 0), 0);
        const skuCount = items.length;
        pkgCache.set(String(pkgId), { orderSn, skuCount, qty, when: common.gmtOrderStart || '' });
      }
    } catch (e) {
      /* ignore */
    }
  }

  // 缓存里没有的包裹，自己补查一次（页面有时在别的上下文里请求，缓存拿不到）
  async function ensureCache(ids) {
    const missing = ids.map(String).filter((id) => !pkgCache.has(id));
    if (!missing.length) return;
    try {
      const body = new URLSearchParams();
      missing.forEach((id, i) => body.append(`opOrderPackageIds[${i}]`, id));
      body.append('printDownloadPerformanceLogId', '');
      const r = await fetchOk(cacheBase, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      if (r.ok) cachePackages(await r.text());
    } catch (e) {
      /* ignore */
    }
  }

  function currentTab() {
    const m = /[?&]appPackageTab=([^&]+)/.exec(location.search);
    return m ? decodeURIComponent(m[1]) : 'waitShip';
  }

  // 列表响应没旁听到时，按包裹 ID 补查一次样品标记
  async function ensureSampleCache(ids) {
    let missing = ids.map(String).filter((id) => !sampleCache.has(id));
    if (!missing.length) return;
    const tabs = [...new Set([currentTab(), 'waitShip', 'waitProcess', 'waitReceiverConfirm', 'submitPlatform'])];
    for (const tab of tabs) {
      if (!missing.length) break;
      try {
        const body = new URLSearchParams();
        body.append('pageSize', '100');
        body.append('page', '1');
        body.append('appPackageTab', tab);
        missing.forEach((id, i) => body.append(`opOrderPackageIds[${i}]`, id));
        const r = await fetchOk(LIST_API, {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        });
        if (r.ok) {
          cacheSamples(await r.text());
          missing = missing.filter((id) => !sampleCache.has(id));
        }
      } catch (e) {
        /* try next tab */
      }
    }
  }

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      const u = String(url || '');
      if (u.includes(CACHE_URL)) cacheBase = u;
      this.__tts = {
        method: String(method || 'GET').toUpperCase(),
        url: u,
        headers: {},
        isCache: u.includes(CACHE_URL),
        isPdf: u.includes(PDF_URL),
        isList: u.includes(LIST_URL),
      };
    } catch (e) {
      /* ignore */
    }
    return origOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    try {
      if (this.__tts && this.__tts.isPdf) this.__tts.headers[String(name)] = String(value);
    } catch (e) {
      /* ignore */
    }
    return origSetHeader.call(this, name, value);
  };

  function respond(xhr, status, text) {
    Object.defineProperty(xhr, 'readyState', { configurable: true, get: () => 4 });
    Object.defineProperty(xhr, 'status', { configurable: true, get: () => status });
    Object.defineProperty(xhr, 'statusText', { configurable: true, get: () => (status === 200 ? 'OK' : '') });
    Object.defineProperty(xhr, 'responseText', { configurable: true, get: () => text });
    Object.defineProperty(xhr, 'response', {
      configurable: true,
      get: () => (xhr.responseType === 'json' ? JSON.parse(text) : text),
    });
    Object.defineProperty(xhr, 'getAllResponseHeaders', {
      configurable: true,
      value: () => 'content-type: application/json;charset=UTF-8\r\n',
    });
    Object.defineProperty(xhr, 'getResponseHeader', {
      configurable: true,
      value: (n) => (/content-type/i.test(String(n)) ? 'application/json;charset=UTF-8' : null),
    });
    try {
      xhr.dispatchEvent(new Event('readystatechange'));
      xhr.dispatchEvent(new ProgressEvent('load'));
      xhr.dispatchEvent(new ProgressEvent('loadend'));
    } catch (e) {
      /* ignore */
    }
  }

  function annotate(base64, markers) {
    // MAIN world 没有扩展 API，走 postMessage 找桥接层
    return new Promise((resolve) => {
      const id = 'tts-' + Math.random().toString(36).slice(2);
      const onMsg = (ev) => {
        if (ev.source !== window) return;
        const d = ev.data;
        if (!d || d.__tts !== 'annotate-result' || d.id !== id) return;
        window.removeEventListener('message', onMsg);
        resolve(d.ok && d.pdfBase64 ? d : null);
      };
      window.addEventListener('message', onMsg);
      try {
        window.postMessage({ __tts: 'annotate-request', id, pdfBase64: base64, markers }, '*');
      } catch (e) {
        window.removeEventListener('message', onMsg);
        return resolve(null);
      }
      setTimeout(() => {
        window.removeEventListener('message', onMsg);
        resolve(null);
      }, 20000);
    });
  }

  XMLHttpRequest.prototype.send = function (body) {
    const meta = this.__tts;

    // 只记录列表请求体，供批量脚本复用当前筛选条件；同时旁听样品标记
    if (meta && meta.isList) {
      if (typeof body === 'string') window.__ttsLastListBody = body;
      const xhr = this;
      xhr.addEventListener('readystatechange', () => {
        if (xhr.readyState === 4 && xhr.status === 200 && !xhr.__ttsSampleCached) {
          xhr.__ttsSampleCached = true;
          try {
            cacheSamples(xhr.responseText);
            cacheListIds(xhr.responseText);
          } catch (e) {
            /* ignore */
          }
        }
      });
    }

    // 只旁听：缓存包裹明细，不改变原响应
    if (meta && meta.isCache) {
      const xhr = this;
      xhr.addEventListener('readystatechange', () => {
        if (xhr.readyState === 4 && !xhr.__ttsCached) {
          xhr.__ttsCached = true;
          try {
            cachePackages(xhr.responseText);
          } catch (e) {
            /* ignore */
          }
        }
      });
      return origSend.call(this, body);
    }

    if (!meta || !meta.isPdf) return origSend.call(this, body);

    // 设置里关了「标注面单」→ 原样放行，不碰 PDF
    if (document.documentElement.getAttribute('data-tts-annotate') === '0') {
      return origSend.call(this, body);
    }

    const xhr = this;
    // 按妙手数据算出每页的标记（顺序与打印请求里的包裹一致）
    const params = parseForm(body);
    const ids = [];
    for (const [k, v] of Object.entries(params)) {
      const m = /^opOrderPackageIds\[(\d+)\]$/.exec(k);
      if (m) ids[Number(m[1])] = String(v);
      else if (k === 'opOrderPackageIds') ids[0] = String(v);
    }

    (async () => {
      // 缓存不全时先自己补查包裹明细，避免标不出「多单/多件」
      try {
        await ensureCache(ids);
      } catch (e) {
        /* ignore */
      }
      try {
        await ensureSampleCache(ids);
      } catch (e) {
        /* ignore */
      }

      const markers = ids.map((id) => {
        const info = pkgCache.get(String(id));
        return info ? markerOf(info.skuCount, info.qty, info.when, sampleCache.get(String(id))) : null;
      });

      fetch(meta.url, {
        method: meta.method,
        headers: meta.headers,
        body: body || undefined,
        credentials: 'include',
        cache: 'no-store',
      })
        .then((r) => r.text())
        .then(async (text) => {
          let out = text;
          try {
            const json = JSON.parse(text);
            const b64 = json && json.waybillPdfBase64;
            if (b64) {
              const res = await annotate(b64, markers);
              if (res && res.pdfBase64) {
                json.waybillPdfBase64 = res.pdfBase64;
                out = JSON.stringify(json);
                console.log('[TTS] 面单已标注', res.marked, '/', res.pages, JSON.stringify(markers).slice(0, 200));
              }
            }
          } catch (e) {
            /* 解析失败就用原数据 */
          }
          respond(xhr, 200, out);
        })
        .catch(() => {
          Object.defineProperty(xhr, 'readyState', { configurable: true, writable: true, value: 0 });
          origSend.call(xhr, body);
        });
    })();
  };
})();
