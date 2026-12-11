// 妙手「待处理」页增强：
//   1) 全部申请运单号：按页面当前筛选条件分页取单 → 分批调用批量申请接口（新进的单会补一轮）
//   2) 移入待打单：只处理**用户勾选的**订单；没勾选时按钮禁用，绝不默默移全部
// 两个按钮只在「待处理」选项卡显示，操作的是页面原有的列表数据与接口
(() => {
  if (window.__ttsBatchApply) return;
  window.__ttsBatchApply = true;

  const LIST_API = '/api/order/package/render_list/searchOrderPackageList';
  const APPLY_API = '/api/order/package/logistics/batchApplyTrackingNo';
  const MOVE_API = '/api/order/package/moveOpOrderPackagesToWaitShip';
  const APPLY_BATCH = 50;
  const MOVE_BATCH = 10; // 超过 10 单妙手会转异步任务，这里主动分批规避
  const MAX_PAGES = 40;

  const BTN_ID_APPLY = 'tts-apply-all';
  const BTN_ID_MOVE = 'tts-move-wait-ship';

  /* ---------------- 勾选状态 ---------------- */
  // 以页面 DOM 为准：妙手的「全选 / 反选」是直接改 checkbox，不派发 change 事件，
  // 只有读 DOM 才能拿到真实勾选；之前用内存记忆每 3 秒回点，会把用户的反选顶回去，
  // 也导致「移入待打单 (N)」里的 N 和页面「已选 X 条」对不上。
  const sel = new Map(); // opOrderPackageId -> platformOrderSn（当前已勾选）
  let operating = false;
  let lastRowKey = '';

  function renderedRows() {
    return [...document.querySelectorAll('.package-virtual-table__row')];
  }

  function isChecked(row) {
    const cb = row.querySelector('input[type="checkbox"]');
    return !!(cb && cb.checked);
  }

  function clearSelection() {
    if (!sel.size) return;
    sel.clear();
    lastRowKey = '';
    updateLabels();
  }

  function rowOf(el) {
    return el && el.closest ? el.closest('.package-virtual-table__row') : null;
  }

  function rowInfo(row) {
    if (!row || !row.id) return null;
    const snEl = row.querySelector('.platform-order-sn');
    return { id: String(row.id), sn: ((snEl && snEl.textContent) || '').trim() };
  }

  // 用当前渲染出来的行重建勾选（页面全选/反选/手动勾选都走这里）
  function rebuildSelection() {
    if (operating) return;
    const rows = renderedRows();
    if (!rows.length) return;
    sel.clear();
    for (const row of rows) {
      if (!isChecked(row)) continue;
      const info = rowInfo(row);
      if (info) sel.set(info.id, info.sn);
    }
    updateLabels();
  }

  function syncSelection() {
    if (operating || !isWaitProcessTab()) return;
    const rows = renderedRows();
    if (!rows.length) {
      if (sel.size) {
        sel.clear();
        lastRowKey = '';
        updateLabels();
      }
      return;
    }
    const key = rows.map((r) => String(r.id || '')).filter(Boolean).join(',');
    if (key !== lastRowKey) {
      lastRowKey = key;
      // 列表重新渲染（定时刷新/翻页）：把用户之前勾过的恢复回来
      for (const row of rows) {
        const id = String(row.id || '');
        if (!id || !sel.has(id) || isChecked(row)) continue;
        const label = row.querySelector('.jx-checkbox');
        const cb = row.querySelector('input[type="checkbox"]');
        (label || cb)?.click?.();
      }
      setTimeout(rebuildSelection, 260);
      return;
    }
    rebuildSelection();
  }

  document.addEventListener(
    'change',
    (e) => {
      const t = e.target;
      if (!t || t.tagName !== 'INPUT' || t.type !== 'checkbox') return;
      if (!t.closest || !t.closest('.package-virtual-table')) return;
      // 表头全选是 Vue 批量改行，稍等一拍再按 DOM 重算
      setTimeout(rebuildSelection, 60);
      setTimeout(rebuildSelection, 400);
    },
    true
  );

  // 页面底部的「全选 / 反选」按钮：改完立刻按 DOM 重算，不做任何回点
  document.addEventListener(
    'click',
    (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (btn && /^(全选|反选)$/.test(String(btn.innerText || '').trim())) {
        setTimeout(() => {
          lastRowKey = '';
          syncSelection();
          rebuildSelection();
        }, 180);
      }
    },
    true
  );

  // 换页签/翻页 → 之前的勾选不再成立（和妙手自己的行为一致）
  // 注意：搜索/刷新不清空 —— 妙手列表会自己刷新，勾选必须跟着用户走
  document.addEventListener(
    'click',
    (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('.app-package-tab-group label') || t.closest('.pro-pagination') || t.closest('.jx-pagination')) {
        clearSelection();
      }
    },
    true
  );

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

  function moveLabel() {
    return sel.size ? `${LABELS.move} (${sel.size})` : LABELS.move;
  }

  // 移入待打单：没勾选就禁用，勾了就只处理勾选的
  function refreshMoveState() {
    const move = document.getElementById(BTN_ID_MOVE);
    if (!move || operating) return;
    const n = sel.size;
    const label = moveLabel();
    if (move.textContent !== label) move.textContent = label;
    move.disabled = n === 0;
    const tip = n ? `只移入勾选的 ${n} 单` : '请先在列表中勾选要移入的订单';
    if (move.title !== tip) move.title = tip;
  }

  function updateLabels() {
    refreshMoveState();
  }

  function setBusy(which, on, label) {
    ensureStyle();
    const btn = document.getElementById(which === 'move' ? BTN_ID_MOVE : BTN_ID_APPLY);
    if (!btn) return;
    btn.disabled = !!on;
    btn.classList.toggle('tts-busy', !!on);
    btn.innerHTML = on
      ? `<span class="tts-spinner"></span>${label || '处理中…'}`
      : which === 'move'
        ? moveLabel()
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
  const moveBatch = (ids) => postForm(MOVE_API, idsBody(ids));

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
    operating = true;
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

      operating = false;
      setBusy('apply', false);
      refreshMoveState();
      toast(
        `完成：成功 ${ok} 单${fail ? `，失败 ${fail} 单（${errors.slice(0, 3).join('；')}）` : ''}` +
          `\n当前待处理共 ${lastTotal} 单，未成功的可再点一次`,
        false
      );
      refreshList();
    } catch (e) {
      operating = false;
      setBusy('apply', false);
      toast('出错：' + (e.message || e));
    }
  }

  /* ---------------- 移入待打单（只认勾选） ---------------- */
  async function runMoveToWaitShip() {
    // 点之前按 DOM 重算一次，确保刚勾的（含页面全选/反选）都在
    rebuildSelection();
    const picked = new Map(sel);
    if (!picked.size) {
      refreshMoveState();
      return toast('请先勾选要移入待打单的订单');
    }

    operating = true;
    setBusy('move', true, '核对勾选…');
    try {
      const rows = [...document.querySelectorAll('.package-virtual-table__row')];
      const domIds = new Set(rows.map((r) => String(r.id)).filter(Boolean));
      let targets = [...picked.keys()];
      let note = '';

      // 勾选的单不在当前渲染行里（翻过页/列表刷新过）→ 跟接口核对一次，只移仍然存在的
      const offscreen = targets.filter((id) => !domIds.has(id));
      if (offscreen.length) {
        toast(`核对 ${offscreen.length} 单是否还在列表…`, true);
        const { ids } = await collectAll('waitProcess');
        const alive = new Set(ids);
        const dead = offscreen.filter((id) => !alive.has(id));
        if (dead.length) {
          note = `，跳过 ${dead.length} 单（已不在待处理）`;
          dead.forEach((id) => sel.delete(id));
          targets = targets.filter((id) => !dead.includes(id));
        }
      }
      if (!targets.length) {
        operating = false;
        setBusy('move', false);
        refreshMoveState();
        return toast('勾选的订单都已不在待处理，请刷新后重新勾选');
      }

      let ok = 0;
      let fail = 0;
      const errors = [];
      for (let i = 0; i < targets.length; i += MOVE_BATCH) {
        const chunk = targets.slice(i, i + MOVE_BATCH);
        const done = Math.min(i + chunk.length, targets.length);
        toast(`移入待打单：${done}/${targets.length}`, true);
        setBusy('move', true, `移入 ${done}/${targets.length}`);
        const j = await moveBatch(chunk);
        if (j && (j.result === 'success' || j.code === 0)) ok += chunk.length;
        else {
          fail += chunk.length;
          errors.push((j && (j.message || j.msg || j.result)) || '失败');
        }
      }

      operating = false;
      setBusy('move', false);
      // 移入成功的单已经不在待处理，清掉勾选记忆
      sel.clear();
      refreshMoveState();
      toast(
        `完成：${ok} 单已移入待打单${note}${fail ? `，失败 ${fail} 单（${errors.slice(0, 3).join('；')}）` : ''}`,
        false
      );
      refreshList();
    } catch (e) {
      operating = false;
      setBusy('move', false);
      refreshMoveState();
      toast('出错：' + (e.message || e));
    }
  }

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
    if (wantMove && !move) move = makeBtn(BTN_ID_MOVE, moveLabel(), false, runMoveToWaitShip);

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
    refreshMoveState();
  }

  setInterval(() => {
    inject();
    // 勾选状态跟着页面 DOM 走；只有列表重新渲染时才把记忆里的勾选恢复回来
    syncSelection();
  }, 1500);
  inject();
})();
