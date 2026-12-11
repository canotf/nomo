// 商品折扣任务助手（卖家后台 missions 页，ISOLATED world）
// 在「商品折扣N个」卡片旁加按钮 → 遮罩层选商品 → 通知 MAIN world 执行创建/终止
(() => {
  if (window.__ttsDiscountUI) return;
  window.__ttsDiscountUI = true;

  const MAX_TARGET = 50;

  let currentRunning = false;
  let overlay = null;
  let pendingCandidates = null;

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => {
          resolve(r || { ok: false, error: (chrome.runtime.lastError || {}).message || 'NO_RESPONSE' });
        });
      } catch (e) {
        resolve({ ok: false, error: String((e && e.message) || e) });
      }
    });
  }

  /* ---------------- 商品折扣活动窗口 ---------------- */
  // 任务只统计「活动时间与任务窗口有交集」的折扣，所以窗口必须落在任务期内。
  // 用 1 小时后 / 10 分钟长，折扣 1%，不会影响当前售价。
  function campaignWindow(task) {
    const now = Math.floor(Date.now() / 1000);
    const taskEnd = Number(task && task.end) || 0;
    let start = now + 3600;
    let end = start + 600;
    if (taskEnd > now + 120 && end > taskEnd - 60) {
      end = taskEnd - 60;
      start = Math.max(now + 60, end - 600);
    }
    if (end - start < 120) return null;
    return { start, end };
  }

  /* ---------------- 样式 ---------------- */
  function ensureStyle() {
    if (document.getElementById('tts-dj-style')) return;
    const st = document.createElement('style');
    st.id = 'tts-dj-style';
    st.textContent = `
.tts-dj-mask{position:fixed;inset:0;z-index:2147483000;background:rgba(15,17,21,.55);display:flex;align-items:center;justify-content:center;padding:24px;font:13px/1.5 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#1f2328;}
.tts-dj-mask *{box-sizing:border-box;}
.tts-dj-panel{width:680px;max-width:100%;max-height:88vh;background:#fff;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.3);display:flex;flex-direction:column;overflow:hidden;}
.tts-dj-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #eef0f3;}
.tts-dj-head b{font-size:15px;}
.tts-dj-x{border:0;background:transparent;font-size:20px;line-height:1;color:#8b93a7;cursor:pointer;padding:0 2px;}
.tts-dj-x:hover{color:#1f2328;}
.tts-dj-body{padding:14px 18px;overflow:auto;}
.tts-dj-note{color:#4b5563;margin-bottom:6px;}
.tts-dj-note b{color:#1f2328;}
.tts-dj-warn{margin:8px 0 12px;padding:8px 10px;border-radius:8px;background:#fff7e6;color:#ad6800;border:1px solid #ffe0a3;font-size:12px;}
.tts-dj-warn.strong{background:#f5f3ff;border-color:#ddd6fe;color:#cf1322;font-weight:600;}
.tts-dj-toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:8px 0 10px;border-bottom:1px solid #eef0f3;}
.tts-dj-toolbar label{display:inline-flex;align-items:center;gap:6px;color:#4b5563;}
.tts-dj-pickhint{color:#8b93a7;}
.tts-dj-toolbar input[type=radio]{width:15px;height:15px;margin:0;flex:none;accent-color:#7c3aed;}
.tts-dj-toolbar input[type=number]{width:64px;text-align:center;border:1px solid #d9dee7;border-radius:6px;padding:3px 6px;font-size:13px;font-family:inherit;}
.tts-dj-count{margin-left:auto;color:#8b93a7;}
.tts-dj-list{max-height:44vh;overflow:auto;margin-top:4px;}
.tts-dj-item{display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid #f2f4f7;cursor:pointer;border-radius:6px;}
.tts-dj-item:hover{background:#fafbfc;}
.tts-dj-item.sel{background:#fff5f6;}
.tts-dj-item input{width:15px;height:15px;margin:0;flex:none;accent-color:#7c3aed;}
.tts-dj-item img{width:42px;height:42px;border-radius:6px;object-fit:cover;background:#f2f4f7;flex:none;}
.tts-dj-skel{display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid #f2f4f7;}
.tts-dj-skel i{display:block;background:linear-gradient(90deg,#f0f2f5 25%,#e6e9ee 37%,#f0f2f5 63%);background-size:400% 100%;animation:tts-dj-shimmer 1.2s ease infinite;border-radius:6px;}
.tts-dj-skel-lines{flex:1;display:flex;flex-direction:column;gap:8px;}
@keyframes tts-dj-shimmer{0%{background-position:100% 50%}100%{background-position:0 50%}}
.tts-dj-name{flex:1;min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:13px;line-height:1.35;}
.tts-dj-price{flex:none;color:#cf1322;font-weight:600;font-size:13px;}
.tts-dj-empty{padding:28px 10px;text-align:center;color:#8b93a7;line-height:1.7;}
.tts-dj-empty b{display:block;color:#cf1322;margin-bottom:6px;font-size:14px;}
.tts-dj-foot{display:flex;align-items:center;gap:10px;padding:12px 18px;border-top:1px solid #eef0f3;background:#fafbfc;}
.tts-dj-msg{margin-right:auto;font-size:12px;color:#8b93a7;}
.tts-dj-msg[data-type=warn]{color:#ad6800;}
.tts-dj-msg[data-type=err]{color:#cf1322;}
.tts-dj-msg[data-type=ok]{color:#08979c;}
.tts-dj-foot button{border-radius:8px;padding:7px 16px;font-size:13px;font-family:inherit;cursor:pointer;border:1px solid #d9dee7;background:#fff;color:#1f2328;}
.tts-dj-foot button:disabled{opacity:.45;cursor:default;}
.tts-dj-start{background:#7c3aed !important;border-color:#7c3aed !important;color:#fff !important;font-weight:600;}
.tts-dj-stop{background:#cf1322 !important;border-color:#cf1322 !important;color:#fff !important;}
.tts-dj-progress{margin:6px 0 12px;}
.tts-dj-bar{height:8px;background:#eef0f3;border-radius:999px;overflow:hidden;}
.tts-dj-bar i{display:block;height:100%;width:0;background:#7c3aed;border-radius:999px;transition:width .25s;}
.tts-dj-ptext{display:flex;justify-content:space-between;margin-top:6px;color:#4b5563;}
.tts-dj-ptext b{color:#1f2328;font-size:15px;}
.tts-dj-log{margin-top:8px;max-height:26vh;overflow:auto;background:#fafbfc;border:1px solid #eef0f3;border-radius:8px;padding:8px 10px;font-family:Consolas,monospace;font-size:12px;line-height:1.6;color:#6b7280;white-space:pre-wrap;}
.tts-dj-open{margin-left:8px;border:1px solid #7c3aed;background:#7c3aed;color:#fff;border-radius:6px;padding:1px 8px;font-size:12px;line-height:18px;cursor:pointer;font-family:inherit;flex:none;}
.tts-dj-open:hover{filter:brightness(1.05);}
`;
    document.documentElement.appendChild(st);
  }

  /* ---------------- 遮罩层 ---------------- */
  function el(tag, cls, html) {
    const d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }

  function fmtLeft(n) {
    return `还差 <b>${n}</b> 个`;
  }

  function openOverlay() {
    if (overlay) {
      overlay.mask.style.display = 'flex';
      // 重新打开时刷新任务进度和商品（运行中不打断）
      if (!overlay.ctx.running && overlay.reload) overlay.reload();
      return;
    }
    ensureStyle();

    const ctx = {
      sellerId: '',
      task: null,
      win: null,
      products: [],
      selectedId: '',
      running: false,
      state: null,
    };

    const mask = el('div', 'tts-dj-mask');
    const panel = el('div', 'tts-dj-panel');
    const head = el('div', 'tts-dj-head', '<b>商品折扣助手</b>');
    const x = el('button', 'tts-dj-x', '×');
    x.type = 'button';
    head.append(x);

    const body = el('div', 'tts-dj-body');
    const setup = el('div', 'tts-dj-setup');
    const note = el('div', 'tts-dj-note', '正在读取任务进度…');
    const warn = el('div', 'tts-dj-warn', '任务开始后请勿关闭或刷新此页面，关闭页面会退出任务。');
    const toolbar = el('div', 'tts-dj-toolbar');
    const pickHint = el('span', 'tts-dj-pickhint', '选择一个商品（单选）');
    const countEl = el('span', 'tts-dj-count', '未选择商品');
    const targetLabel = el('label', '', `创建数量 <input type="number" class="tts-dj-target" min="1" max="${MAX_TARGET}" value="1">`);
    toolbar.append(pickHint, countEl, targetLabel);
    const listEl = el('div', 'tts-dj-list');
    setup.append(note, warn, toolbar, listEl);

    const runView = el('div', 'tts-dj-run');
    runView.style.display = 'none';
    const runWarn = el('div', 'tts-dj-warn strong', '任务运行中：请勿关闭或刷新此页面，关闭页面会退出任务。');
    const progress = el('div', 'tts-dj-progress');
    const bar = el('div', 'tts-dj-bar', '<i></i>');
    const ptext = el('div', 'tts-dj-ptext');
    progress.append(bar, ptext);
    const logEl = el('div', 'tts-dj-log');
    runView.append(runWarn, progress, logEl);

    body.append(setup, runView);

    const foot = el('div', 'tts-dj-foot');
    const msg = el('span', 'tts-dj-msg');
    const cancel = el('button', 'tts-dj-cancel', '取消');
    cancel.type = 'button';
    const startBtn = el('button', 'tts-dj-start', '开始创建');
    startBtn.type = 'button';
    startBtn.disabled = true;
    const stopBtn = el('button', 'tts-dj-stop', '停止任务');
    stopBtn.type = 'button';
    stopBtn.style.display = 'none';
    foot.append(msg, cancel, startBtn, stopBtn);

    panel.append(head, body, foot);
    mask.append(panel);
    document.documentElement.appendChild(mask);

    const q = (sel) => mask.querySelector(sel);
    const targetInput = q('.tts-dj-target');
    overlay = { mask, ctx, msg, startBtn, stopBtn, cancel, setup, runView, bar, ptext, logEl, note, targetInput, listEl };

    function setMsg(text, type) {
      msg.textContent = text || '';
      if (type) msg.dataset.type = type;
      else delete msg.dataset.type;
    }

    function updateSelection() {
      countEl.textContent = ctx.selectedId ? '已选 1 个' : '未选择商品';
      startBtn.disabled = ctx.running || !ctx.win || !ctx.selectedId || !ctx.products.length;
    }

    function renderSkeleton() {
      listEl.textContent = '';
      countEl.textContent = '正在加载…';
      for (let i = 0; i < 6; i++) {
        const row = el('div', 'tts-dj-skel');
        const img = el('i');
        img.style.cssText = 'width:42px;height:42px;border-radius:6px;flex:none';
        const lines = el('div', 'tts-dj-skel-lines');
        const l1 = el('i');
        l1.style.cssText = 'height:12px;width:72%';
        const l2 = el('i');
        l2.style.cssText = 'height:12px;width:38%';
        lines.append(l1, l2);
        row.append(img, lines);
        listEl.append(row);
      }
    }

    function renderList() {
      listEl.textContent = '';
      if (!ctx.products.length) {
        listEl.append(
          el(
            'div',
            'tts-dj-empty',
            ctx.candidatesError
              ? '<b>读取商品失败</b>请刷新页面后重试。<br>如果一直失败，请确认卖家后台已登录。'
              : '<b>没有符合条件的商品</b>只有没有参与商品折扣活动的商品才可以完成任务。<br>请先停用或结束这些商品上已有的折扣活动，再重新打开本面板。'
          )
        );
        updateSelection();
        return;
      }
      for (const p of ctx.products) {
        const row = el('label', 'tts-dj-item' + (ctx.selectedId === p.id ? ' sel' : ''));
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'tts-dj-pick';
        radio.checked = ctx.selectedId === p.id;
        radio.addEventListener('change', () => {
          if (!radio.checked) return;
          ctx.selectedId = p.id;
          for (const el2 of listEl.querySelectorAll('.tts-dj-item')) el2.classList.remove('sel');
          row.classList.add('sel');
          updateSelection();
        });
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.src = p.img || '';
        img.alt = '';
        const name = el('span', 'tts-dj-name');
        name.textContent = p.name;
        const price = el('span', 'tts-dj-price');
        price.textContent = p.price || '';
        row.append(radio, img, name, price);
        listEl.append(row);
      }
      updateSelection();
    }

    function showRunning(s) {
      ctx.running = true;
      currentRunning = true;
      setup.style.display = 'none';
      runView.style.display = '';
      startBtn.style.display = 'none';
      stopBtn.style.display = '';
      cancel.textContent = '关闭';
      const done = Number(s.done || 0);
      const target = Number(s.target || 0) || 1;
      bar.firstElementChild.style.width = `${Math.min(100, Math.round((done / target) * 100))}%`;
      ptext.innerHTML = `<span>已创建 <b>${done}</b> / ${target}${s.failed ? `　失败 ${s.failed}` : ''}</span><span>${
        s.lastError ? String(s.lastError).slice(0, 40) : ''
      }</span>`;
      logEl.textContent = (s.log || []).join('\n');
      logEl.scrollTop = logEl.scrollHeight;
    }

    function applyJobState(s) {
      if (!ctx.jobStartedHere) return;
      const done = Number(s.done || 0);
      const total = Number((ctx.task && ctx.task.total) || 0);
      if (ctx.task && ctx.baseCur != null) {
        ctx.task.cur = ctx.baseCur + done;
        const left = Math.max(0, total - ctx.task.cur);
        note.innerHTML = `任务进度：<b>${ctx.task.cur} / ${total}</b>，${left > 0 ? fmtLeft(left) : '<b>已完成</b>'}`;
        if (left > 0) targetInput.value = String(Math.max(1, Math.min(MAX_TARGET, left)));
      }
    }

    function showFinished(s) {
      ctx.running = false;
      currentRunning = false;
      setup.style.display = '';
      runView.style.display = 'none';
      startBtn.style.display = '';
      stopBtn.style.display = 'none';
      cancel.textContent = '关闭';
      const done = Number(s.done || 0);
      const target = Number(s.target || 0);
      if (done >= target && target > 0) {
        setMsg(`任务完成：已创建 ${done} 个`, 'ok');
        // 任务完成后直接刷新任务页（不打断收尾的写入）
        if (!ctx.reloadScheduled) {
          ctx.reloadScheduled = true;
          setTimeout(() => location.reload(), 500);
        }
      } else if (s.lastError) setMsg(`任务已停止：${s.lastError}`, 'err');
      else setMsg(`任务已停止：已创建 ${done} / ${target}`, 'warn');
      applyJobState(s);
      updateSelection();
    }

    function onState(s) {
      if (!s) return;
      ctx.state = s;
      if (s.running) {
        showRunning(s);
      } else if (s.startedAt) {
        showFinished(s);
      }
    }

    // ---- 数据加载 ----
    async function load() {
      ctx.jobStartedHere = false;
      ctx.baseCur = null;
      ctx.candidatesError = false;
      ctx.selectedId = '';
      setMsg('正在读取店铺与任务进度…');
      renderSkeleton();
      startBtn.disabled = true;
      const r = await send({ type: 'discount-context' });
      if (!r || !r.ok) {
        setMsg('读取失败：' + ((r && r.error) || '后台无响应'), 'err');
        note.textContent = '';
        listEl.textContent = '';
        listEl.append(el('div', 'tts-dj-empty', '<b>读取失败</b>请刷新页面后重试。<br>如果一直失败，请确认卖家后台已登录。'));
        return;
      }
      ctx.sellerId = r.sellerId;
      ctx.task = r.task || null;

      const total = Number((ctx.task && ctx.task.total) || 0);
      const cur = Number((ctx.task && ctx.task.cur) || 0);
      const left = Math.max(0, total - cur);
      if (total > 0) {
        note.innerHTML = `任务进度：<b>${cur} / ${total}</b>，${left > 0 ? fmtLeft(left) : '<b>已完成</b>'}`;
      } else {
        note.innerHTML = '未读取到任务进度，按 <b>50</b> 个处理。';
      }

      if (total > 0 && left <= 0) {
        listEl.textContent = '';
        listEl.append(el('div', 'tts-dj-empty', '<b>任务已完成</b>当前任务已经不需要继续创建商品折扣。'));
        setMsg('任务已完成，无需继续创建', 'ok');
        return;
      }

      ctx.win = campaignWindow(ctx.task);
      if (!ctx.win) {
        setMsg('任务已结束或剩余时间不足，无法创建折扣活动', 'err');
        listEl.textContent = '';
        listEl.append(el('div', 'tts-dj-empty', '<b>无法创建</b>任务已结束或剩余时间不足。'));
        return;
      }

      const def = total > 0 ? left : MAX_TARGET;
      targetInput.value = String(Math.max(1, Math.min(MAX_TARGET, def)));

      ctx.selectedId = '';
      setMsg('正在查找符合条件的商品…');
      const reqId = `c${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
      ctx.products = await new Promise((resolve) => {
        let done = false;
        const finish = (v) => {
          if (done) return;
          done = true;
          if (pendingCandidates && pendingCandidates.reqId === reqId) pendingCandidates = null;
          resolve(v);
        };
        pendingCandidates = { reqId, finish };
        setTimeout(() => finish(null), 45000);
        window.postMessage(
          { __tts: 'tts-discount-cmd', cmd: 'candidates', reqId, sellerId: ctx.sellerId, win: ctx.win },
          '*'
        );
      });
      if (!ctx.products) {
        ctx.products = [];
        ctx.candidatesError = true;
        setMsg('读取商品列表失败，请刷新页面后重试', 'err');
        renderList();
        return;
      }
      ctx.candidatesError = false;
      renderList();
      setMsg(
        ctx.products.length ? `共有 ${ctx.products.length} 个商品符合条件` : '没有符合条件的商品',
        ctx.products.length ? 'ok' : 'err'
      );
    }

    // ---- 交互 ----
    x.addEventListener('click', close);
    cancel.addEventListener('click', close);
    targetInput.addEventListener('input', () => {
      let v = Math.floor(Number(targetInput.value) || 0);
      if (v > MAX_TARGET) v = MAX_TARGET;
      if (v < 1) v = 1;
      targetInput.value = String(v);
    });

    startBtn.addEventListener('click', () => {
      if (ctx.running) return;
      if (!ctx.selectedId) return setMsg('请先选择一个商品', 'warn');
      let target = Math.floor(Number(targetInput.value) || 0);
      target = Math.max(1, Math.min(MAX_TARGET, target));
      targetInput.value = String(target);
      ctx.jobStartedHere = true;
      ctx.baseCur = Number((ctx.task && ctx.task.cur) || 0);
      window.postMessage(
        {
          __tts: 'tts-discount-cmd',
          cmd: 'start',
          sellerId: ctx.sellerId,
          productId: ctx.selectedId,
          target,
          period: ctx.win,
        },
        '*'
      );
      showRunning({ running: true, done: 0, target, failed: 0, lastError: '', log: [] });
      setMsg('任务已启动…');
    });

    stopBtn.addEventListener('click', () => {
      window.postMessage({ __tts: 'tts-discount-cmd', cmd: 'stop' }, '*');
      setMsg('正在停止…', 'warn');
    });

    function close() {
      if (ctx.running) {
        if (!window.confirm('商品折扣任务正在运行，关闭会退出任务（已创建的活动不受影响）。确定关闭？')) return;
        window.postMessage({ __tts: 'tts-discount-cmd', cmd: 'stop' }, '*');
        currentRunning = false;
      }
      overlay.mask.style.display = 'none';
    }

    // 打开时先问一次当前状态（页面里可能还有正在跑的任务）
    window.postMessage({ __tts: 'tts-discount-cmd', cmd: 'status' }, '*');
    load();

    // 暴露给状态消息
    overlay.onState = onState;
    overlay.reload = load;
  }

  // MAIN world 的状态回传
  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d) return;
    if (d.__tts === 'tts-discount-candidates') {
      if (pendingCandidates && pendingCandidates.reqId === d.reqId) {
        pendingCandidates.finish(d.ok ? d.products || [] : null);
      }
      return;
    }
    if (d.__tts !== 'tts-discount-state') return;
    const s = d.state || null;
    currentRunning = !!(s && s.running);
    if (overlay && overlay.onState) overlay.onState(s);
  });

  window.addEventListener('beforeunload', (e) => {
    if (!currentRunning) return;
    e.preventDefault();
    e.returnValue = '商品折扣任务运行中，关闭页面会退出任务';
    return e.returnValue;
  });

  function missionCard(title) {
    const card = title.closest('div[data-uid^="missioncard"]');
    if (card) return card;
    let p = title;
    for (let i = 0; i < 6 && p; i++) p = p.parentElement;
    return p;
  }

  // 已完成 / 没有剩余奖励 → 不显示按钮
  function missionDone(card) {
    if (!card) return false;
    const text = String(card.innerText || '').replace(/\s+/g, ' ');
    if (/已完成/.test(text)) return true;
    if (/无剩余奖励/.test(text)) return true;
    if (/剩余\s*0(?:\.0+)?%\s*奖励/.test(text)) return true;
    const ms = [...text.matchAll(/(\d+)\s*\/\s*(\d+)/g)];
    const m = ms.length ? ms[ms.length - 1] : null;
    if (m && Number(m[2]) > 0 && Number(m[1]) >= Number(m[2])) return true;
    return false;
  }

  /* ---------------- 往任务卡片里加按钮 ---------------- */
  function decorate() {
    if (!location.pathname.startsWith('/challenges')) return;
    const titles = [...document.querySelectorAll('div')].filter(
      (el2) => el2.children.length === 0 && /^商品折扣\s*\d+\s*个$/.test((el2.textContent || '').trim())
    );
    for (const title of titles) {
      const row = title.parentElement;
      if (!row) continue;
      const existing = row.querySelector('.tts-dj-open');
      if (missionDone(missionCard(title))) {
        if (existing) existing.remove();
        continue;
      }
      if (existing) continue;
      ensureStyle();
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tts-dj-open';
      btn.textContent = 'NOMO | 点击一键完成此任务';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openOverlay();
      });
      row.appendChild(btn);
    }
  }

  decorate();
  setInterval(decorate, 2000);
  try {
    let moTimer = 0;
    const mo = new MutationObserver(() => {
      if (document.querySelector('.tts-dj-open')) return;
      clearTimeout(moTimer);
      moTimer = setTimeout(decorate, 800);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {
    /* ignore */
  }
})();
