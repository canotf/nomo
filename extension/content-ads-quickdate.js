// 时间快捷按钮（今天 / 昨天 / 前天 / 近7天 / 近30天）
// 页面上每一条「时区标签 + 日期选择器」行都插一组，点击改该行右侧时间范围：
// - GMV Max 概览页
// - 「广告计划数据分析」抽屉（广告组/计划点「数据分析」）
// - 「商品数据分析」内嵌弹窗（抽屉商品行再点「数据分析」）
// - 今天/昨天/近7天/近30天 → 模拟点击官方选择器的原生快捷项（含「确定」）
// - 前天（官方没有这个快捷项）→ 打开日历把开始/结束都点到目标日期，再点「确定」
(() => {
  if (window.__ttsQuickDate) return;
  window.__ttsQuickDate = true;

  // eslint-disable-next-line no-console
  console.log('[NOMO] 时间快捷按钮已注入:', location.href);

  const COLOR = '#7c3aed';
  const BTN = [
    { key: 'today', label: '今天', shortcut: '今天' },
    { key: 'yesterday', label: '昨天', shortcut: '昨天' },
    { key: 'before', label: '前天', offset: -2 },
    { key: 'd7', label: '近7天', shortcut: '近7天' },
    { key: 'd30', label: '近30天', shortcut: '近30天' },
  ];

  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return (
      r.width > 1 && r.height > 1 && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0'
    );
  }

  function realClick(el) {
    if (!el) return;
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    if (el.click) el.click();
    else el.dispatchEvent(new MouseEvent('click', opts));
  }

  function* allElements(root) {
    for (const el of root.querySelectorAll('*')) {
      yield el;
      if (el.shadowRoot) yield* allElements(el.shadowRoot);
    }
  }

  // Arco 类名兜底：精确 token 优先，hash 后缀类名用包含匹配
  function qsa(root, name) {
    return root.querySelectorAll(`.theme-arco-${name}, [class*="theme-arco-${name}"]`);
  }
  function hasCls(el, name) {
    if (!el) return false;
    const token = `theme-arco-${name}`;
    return el.classList.contains(token) || String(el.className || '').includes(token);
  }

  /* ---------- 按钮插入位置：每条「时区标签 + 日期选择器」行一组 ---------- */
  const placed = new Map(); // 日期输入框 -> { group, anchor }

  // 官方是 Arco RangePicker：两个独立 input（开始日期/结束日期各带 value），没有单个「范围」文本节点
  const DATE_RE = /^(\d{4}-\d{2}-\d{2}|\d{4}年\d{1,2}月\d{1,2}日)$/;

  function isDateInput(el) {
    if (!el || String(el.tagName).toUpperCase() !== 'INPUT') return false;
    const ph = norm(el.placeholder);
    const v = norm(el.value);
    return /日期/.test(ph) || DATE_RE.test(v);
  }

  function byTop(a, b) {
    return a.getBoundingClientRect().top - b.getBoundingClientRect().top;
  }

  function findRows() {
    const rows = [];
    const seenWrap = new Set();
    const seenClick = new Set();
    const add = (wrap, anchor, clickEl) => {
      if (!wrap || !anchor || !clickEl) return;
      if (seenWrap.has(wrap) || seenClick.has(clickEl)) return;
      seenWrap.add(wrap);
      seenClick.add(clickEl);
      rows.push({ wrap, anchor, clickEl });
    };
    const inputsIn = (root) => {
      const inputs = [];
      for (const el of allElements(root)) {
        if (isDateInput(el) && isVisible(el)) inputs.push(el);
      }
      return inputs;
    };

    // 1) 概览日期区：模块名稳定为 dashboard-date-picker（类名带 hash 后缀，用包含匹配 + data-testid 兜底）
    const wraps = [];
    for (const el of allElements(document.body)) {
      const cls = typeof el.className === 'string' ? el.className : '';
      const tid = (el.getAttribute && el.getAttribute('data-testid')) || '';
      if (!/dashboard-date-picker/.test(cls) && !/^dashboard-date-picker/.test(tid)) continue;
      if (!isVisible(el)) continue;
      wraps.push(el);
    }
    wraps.sort(byTop);
    for (const wrap of wraps) {
      // 要同时装着时区标签和日期输入框的那层（排除内层纯 picker）
      let tz = null;
      let tzLen = Infinity;
      for (const el of allElements(wrap)) {
        const t = norm(el.textContent);
        if (t && t.length <= 40 && /UTC[+-]\d{2}:\d{2}/i.test(t) && isVisible(el) && t.length < tzLen) {
          tzLen = t.length;
          tz = el;
        }
      }
      const inputs = inputsIn(wrap);
      if (inputs.length && tz) add(wrap, tz, inputs[0]);
    }

    // 2) 兜底：时区标签 → 向上找带日期输入框的容器（数据分析抽屉 / 类名全变都能用）。
    //    文本长度升序，保证拿到最内层的时区标签本身（按钮插它前面），而不是外层大容器
    const tzList = [];
    for (const el of allElements(document.body)) {
      const t = norm(el.textContent);
      if (!t || t.length > 40 || !/UTC[+-]\d{2}:\d{2}/i.test(t)) continue;
      if (!isVisible(el)) continue;
      tzList.push({ el, len: t.length });
    }
    tzList.sort((a, b) => a.len - b.len || byTop(a.el, b.el));
    for (const { el: tz } of tzList) {
      let p = tz.parentElement;
      for (let i = 0; p && i < 5; i++, p = p.parentElement) {
        const inputs = inputsIn(p);
        if (inputs.length) {
          add(p, tz, inputs[0]);
          break;
        }
      }
    }

    // 3) 再兜底：拿「数据视图」按钮定位概览行（连时区标签都没有时），按钮插日期输入框前面
    for (const el of allElements(document.body)) {
      if (el.children.length) continue;
      if (norm(el.textContent) !== '数据视图') continue;
      if (!isVisible(el)) continue;
      let p = el.parentElement;
      for (let i = 0; p && i < 5; i++, p = p.parentElement) {
        const inputs = inputsIn(p);
        if (inputs.length) {
          add(p, inputs[0], inputs[0]);
          break;
        }
      }
    }
    return rows;
  }

  function ensureCss() {
    if (document.getElementById('tts-quick-date-css')) return;
    const css = document.createElement('style');
    css.id = 'tts-quick-date-css';
    css.textContent = `
      .tts-quick-date {
        display: inline-flex !important; align-items: center !important;
        gap: 8px !important; margin-right: 12px !important; vertical-align: middle !important;
      }
      .tts-qd-btn {
        box-sizing: border-box !important;
        height: 28px !important; min-height: 28px !important;
        padding: 0 10px !important; margin: 0 !important;
        display: inline-flex !important; align-items: center !important;
        justify-content: center !important; gap: 5px !important;
        border-radius: 4px !important;
        font: 12px/1 -apple-system, "Microsoft YaHei", sans-serif !important;
        cursor: pointer !important; flex: 0 0 auto !important;
        white-space: nowrap !important; vertical-align: middle !important;
        color: #fff !important; background: ${COLOR} !important;
        border: 1px solid ${COLOR} !important;
      }
      .tts-qd-btn:hover { background: #8b5cf6 !important; border-color: #8b5cf6 !important; }
      /* 「隐形操作」：快捷按钮流程期间把官方弹层裁剪到零面积（不可见），
         clip-path 不改几何/可见性计算，脚本探测点击照常；pointer-events 防隐形层吃真实点击 */
      body.tts-qd-stealth .theme-arco-picker-range-container,
      body.tts-qd-stealth [class*="theme-arco-picker-range-container"] {
        clip-path: inset(50%) !important;
        pointer-events: none !important;
      }
    `;
    (document.head || document.documentElement).appendChild(css);
  }

  function apply() {
    ensureCss();
    // 清理：官方 SPA 重渲染把原节点换掉的，撤掉旧按钮重新插
    for (const [el, rec] of [...placed]) {
      if (el.isConnected && rec.group.isConnected) continue;
      if (rec.group.isConnected) rec.group.remove();
      placed.delete(el);
    }
    for (const row of findRows()) {
      if (placed.has(row.clickEl)) continue;
      const host = row.anchor.parentElement;
      if (!host) continue;
      const group = document.createElement('div');
      group.className = 'tts-quick-date';
      group.innerHTML = BTN.map((b) => `<button type="button" class="tts-qd-btn" data-k="${b.key}">${b.label}</button>`).join('');
      group.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-k]');
        if (b) run(b.dataset.k, row.clickEl);
      });
      host.insertBefore(group, row.anchor);
      placed.set(row.clickEl, { group, anchor: row.anchor });
      // eslint-disable-next-line no-console
      console.log('[NOMO] 时间快捷按钮已就位');
    }
  }

  /* ---------- 官方日期选择器操作（Arco RangePicker，实测结构） ----------
     弹层 .theme-arco-picker-range-container = .theme-arco-picker-shortcuts（7 个 button>span 快捷项）
       + .theme-arco-picker-range-panel-wrapper（左右两个 .theme-arco-panel-date）
     月份头 .theme-arco-picker-header-value（内部是 <span>2026</span>-<span>12</span> 两段拼的）
     日期格 .theme-arco-picker-cell（本月 = .theme-arco-picker-cell-in-view），数字在 .theme-arco-picker-date-value；
     「今天」格没有文字标记，只有类 theme-arco-picker-cell-today；
     没有「确定」按钮，选完起止自动生效（实测：同一天格点两次 = 单日区间） */
  function findDropdown(clickEl) {
    let best = null;
    let bestScore = Infinity;
    const pr = clickEl ? clickEl.getBoundingClientRect() : { bottom: 0, left: 0 };
    for (const el of qsa(document, 'picker-range-container')) {
      if (!isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      const cost = Math.abs(r.top - pr.bottom) + Math.abs(r.left - pr.left);
      if (cost < bestScore) {
        bestScore = cost;
        best = el;
      }
    }
    return best;
  }

  function findShortcut(dd, label) {
    const bar = qsa(dd, 'picker-shortcuts')[0];
    if (!bar) return null;
    for (const b of bar.querySelectorAll('button')) {
      if (norm(b.textContent) === label) return b;
    }
    return null;
  }

  // 面板年月：header-value 里是两段 span，norm 后形如 "2026-12"
  function panelYm(panel) {
    const hv = qsa(panel, 'picker-header-value')[0];
    const m = hv && /^(\d{4})-(\d{1,2})$/.exec(norm(hv.textContent));
    return m ? { y: +m[1], mo: +m[2], ym: +m[1] * 12 + +m[2] } : null;
  }

  // 格子的实际日期：以本月「1 号」格为基准按格序推算（溢出格也算得准）
  function cellDate(panel, cell) {
    const cells = [...qsa(panel, 'picker-cell')];
    const idx = cells.indexOf(cell);
    if (idx < 0) return null;
    let base = -1;
    for (let i = 0; i < cells.length; i++) {
      if (!hasCls(cells[i], 'picker-cell-in-view')) continue;
      const v = qsa(cells[i], 'picker-date-value')[0];
      if (v && norm(v.textContent) === '1') {
        base = i;
        break;
      }
    }
    const ym = panelYm(panel);
    if (base < 0 || !ym) return null;
    const d = new Date(ym.y, ym.mo - 1, 1 + (idx - base));
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
  }

  // 「今天」格：类名含 cell-today（无文字标记）
  function findToday(dd) {
    for (const panel of qsa(dd, 'panel-date')) {
      let cell = null;
      for (const c of qsa(panel, 'picker-cell')) {
        if (hasCls(c, 'picker-cell-today')) {
          cell = c;
          break;
        }
      }
      if (!cell) continue;
      const info = cellDate(panel, cell);
      if (info) return info;
    }
    return null;
  }

  function findDayCell(dd, y, mo, day) {
    let fallback = null;
    for (const panel of qsa(dd, 'panel-date')) {
      if (!panelYm(panel)) continue;
      for (const cell of qsa(panel, 'picker-cell')) {
        const info = cellDate(panel, cell);
        if (!info || info.y !== y || info.m !== mo || info.d !== day) continue;
        if (hasCls(cell, 'picker-cell-in-view')) return cell;
        if (!fallback) fallback = cell;
      }
    }
    return fallback;
  }

  // 翻月箭头：单步优先（‹ ›），双箭头（« »）只作兜底
  function findMonthArrow(dd, targetYm) {
    const yms = [...qsa(dd, 'panel-date')]
      .map(panelYm)
      .filter(Boolean)
      .sort((a, b) => a.ym - b.ym);
    if (!yms.length) return null;
    const wantPrev = targetYm < yms[0].ym;
    let dbl = null;
    for (const el of qsa(dd, 'picker-header-icon')) {
      const svg = el.querySelector('svg');
      if (!svg) continue;
      const cls = String(svg.getAttribute('class') || '');
      const hit = wantPrev ? cls.includes('-left') : cls.includes('-right');
      if (!hit) continue;
      if (!cls.includes('double')) return el;
      if (!dbl) dbl = el;
    }
    return dbl;
  }

  // 「确定」按钮：实测该面板没有（选完自动生效），保留兼容其他形态
  function confirmBtn(dd) {
    for (const el of allElements(dd)) {
      if (el.children.length) continue;
      const t = norm(el.textContent);
      if (t !== '确定' && t !== '确认' && t !== '应用') continue;
      if (!isVisible(el)) continue;
      return el.closest('button,[role="button"]') || el;
    }
    return null;
  }

  function esc() {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true })
    );
  }

  // 「前天」：日历里把开始/结束都点到目标日期（实测同一天格点两次 = 单日区间）
  async function clickPrevDays(dd, offset, clickEl) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const info = findToday(dd);
      if (!info) return false;
      const target = new Date(info.y, info.m - 1, info.d + offset);
      const ty = target.getFullYear();
      const tm = target.getMonth() + 1;
      const td = target.getDate();
      let cell = findDayCell(dd, ty, tm, td);
      if (!cell) {
        const arrow = findMonthArrow(dd, ty * 12 + tm);
        if (!arrow) return false;
        realClick(arrow);
        await sleep(400);
        continue;
      }
      realClick(cell); // 开始日期
      await sleep(350);
      // 点完开始日期面板会重渲染，重新定位同一天再点（结束日期）
      const dd2 = findDropdown(clickEl) || dd;
      const cell2 = findDayCell(dd2, ty, tm, td) || cell;
      realClick(cell2);
      await sleep(400);
      const ok = confirmBtn(dd2);
      if (ok) realClick(ok);
      return true;
    }
    return false;
  }

  let busy = false;
  async function run(key, clickEl) {
    const conf = BTN.find((b) => b.key === key);
    if (!conf || !clickEl || busy) return;
    busy = true;
    // 全程隐形：打开面板起就裁剪掉弹层，走完官方流程再恢复（异常也保证恢复）
    document.body.classList.add('tts-qd-stealth');
    try {
      realClick(clickEl);
      await sleep(450);
      const dd = findDropdown(clickEl);
      if (!dd) {
        // eslint-disable-next-line no-console
        console.log('[NOMO] 未找到日期选择器面板');
        return;
      }
      if (conf.shortcut) {
        const item = findShortcut(dd, conf.shortcut);
        if (item) {
          realClick(item);
          await sleep(350);
          const ok = confirmBtn(dd);
          if (ok) realClick(ok);
        } else {
          esc();
        }
      } else {
        const ok = await clickPrevDays(dd, conf.offset, clickEl);
        if (!ok) esc();
      }
    } finally {
      document.body.classList.remove('tts-qd-stealth');
      busy = false;
    }
  }

  /* ---------- 启动 + SPA 兜底 ---------- */
  apply();

  // 自诊断：2.5 秒还没就位，把定位现场打到控制台并自动下载 DOM dump 文件（便于直接分析官方结构）
  let dumped = false;
  function dumpDiag() {
    if (dumped) return;
    dumped = true;
    const lines = [];
    lines.push('== NOMO ads DOM dump ==');
    lines.push('url: ' + location.href);
    lines.push('time: ' + new Date().toISOString());
    lines.push('placed: ' + placed.size);
    const describe = (el) =>
      `${el.tagName}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).slice(0, 4).join('.') : ''}`;
    const chainHtml = (el) => {
      let top = el;
      for (let i = 0; i < 3 && top.parentElement; i++) top = top.parentElement;
      const host = el.getRootNode && el.getRootNode().host;
      return (
        (host ? '[shadow-host] ' + describe(host) + '\n' : '') +
        String(top.outerHTML || '').slice(0, 3000)
      );
    };
    for (const el of allElements(document.body)) {
      const t = norm(el.textContent);
      if (t && t.length <= 40 && /UTC[+-]\d{2}:\d{2}/i.test(t) && isVisible(el)) {
        lines.push('\n[tz candidate] ' + describe(el) + ' text="' + t + '"');
        lines.push(chainHtml(el));
      }
    }
    for (const el of allElements(document.body)) {
      if (!isDateInput(el) || !isVisible(el)) continue;
      lines.push('\n[date input] ' + describe(el) + ' placeholder="' + norm(el.placeholder) + '" value="' + norm(el.value) + '"');
      lines.push(chainHtml(el));
    }
    // 概览区块兜底 dump（万一上面两个都没候选）
    for (const el of allElements(document.body)) {
      if (el.children.length) continue;
      if (norm(el.textContent) !== '概览') continue;
      if (!isVisible(el)) continue;
      lines.push('\n[overview block] ' + describe(el));
      let top = el;
      for (let i = 0; i < 5 && top.parentElement; i++) top = top.parentElement;
      lines.push(String(top.outerHTML || '').slice(0, 8000));
      break;
    }
    const text = lines.join('\n');
    // eslint-disable-next-line no-console
    console.log('[NOMO] 时间快捷按钮未就位，DOM dump 如下:\n' + text);
  }
  setTimeout(() => {
    const hit = /gmv-max|ads-creation/i.test(location.pathname) || /(^|\.)ads\.tiktok\.com$/i.test(location.hostname);
    if (!placed.size && hit) dumpDiag();
  }, 2500);
  let applyTimer = null;
  const scheduleApply = () => {
    if (applyTimer) return;
    applyTimer = setTimeout(() => {
      applyTimer = null;
      apply();
    }, 300);
  };
  try {
    new MutationObserver(scheduleApply).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  } catch (e) {
    /* ignore */
  }
  window.addEventListener('popstate', scheduleApply);
  window.addEventListener('resize', scheduleApply);
  setInterval(scheduleApply, 2000);
})();
