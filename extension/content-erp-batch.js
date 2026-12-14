// 妙手「待处理」页增强：
//   1) 全部申请运单号：按页面当前筛选条件分页取单 → 分批调用批量申请接口（新进的单会补一轮）
//   2) 移入待打单：不直接调接口，而是模拟点击妙手原生的「更多 → 移入待打单」，
//      复用平台自己的确认/校验逻辑；只对用户勾选的订单生效，没勾选时按钮禁用
// 两个按钮只在「待处理」选项卡显示
(() => {
  if (window.__ttsBatchApply) return;
  window.__ttsBatchApply = true;

  const LIST_API = '/api/order/package/render_list/searchOrderPackageList';
  const APPLY_API = '/api/order/package/logistics/batchApplyTrackingNo';
  const APPLY_BATCH = 50;
  const MAX_PAGES = 40;

  const BTN_ID_APPLY = 'tts-apply-all';
  const BTN_ID_MOVE = 'tts-move-wait-ship';

  /* ---------------- 勾选状态 ---------------- */
  /* ---------------- 页面列表筛选条件 ---------------- */
  // 页面每次拉列表都把请求体记下来（content-erp.js 在 document_start 旁听），
  // 批量操作复用同一套筛选条件，避免「用户筛过的列表」和「批量处理的列表」不一致。
  function listBody(tab, page, pageSize) {
    let body;
    const raw = (window.__ttsLastListBody || '').trim();
    if (raw) {
      try {
        body = new URLSearchParams(raw);
      } catch (e) {
        body = null;
      }
    }
    if (!body) {
      body = new URLSearchParams({
        sortField: 'gmtOrderStart',
        sortType: 'desc',
        waitProcessTab: 'all',
        supplierProcessStatus: 'all',
        isLogisticsCompanyGroupMode: '1',
        source: 'orderProcess',
        priceType: 'profit',
      });
    }
    body.set('page', String(page));
    body.set('pageSize', String(pageSize));
    body.set('appPackageTab', tab);
    return body;
  }

  /* ---------------- UI ---------------- */
  function ensureStyle() {
    let s = document.getElementById('tts-batch-style');
    if (!s) {
      s = document.createElement('style');
      s.id = 'tts-batch-style';
      (document.head || document.documentElement).appendChild(s);
    }
    if (s.getAttribute('data-v') === '2') return;
    s.setAttribute('data-v', '2');
    // 主题色跟插件统一用 NOMO 紫
    s.textContent = `
      .tts-btn {
        margin-right: 8px; height: 28px; padding: 0 12px; border-radius: 4px;
        font: 12px -apple-system,"Microsoft YaHei",sans-serif; cursor: pointer;
        border: 1px solid #7c3aed; background: #fff; color: #7c3aed;
        white-space: nowrap; flex: 0 0 auto;
      }
      .tts-btn:hover { background: #f5f3ff; }
      .tts-btn--primary { background: #7c3aed; color: #fff; }
      .tts-btn--primary:hover { background: #8b5cf6; }
      .tts-btn[disabled] { opacity: .55; cursor: not-allowed; }
      .tts-btn[disabled]:hover { background: #fff; }
      .tts-btn--primary[disabled]:hover { background: #7c3aed; }
      .tts-btn.tts-busy { cursor: progress; opacity: .78; }
      .tts-btn.tts-busy:hover { background: #fff; }
      .tts-btn--primary.tts-busy:hover { background: #7c3aed; }
      .tts-spinner {
        display: inline-block; width: 10px; height: 10px; margin-right: 6px;
        vertical-align: -1px; border: 2px solid currentColor; border-top-color: transparent;
        border-radius: 50%; animation: tts-rot .7s linear infinite;
      }
      @keyframes tts-rot { to { transform: rotate(360deg); } }
    `;
  }

  const LABELS = {
    apply: '全部申请运单号',
    move: '移入待打单',
  };

  function setBusy(which, on, label) {
    ensureStyle();
    const btn = document.getElementById(which === 'move' ? BTN_ID_MOVE : BTN_ID_APPLY);
    if (!btn) return;
    btn.disabled = !!on;
    btn.classList.toggle('tts-busy', !!on);
    btn.innerHTML = on
      ? `<span class="tts-spinner"></span>${label || '处理中…'}`
      : LABELS[which];
  }

  // 当前是否停留在「待处理」选项卡
  function isWaitProcessTab() {
    const active = document.querySelector(
      '.app-package-tab-group .jx-radio-button.is-active, .app-package-tab-group .pro-radio.is-active'
    );
    const text = active ? (active.innerText || '').replace(/\s+/g, '') : '';
    if (text) return text.startsWith('待处理');
    const m = /appPackageTab=([^&]+)/.exec(location.search);
    return (m ? m[1] : 'waitProcess') === 'waitProcess';
  }

  /* ---------------- 轻提示 ---------------- */
  let box = null;
  let hideTimer = null;
  function toast(msg, sticky = false) {
    if (!box) {
      box = document.createElement('div');
      box.style.cssText =
        'position:fixed;right:16px;bottom:16px;z-index:2147483000;background:#1f1f1f;color:#fff;' +
        'font:12px/1.6 -apple-system,"Microsoft YaHei",sans-serif;padding:10px 14px;border-radius:8px;' +
        'max-width:340px;white-space:pre-wrap;box-shadow:0 4px 16px rgba(0,0,0,.25);display:none;' +
        'transition:opacity .2s ease';
      document.body.appendChild(box);
    }
    if (hideTimer) clearTimeout(hideTimer);
    box.textContent = msg;
    box.style.display = msg ? 'block' : 'none';
    box.style.opacity = '1';
    if (msg && !sticky) {
      hideTimer = setTimeout(() => {
        box.style.opacity = '0';
        setTimeout(() => {
          if (box) box.style.display = 'none';
        }, 220);
      }, 6000);
    }
  }

  /* ---------------- 列表与接口 ---------------- */
  async function fetchPage(tab, page, pageSize) {
    const body = listBody(tab, page, pageSize);
    const r = await fetch(LIST_API, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    return r.json();
  }

  // 收集当前选项卡所有包裹 id，同时建立「平台订单号 → 包裹 id」映射
  async function collectAll(tab, onProgress) {
    const ids = [];
    const snMap = {};
    let total = null;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const j = await fetchPage(tab, page, 500);
      if (!j || j.result !== 'success') throw new Error('列表读取失败');
      if (total === null) total = Number(j.total) || 0;
      const list = j.packageList || [];
      for (const p of list) {
        if (!p.opOrderPackageId) continue;
        ids.push(String(p.opOrderPackageId));
        const sn = p.orderInfo && p.orderInfo.platformOrderSn;
        if (sn) snMap[String(sn)] = String(p.opOrderPackageId);
      }
      if (onProgress) onProgress(ids.length, total);
      if (!list.length || ids.length >= total) break;
    }
    return { ids: [...new Set(ids)], snMap, total: total || ids.length };
  }

  async function postForm(url, body) {
    const r = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const text = await r.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      return { result: 'unknown', raw: text.slice(0, 200) };
    }
  }

  function idsBody(ids) {
    const body = new URLSearchParams();
    ids.forEach((id, i) => body.append(`opOrderPackageIds[${i}]`, id));
    return body;
  }

  const applyBatch = (ids) => postForm(APPLY_API, idsBody(ids));

  function refreshList() {
    setTimeout(() => {
      const btn = [...document.querySelectorAll('button, .jx-button')].find(
        (e) => (e.innerText || '').trim() === '搜索'
      );
      if (btn) btn.click();
      else location.reload();
    }, 1200);
  }

  /* ---------------- 全部申请运单号 ---------------- */
  async function runApplyAll() {
    setBusy('apply', true, '读取订单…');
    try {
      toast('正在读取订单…', true);
      const attempted = new Set();
      let ok = 0;
      let fail = 0;
      const errors = [];
      let lastTotal = 0;

      // 最多 3 轮：处理过程中新进的订单会再补上
      for (let pass = 0; pass < 3; pass++) {
        const { ids, total } = await collectAll('waitProcess', (n, t) => {
          toast(`读取订单：${n}/${t || '?'}`, true);
          setBusy('apply', true, `读取 ${n}/${t || '?'}`);
        });
        lastTotal = total;
        const fresh = ids.filter((id) => !attempted.has(id));
        if (!fresh.length) {
          if (pass === 0) toast('当前列表没有待处理订单');
          break;
        }

        for (let i = 0; i < fresh.length; i += APPLY_BATCH) {
          const chunk = fresh.slice(i, i + APPLY_BATCH);
          chunk.forEach((id) => attempted.add(id));
          const done = Math.min(i + chunk.length, fresh.length);
          toast(`申请运单号：${done}/${fresh.length}`, true);
          setBusy('apply', true, `申请 ${done}/${fresh.length}`);
          const j = await applyBatch(chunk);
          if (j && (j.result === 'success' || j.code === 0)) ok += chunk.length;
          else {
            fail += chunk.length;
            errors.push((j && (j.message || j.msg || j.result)) || '失败');
          }
        }
      }

      setBusy('apply', false);
      toast(
        `完成：成功 ${ok} 单${fail ? `，失败 ${fail} 单（${errors.slice(0, 3).join('；')}）` : ''}` +
          `\n当前待处理共 ${lastTotal} 单，未成功的可再点一次`,
        false
      );
      refreshList();
    } catch (e) {
      setBusy('apply', false);
      toast('出错：' + (e.message || e));
    }
  }

  /* ---------------- 移入待打单（直接点击原生按钮） ---------------- */
  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return (
      r.width > 1 &&
      r.height > 1 &&
      cs.display !== 'none' &&
      cs.visibility !== 'hidden' &&
      cs.opacity !== '0'
    );
  }

  function normText(s) {
    return String(s || '').replace(/\s+/g, '').trim();
  }

  function textOf(el) {
    return normText(el ? el.textContent || el.innerText || '' : '');
  }

  function boxArea(el) {
    const r = el.getBoundingClientRect();
    return r.width * r.height;
  }

  function realClick(el) {
    if (!el) return;
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  // 妙手的「更多」菜单项一直在 DOM 里，只是被隐藏；直接找到并 click，
  // 不打开「更多」下拉，避免菜单闪出来。
  function findNativeMoveItem() {
    const containers = [...document.querySelectorAll('div,ul,section,aside')]
      .filter((el) => {
        const t = textOf(el);
        return t.includes('常用置顶') && t.includes('移入待打单') && t.includes('批量处理');
      })
      .sort((a, b) => textOf(a).length - textOf(b).length);

    for (const root of containers) {
      const items = [...root.querySelectorAll('*')]
        .filter((el) => !el.closest('#' + BTN_ID_MOVE) && !el.closest('#' + BTN_ID_APPLY))
        .filter((el) => textOf(el) === '移入待打单')
        .sort((a, b) => textOf(a).length - textOf(b).length || boxArea(a) - boxArea(b));
      if (items.length) return items[0];
    }

    // 兜底：精确文本，排除每行自己的「移入待打单」操作；优先取隐藏的批量菜单项
    const all = [...document.querySelectorAll('button,a,li,div,span')]
      .filter((el) => !el.closest('#' + BTN_ID_MOVE) && !el.closest('#' + BTN_ID_APPLY))
      .filter((el) => textOf(el) === '移入待打单')
      .filter((el) => {
        const parent = textOf(el.parentElement);
        return !parent.includes('提交代打包') && !parent.includes('详情');
      })
      .sort((a, b) => boxArea(a) - boxArea(b));
    const hidden = all.filter((el) => !isVisible(el));
    return hidden[0] || all[0] || null;
  }

  async function runMoveToWaitShip() {
    setBusy('move', true, '查找按钮…');
    try {
      const item = findNativeMoveItem();
      if (!item) {
        toast('没有找到妙手原生的「移入待打单」按钮，请刷新页面后重试');
        return;
      }
      realClick(item);
      toast('已触发妙手原生的「移入待打单」');
    } catch (e) {
      toast('触发「移入待打单」失败：' + (e.message || e));
    } finally {
      setTimeout(() => setBusy('move', false), 800);
    }
  }

  /* ---------------- 选中订单 SKU 统计 ---------------- */
  function selectedRows() {
    return [...document.querySelectorAll('.package-virtual-table__row')].filter((row) => {
      const cb = row.querySelector('input[type="checkbox"]');
      return !!(cb && cb.checked);
    });
  }

  function parseDomItem(row) {
    const text = row && row.innerText ? row.innerText : '';
    const skus = [
      ...new Set(
        [...text.matchAll(/SKU\s*ID[:：]\s*([0-9A-Za-z_-]+)/gi)].map((m) => m[1])
      ),
    ];
    let qty = 0;
    const multi = /多件\s*[*×xX]\s*(\d+)/.exec(text);
    if (multi) qty = Number(multi[1]) || 0;
    if (!qty) {
      const qs = [...text.matchAll(/[×xX]\s*(\d+)/g)]
        .map((m) => Number(m[1]))
        .filter((n) => n > 0);
      if (qs.length) qty = Math.max(...qs);
    }
    if (!qty && skus.length) qty = 1;
    return { skus, qty };
  }

  function rowItemInfo(row) {
    const id = String(row && row.id ? row.id : '');
    const items = (window.__ttsOrderItemMap && window.__ttsOrderItemMap[id]) || [];
    const dom = parseDomItem(row);
    const mapQty = items.reduce((a, it) => a + (Number(it.quantity) || 0), 0);
    const mapSkus = [...new Set(items.map((it) => String(it.skuId || '')).filter(Boolean))];
    return {
      skus: dom.skus.length ? dom.skus : mapSkus,
      qty: mapQty > 0 ? mapQty : dom.qty,
    };
  }

  function rowById(id) {
    for (const row of document.querySelectorAll('.package-virtual-table__row')) {
      if (String(row.id || '') === String(id)) return row;
    }
    return null;
  }

  function itemInfoForId(id) {
    const row = rowById(id);
    if (row) return rowItemInfo(row);
    const items = (window.__ttsOrderItemMap && window.__ttsOrderItemMap[String(id)]) || [];
    return {
      skus: [...new Set(items.map((it) => String(it.skuId || '')).filter(Boolean))],
      qty: items.reduce((a, it) => a + (Number(it.quantity) || 0), 0),
    };
  }

  function findSelectedCountEl() {
    const re = /^已选\s*\d+\s*[/／]\s*\d+\s*条/;
    const els = [...document.querySelectorAll('div,span,p')]
      .filter((el) => el.id !== 'nomo-sku-stats-line')
      .filter((el) => {
        if (el.dataset && el.dataset.nomoSelected === '1') return true;
        const t = (el.innerText || '').trim();
        return re.test(t) && t.length < 80;
      })
      .sort((a, b) => (a.innerText || '').length - (b.innerText || '').length);
    const el = els[0] || null;
    if (el) el.dataset.nomoSelected = '1';
    return el;
  }

  function nativeSelection() {
    const el = findSelectedCountEl();
    const text = el ? el.innerText || '' : '';
    const m = /已选\s*(\d+)\s*[/／]\s*(\d+)\s*条/.exec(text);
    return {
      el,
      selected: m ? Number(m[1]) : 0,
      total: m ? Number(m[2]) : 0,
    };
  }

  function selectionStats(native) {
    const domRows = selectedRows();
    let infos = [];

    // 全选时 DOM 可能只渲染了可视行；用当前页订单 ID 列表补齐
    if (native.selected > 0 && native.selected >= native.total && native.total > 0) {
      const ids =
        Array.isArray(window.__ttsLastListIds) && window.__ttsLastListIds.length
          ? window.__ttsLastListIds
          : window.__ttsOrderItemMap
            ? Object.keys(window.__ttsOrderItemMap)
            : [];
      infos = ids.map(itemInfoForId).filter((info) => info.skus.length || info.qty);
    }

    if (!infos.length) {
      infos = domRows.map(rowItemInfo).filter((info) => info.skus.length || info.qty);
    }

    const sets = infos.map((info) => info.skus).filter((set) => set.length);
    const multiSku = sets.filter((set) => set.length > 1).length;
    const multiItem = infos.filter((info) => Number(info.qty) > 1).length;

    const keys = sets.map((set) => [...set].sort().join(','));
    const counts = new Map();
    for (const key of keys) counts.set(key, (counts.get(key) || 0) + 1);
    let modeKey = '';
    let modeCount = 0;
    for (const [key, count] of counts) {
      if (count > modeCount) {
        modeKey = key;
        modeCount = count;
      }
    }
    const diff = keys.filter((key) => key !== modeKey).length;

    return {
      selected: native.selected || domRows.length,
      total: native.total || domRows.length,
      multiItem,
      multiSku,
      diff,
    };
  }

  function updateSelectionStats() {
    if (!/^\/order\/package/.test(location.pathname)) {
      const oldLine = document.getElementById('nomo-sku-stats-line');
      const oldSpan = document.getElementById('nomo-sku-stats');
      if (oldLine) oldLine.remove();
      if (oldSpan) oldSpan.remove();
      return;
    }

    // 之前放在批量栏下面的那一行不再使用
    const oldLine = document.getElementById('nomo-sku-stats-line');
    if (oldLine) oldLine.remove();

    const native = nativeSelection();
    let span = document.getElementById('nomo-sku-stats');
    if (!native.el || !native.selected) {
      if (span) span.remove();
      return;
    }

    const stats = selectionStats(native);
    const parts = [];
    if (stats.multiItem > 0) parts.push(`${stats.multiItem} 条多件`);
    if (stats.multiSku > 0) parts.push(`${stats.multiSku} 条多 SKU`);
    if (stats.diff > 0) parts.push(`${stats.diff} 条 SKU 不同`);
    const suffix = parts.join('；');

    if (!suffix) {
      if (span) span.remove();
      return;
    }

    if (!span || span.parentElement !== native.el) {
      if (span) span.remove();
      span = document.createElement('span');
      span.id = 'nomo-sku-stats';
      native.el.appendChild(span);
    }
    span.textContent = `；${suffix}`;
    span.style.cssText = 'color:#7c3aed;font-weight:700;';
  }

  let statsTimer = null;
  const scheduleStats = () => {
    if (statsTimer) return;
    statsTimer = setTimeout(() => {
      statsTimer = null;
      updateSelectionStats();
    }, 120);
  };
  document.addEventListener('change', scheduleStats, true);
  document.addEventListener('click', scheduleStats, true);

  /* ---------------- 按钮注入 ---------------- */
  function makeBtn(id, label, primary, onClick) {
    const btn = document.createElement('button');
    btn.id = id;
    btn.textContent = label;
    btn.className = 'tts-btn' + (primary ? ' tts-btn--primary' : '');
    btn.addEventListener('click', onClick);
    return btn;
  }

  function removeButtons() {
    for (const id of [BTN_ID_APPLY, BTN_ID_MOVE]) {
      const el = document.getElementById(id);
      if (el) el.remove();
    }
  }

  function featureOn(name) {
    return document.documentElement.getAttribute(name) !== '0';
  }

  function inject() {
    if (!/^\/order\/package\//.test(location.pathname)) {
      removeButtons();
      return;
    }
    // 只在「待处理」选项卡显示
    if (!isWaitProcessTab()) {
      removeButtons();
      return;
    }

    // 设置页里的两个开关
    const wantApply = featureOn('data-tts-apply-all');
    const wantMove = featureOn('data-tts-move-btn');

    let apply = document.getElementById(BTN_ID_APPLY);
    let move = document.getElementById(BTN_ID_MOVE);
    if (!wantApply && apply) {
      apply.remove();
      apply = null;
    }
    if (!wantMove && move) {
      move.remove();
      move = null;
    }
    if (!wantApply && !wantMove) return;

    const bar = document.querySelector('.sticky-operate-box .batch-operations');
    if (!bar || !bar.parentElement) return;

    ensureStyle();
    if (wantApply && !apply) apply = makeBtn(BTN_ID_APPLY, LABELS.apply, true, runApplyAll);
    if (wantMove && !move) move = makeBtn(BTN_ID_MOVE, LABELS.move, false, runMoveToWaitShip);

    // 放进妙手自己的操作栏里（在「申请运单号」前面），保持同一行
    if (apply && move) {
      if (apply.parentElement !== bar || apply.nextElementSibling !== move) {
        bar.insertBefore(apply, bar.firstChild);
        bar.insertBefore(move, apply.nextSibling);
      }
    } else {
      const only = apply || move;
      if (only && (only.parentElement !== bar || only !== bar.firstElementChild)) {
        bar.insertBefore(only, bar.firstChild);
      }
    }
  }

  setInterval(() => {
    inject();
    updateSelectionStats();
  }, 1500);
  inject();
  updateSelectionStats();
})();
