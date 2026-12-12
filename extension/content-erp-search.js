// NOMO — 妙手订单列表：SKU ID / 产品 ID 快捷搜索
// - 表格已显示 ID：在 ID 后加「搜索此 SKUID / 产品ID」
// - 表格没显示 ID：按原布局补上紫色 ID 行
// - 筛选区没有对应输入框：改成「请添加筛选项[...]」，点击不生效
(() => {
  if (window.__nomoIdSearch) return;
  window.__nomoIdSearch = true;

  const COLOR = '#7c3aed';
  const CLS_LINK = 'nomo-id-search';
  const CLS_HINT = 'nomo-id-hint';
  const CLS_WRAP = 'nomo-id-wrap';

  const LABEL = { sku: 'SKUID', product: '产品ID' };

  const norm = (s) => String(s || '').replace(/\s+/g, '').trim();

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

  function realClick(el) {
    if (!el) return;
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  function setInputValue(input, value) {
    if (!input) return;
    const proto =
      input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    try {
      input.focus();
    } catch (e) {
      /* ignore */
    }
  }

  /* ---------------- 筛选区 ---------------- */
  function matchesKind(text, kind) {
    const t = norm(text).toLowerCase();
    if (!t) return false;
    if (kind === 'sku') return t.includes('skuid') || t.includes('sku_id');
    return t.includes('产品id') || t.includes('productid') || t.includes('product_id');
  }

  function findFilterInput(kind) {
    const inputs = [...document.querySelectorAll('input')]
      .filter((el) => !el.closest('.package-virtual-table__row,.package-virtual-table'))
      .filter((el) => !['checkbox', 'radio', 'button', 'submit', 'file', 'hidden'].includes((el.type || '').toLowerCase()))
      .filter(isVisible);
    for (const input of inputs) {
      const own = [
        input.placeholder,
        input.name,
        input.id,
        input.getAttribute('aria-label'),
        input.getAttribute('title'),
      ].join(' ');
      if (matchesKind(own, kind)) return input;
      let p = input.parentElement;
      for (let i = 0; i < 3 && p; i++, p = p.parentElement) {
        if (p.querySelectorAll('input').length > 1) break;
        const t = (p.innerText || '').replace(/\s+/g, '');
        if (t.length > 80) break;
        if (matchesKind(t, kind)) return input;
      }
    }
    // 标签兜底：产品ID / SKU id 的 label 旁边
    for (const label of document.querySelectorAll('label,span')) {
      if (label.closest('.package-virtual-table__row,.package-virtual-table')) continue;
      if (!matchesKind(label.innerText || label.textContent, kind)) continue;
      const box = label.parentElement;
      const input = box && box.querySelector('input');
      if (input && isVisible(input)) return input;
    }
    return null;
  }

  function nearestSearchButton(input) {
    if (!input) return null;

    // 优先在同一段筛选区域里找，避免点到右上角的全局搜索
    let p = input.parentElement;
    for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
      const local = [
        ...p.querySelectorAll(
          'button,a,input[type="button"],input[type="submit"],.jx-button,.pro-button,[role="button"]'
        ),
      ]
        .filter(isVisible)
        .filter((el) => /搜索/.test(norm(el.innerText) || norm(el.value)));
      if (local.length) return local[0];
    }

    const ir = input.getBoundingClientRect();
    const ix = ir.left + ir.width / 2;
    const iy = ir.top + ir.height / 2;
    const list = [
      ...document.querySelectorAll(
        'button,a,input[type="button"],input[type="submit"],.jx-button,.pro-button,[role="button"]'
      ),
    ]
      .filter(isVisible)
      .filter((el) => /搜索/.test(norm(el.innerText) || norm(el.value)))
      .map((el) => {
        const r = el.getBoundingClientRect();
        const dx = r.left + r.width / 2 - ix;
        const dy = r.top + r.height / 2 - iy;
        return { el, d: Math.sqrt(dx * dx + dy * dy) };
      })
      .sort((a, b) => a.d - b.d);
    return list[0] && list[0].d < 650 ? list[0].el : null;
  }

  function doSearch(kind, id) {
    const input = findFilterInput(kind);
    if (!input) return;
    setInputValue(input, id);
    setTimeout(() => {
      const btn = nearestSearchButton(input);
      if (btn) realClick(btn);
      setTimeout(decorateAll, 1200);
    }, 60);
  }

  /* ---------------- 表格 ---------------- */
  function lineInfo(el) {
    const t = norm(el.innerText);
    if (!/^(SKUID|产品ID)[:：]/i.test(t)) return null;
    const type = /^SKUID/i.test(t) ? 'sku' : 'product';
    const m = /^(?:SKUID|产品ID)[:：]([0-9A-Za-z_-]+)/i.exec(t);
    return { type, id: m ? m[1] : '' };
  }

  function findExistingLines(row) {
    const out = [];
    for (const el of row.querySelectorAll('div,span,p,td,li')) {
      if (el.closest('.' + CLS_WRAP)) continue;
      if (!isVisible(el)) continue;
      const info = lineInfo(el);
      if (!info) continue;
      const nested = [...el.children].some((c) => lineInfo(c));
      if (nested) continue;
      out.push({ el, ...info });
    }
    return out;
  }

  function actionFor(type, id, hasInput) {
    const label = LABEL[type];
    if (!hasInput) {
      const hint = document.createElement('span');
      hint.className = CLS_HINT;
      hint.textContent = `请添加筛选项[${label}]`;
      hint.style.cssText = `margin-left:6px;color:${COLOR};font-size:12px;`;
      return hint;
    }

    const link = document.createElement('span');
    link.className = CLS_LINK;
    link.textContent = `搜索此${label}`;
    link.dataset.nomoType = type;
    link.dataset.nomoId = id;
    link.style.cssText = `margin-left:6px;color:${COLOR};font-size:12px;font-weight:500;text-decoration:underline;cursor:pointer;`;
    const stop = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    link.addEventListener('mousedown', stop);
    link.addEventListener('click', (e) => {
      stop(e);
      doSearch(type, id);
    });
    return link;
  }

  function removeDecorations(row) {
    row.querySelectorAll(`.${CLS_LINK},.${CLS_HINT},.${CLS_WRAP}`).forEach((el) => el.remove());
  }

  function productCell(row) {
    const img = row.querySelector('img');
    if (img) {
      let el = img;
      while (el.parentElement && el.parentElement !== row) el = el.parentElement;
      if (el && el !== row) return el;
    }
    return row.children[1] || row;
  }

  function injectLines(row, items, types = ['sku', 'product']) {
    const cell = productCell(row);
    if (!cell) return false;
    const wrap = document.createElement('div');
    wrap.className = CLS_WRAP;
    wrap.style.cssText = `margin-top:4px;color:${COLOR};font-size:12px;line-height:1.8;`;

    for (const it of items.slice(0, 5)) {
      for (const type of types) {
        const id = type === 'sku' ? it.skuId : it.productId;
        if (!id) continue;
        const line = document.createElement('div');
        line.textContent = `${type === 'sku' ? 'SKU ID' : '产品 ID'}: ${id}`;
        line.style.cssText = `color:${COLOR};`;
        line.appendChild(
          actionFor(
            type,
            id,
            !!(type === 'sku' ? findFilterInput('sku') : findFilterInput('product'))
          )
        );
        wrap.appendChild(line);
      }
    }

    if (!wrap.childElementCount) return false;
    cell.appendChild(wrap);
    return true;
  }

  function decorateRow(row, skuInput, productInput) {
    const pkgId = String(row.id || '');
    if (!pkgId) return;

    const items = (window.__ttsOrderItemMap && window.__ttsOrderItemMap[pkgId]) || [];
    const lines = findExistingLines(row);
    const sig = [
      pkgId,
      lines.map((l) => `${l.type}:${l.id}`).join(','),
      items.map((it) => `${it.skuId}:${it.productId}`).join('|'),
      skuInput ? '1' : '0',
      productInput ? '1' : '0',
    ].join('#');
    if (row.dataset.nomoIdSig === sig) return;

    removeDecorations(row);
    row.dataset.nomoIdSig = sig;

    if (lines.length) {
      for (const line of lines) {
        if (!line.id) continue;
        line.el.appendChild(actionFor(line.type, line.id, !!(line.type === 'sku' ? skuInput : productInput)));
      }
      // 只显示了一种 ID 时，把另一种按原布局补在下面
      if (items.length) {
        const have = new Set(lines.map((l) => l.type));
        const missing = ['sku', 'product'].filter((t) => {
          if (have.has(t)) return false;
          return !!(t === 'sku' ? items[0].skuId : items[0].productId);
        });
        if (missing.length) injectLines(row, [items[0]], missing);
      }
      return;
    }

    if (items.length) injectLines(row, items);
  }

  function decorateAll() {
    if (document.documentElement.getAttribute('data-tts-id-search') === '0') {
      // 关闭开关时把已经加上的文字/行清掉，重新打开会重新装饰
      document.querySelectorAll(`.${CLS_LINK},.${CLS_HINT},.${CLS_WRAP}`).forEach((el) => el.remove());
      document.querySelectorAll('.package-virtual-table__row').forEach((row) => {
        delete row.dataset.nomoIdSig;
      });
      return;
    }
    if (!/^\/order\/package/.test(location.pathname)) {
      document.querySelectorAll(`.${CLS_LINK},.${CLS_HINT},.${CLS_WRAP}`).forEach((el) => el.remove());
      return;
    }

    const skuInput = findFilterInput('sku');
    const productInput = findFilterInput('product');
    for (const row of document.querySelectorAll('.package-virtual-table__row')) {
      try {
        decorateRow(row, skuInput, productInput);
      } catch (e) {
        /* ignore */
      }
    }
  }

  setInterval(decorateAll, 1200);

  // 表格重渲染 / 添加筛选项 / 搜索后都重新装饰
  try {
    let scheduled = false;
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        decorateAll();
      }, 200);
    };
    new MutationObserver(schedule).observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'data-tts-id-search'],
    });
  } catch (e) {
    /* ignore */
  }

  decorateAll();
})();
