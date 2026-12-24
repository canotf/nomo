// 广告管理平台（ads.tiktok.com）「简洁模式」（改版）
// - 默认开启；开关按钮放顶部黑色栏「广告管理平台」六个字旁边（垂直居中）
// - 开启时：先从官方左导航（ttam-navigator-portal-root）里留下「结算 / GMV Max」的跳转地址，
//   再删除整个导航节点；左上角空位放两个自建按钮，点击分别跳转结算 / GMV Max
// - 关闭时：把官方导航放回原位；放不回（SPA 早重建过）就刷新页面重建
(() => {
  if (window.__ttsAdsSimple) return;
  window.__ttsAdsSimple = true;

  // eslint-disable-next-line no-console
  console.log('[NOMO] 广告管理平台简洁模式已注入:', location.href);

  const KEY = 'adsSimpleMode';
  const URL_KEY = 'adsNavUrls';
  const NAV = 'ttam-navigator-portal-root';
  const COLOR = '#7c3aed';

  let simple = true;
  const urls = { billing: '', gmvmax: '' };
  let detachedNav = null;
  let detachedNext = null;
  let strippedOnce = false;
  let titleEl = null;
  let lastTitleScan = 0;

  /* ---------- 工具（穿透 Shadow DOM） ---------- */
  function* allElements(root) {
    for (const el of root.querySelectorAll('*')) {
      yield el;
      if (el.shadowRoot) yield* allElements(el.shadowRoot);
    }
  }

  function abs(href) {
    try {
      return new URL(href, location.href).href;
    } catch (e) {
      return '';
    }
  }

  // 官方左导航节点：可能是 id，也可能是自定义元素 <ttam-navigator-portal-root>
  function isNavRoot(el) {
    return el.id === NAV || String(el.tagName || '').toLowerCase() === NAV;
  }

  function findLink(el) {
    if (!el) return '';
    const chain = [el];
    if (el.closest) {
      const a = el.closest('a[href],[data-href],[to]');
      if (a) chain.unshift(a);
    }
    if (el.querySelector) {
      const a = el.querySelector('a[href],[data-href],[to]');
      if (a) chain.unshift(a);
    }
    for (const a of chain) {
      const href =
        (a.getAttribute && (a.getAttribute('href') || a.getAttribute('data-href') || a.getAttribute('to'))) || '';
      const full = abs(href);
      if (full) return full;
    }
    return '';
  }

  /* ---------- 删除导航前，留下「结算 / GMV Max」的跳转地址 ---------- */
  function captureNavUrls(root) {
    const found = { billing: '', gmvmax: '' };
    for (const el of allElements(root)) {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 30) continue;
      let hit = '';
      if (/gmv\s*max/i.test(text)) hit = 'gmvmax';
      else if (/^(结算|账单|付款|billing|payment)/i.test(text)) hit = 'billing';
      if (!hit || found[hit]) continue;
      const href = findLink(el);
      if (href) found[hit] = href;
    }
    let changed = false;
    for (const k of ['billing', 'gmvmax']) {
      if (found[k] && urls[k] !== found[k]) {
        urls[k] = found[k];
        changed = true;
      }
    }
    if (changed) {
      try {
        chrome.storage.local.set({ [URL_KEY]: { billing: urls.billing, gmvmax: urls.gmvmax } });
      } catch (e) {
        /* ignore */
      }
    }
  }

  /* ---------- 导航删除 / 恢复 ---------- */
  let lastScan = 0;
  function handleRoot(root) {
    captureNavUrls(root); // 删除前先把跳转地址留下
    detachedNav = root;
    detachedNext = root.nextSibling;
    root.remove();
    strippedOnce = true;
    // eslint-disable-next-line no-console
    console.log('[NOMO] 已隐藏官方导航，留下的地址:', JSON.stringify(urls));
  }

  function stripNav() {
    // 深扫兜底（新增节点监听是主路径）；深扫有成本，两次至少隔 1.5 秒
    const now = Date.now();
    if (now - lastScan < 1500) return;
    lastScan = now;
    for (const el of allElements(document.documentElement)) {
      if (isNavRoot(el)) handleRoot(el);
    }
  }

  function restoreNav() {
    // 官方已重建导航 → 丢掉留着的旧节点即可，避免双导航
    for (const el of allElements(document.documentElement)) {
      if (isNavRoot(el)) {
        detachedNav = null;
        detachedNext = null;
        return;
      }
    }
    if (detachedNav) {
      try {
        if (detachedNext && detachedNext.parentNode) {
          detachedNext.parentNode.insertBefore(detachedNav, detachedNext);
        } else {
          document.documentElement.appendChild(detachedNav);
        }
        detachedNav = null;
        detachedNext = null;
        return;
      } catch (e) {
        detachedNav = null;
        detachedNext = null;
      }
    }
    // 节点丢了 → 刷新页面让官方导航重建
    if (strippedOnce) location.reload();
  }

  /* ---------- UI：开关 + 快捷按钮 ---------- */
  function ensureCss() {
    if (document.getElementById('tts-simple-css')) return;
    const css = document.createElement('style');
    css.id = 'tts-simple-css';
    css.textContent = `
      #tts-simple-toggle {
        position: fixed; z-index: 2147483000; height: 24px; padding: 0 10px;
        border-radius: 12px; border: 0; background: ${COLOR}; color: #fff;
        font: 12px/24px -apple-system,"Microsoft YaHei",sans-serif;
        cursor: pointer; white-space: nowrap;
      }
      #tts-simple-toggle.off {
        background: rgba(255,255,255,.12); color: #fff;
        border: 1px solid rgba(255,255,255,.4);
      }
      #tts-simple-links {
        position: fixed; z-index: 2147483000;
        display: inline-flex; flex-direction: column; align-items: flex-start; gap: 10px;
      }
      /* 妙手快捷按钮同款 */
      .tts-nav-btn {
        box-sizing: border-box !important;
        height: 28px !important; min-height: 28px !important;
        padding: 0 12px !important; margin: 0 !important;
        display: inline-flex !important; align-items: center !important;
        justify-content: center !important; gap: 5px !important;
        border-radius: 4px !important;
        font: 12px/1 -apple-system, "Microsoft YaHei", sans-serif !important;
        cursor: pointer !important; flex: 0 0 auto !important;
        vertical-align: middle !important; white-space: nowrap !important;
      }
      .tts-nav-btn svg {
        width: 13px; height: 13px; display: block; flex: none;
      }
      .tts-nav-btn--primary {
        color: #fff !important; background: ${COLOR} !important;
        border: 1px solid ${COLOR} !important;
      }
      .tts-nav-btn--primary:hover {
        background: #8b5cf6 !important; border-color: #8b5cf6 !important;
      }
      .tts-nav-btn:disabled {
        color: #b6adc9 !important; background: #fafafa !important;
        border-color: #eee !important; cursor: not-allowed !important;
      }
    `;
    document.documentElement.appendChild(css);
  }

  function ensureToggle() {
    let btn = document.getElementById('tts-simple-toggle');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'tts-simple-toggle';
      btn.type = 'button';
      btn.addEventListener('click', () => setMode(!simple));
      document.documentElement.appendChild(btn);
    }
    btn.textContent = simple ? '简洁模式' : '默认模式';
    btn.classList.toggle('off', !simple);
    return btn;
  }

  function ensureLinks() {
    let box = document.getElementById('tts-simple-links');
    if (!box) {
      const iconBilling =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M2.5 10h19"/><path d="M16.5 14.5h2"/></svg>';
      const iconGmv =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-5 4 3 6-7"/><path d="M15 8h4v4"/></svg>';
      box = document.createElement('div');
      box.id = 'tts-simple-links';
      box.innerHTML =
        `<button type="button" class="tts-nav-btn tts-nav-btn--primary" data-k="billing">${iconBilling}<span>结算</span></button>` +
        `<button type="button" class="tts-nav-btn tts-nav-btn--primary" data-k="gmvmax">${iconGmv}<span>GMV Max</span></button>`;
      document.documentElement.appendChild(box);
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-k]');
        if (!b) return;
        jump(b.dataset.k);
      });
    }
    for (const b of box.querySelectorAll('button')) {
      const url = urls[b.dataset.k] || '';
      b.disabled = !url;
      b.title = url
        ? `跳转${b.dataset.k === 'billing' ? '结算' : 'GMV Max'}：${url}`
        : '暂未从官方导航取到地址，刷新页面后自动补上';
    }
    return box;
  }

  // 官方导航链接只有裸路由，账号参数（aaidvid / bc_id / oec_seller_id…）是 SPA 跳转时拼的，
  // 直接跳裸路由会失败——把当前地址栏参数合并进目标地址（目标自带的参数优先）
  function jump(key) {
    const raw = urls[key];
    if (!raw) return;
    let href = raw;
    try {
      const target = new URL(raw, location.href);
      const cur = new URLSearchParams(location.search);
      cur.forEach((v, k) => {
        if (!target.searchParams.has(k)) target.searchParams.append(k, v);
      });
      href = target.href;
    } catch (e) {
      /* 保持 raw */
    }
    location.assign(href);
  }

  /* ---------- 顶部标题定位（开关放「广告管理平台」六字旁，快捷按钮放左上空位） ---------- */
  function findTitle() {
    if (titleEl && titleEl.isConnected) return titleEl;
    // 没找到时全扫有成本，两次至少隔 1.5 秒
    const now = Date.now();
    if (now - lastTitleScan < 1500) return null;
    lastTitleScan = now;
    titleEl = null;
    let leaf = null;
    let smallest = null;
    let smallestArea = Infinity;
    for (const el of allElements(document.body)) {
      const t = (el.textContent || '').trim();
      if (!t.includes('广告管理平台') || t.length > 30) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.top > 120) continue;
      if (!el.children.length) {
        leaf = el;
        break;
      }
      const area = r.width * r.height;
      if (area < smallestArea) {
        smallestArea = area;
        smallest = el;
      }
    }
    titleEl = leaf || smallest;
    return titleEl;
  }

  function place() {
    const toggle = document.getElementById('tts-simple-toggle');
    const box = document.getElementById('tts-simple-links');
    const t = findTitle();
    if (t) {
      const r = t.getBoundingClientRect();
      // 开关：六字右侧、垂直居中
      if (toggle) {
        toggle.style.left = `${Math.round(r.right + 10)}px`;
        toggle.style.top = `${Math.round(r.top + r.height / 2 - 12)}px`;
      }
      // 快捷按钮：左上空位（顶部黑栏下方）
      if (box) {
        let bottom = r.bottom + 16;
        for (let el = t; el && el !== document.body; el = el.parentElement) {
          const er = el.getBoundingClientRect();
          if (er.top < 4 && er.height >= 40) {
            bottom = er.bottom + 12;
            break;
          }
        }
        box.style.top = `${Math.round(bottom)}px`;
        box.style.left = '12px';
      }
    } else if (!toggle || !toggle.style.left) {
      // 找不到标题且此前没定位过 → 兜底位置；定位过就保持原位，避免节流期间瞬移
      if (toggle) {
        toggle.style.left = '240px';
        toggle.style.top = '10px';
      }
      if (box) {
        box.style.top = '64px';
        box.style.left = '12px';
      }
    }
  }

  /* ---------- 主流程 ---------- */
  function apply() {
    ensureCss();
    ensureToggle();
    if (simple) {
      ensureLinks();
      stripNav();
      const box = document.getElementById('tts-simple-links');
      if (box) box.style.display = '';
    } else {
      const box = document.getElementById('tts-simple-links');
      if (box) box.style.display = 'none';
    }
    place();
  }

  function setMode(next) {
    simple = !!next;
    try {
      chrome.storage.local.set({ [KEY]: simple });
    } catch (e) {
      /* ignore */
    }
    if (simple) {
      apply();
    } else {
      const box = document.getElementById('tts-simple-links');
      if (box) box.style.display = 'none';
      restoreNav();
      place();
    }
  }

  // 默认开（只有显式存过 false 才是关）
  try {
    chrome.storage.local.get([KEY, URL_KEY], (r) => {
      if (r && r[KEY] === false) simple = false;
      if (r && r[URL_KEY]) Object.assign(urls, r[URL_KEY]);
      apply();
    });
  } catch (e) {
    apply();
  }

  let applyTimer = null;
  const scheduleApply = () => {
    if (applyTimer) return;
    applyTimer = setTimeout(() => {
      applyTimer = null;
      apply();
    }, 300);
  };

  // SPA 切换 / 官方导航重建都会换 DOM：新增节点里一出现导航就立刻删（不等轮询）
  try {
    new MutationObserver((muts) => {
      if (simple) {
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n.nodeType !== 1) continue;
            if (isNavRoot(n)) handleRoot(n);
            else if (n.querySelector) {
              const found = n.querySelector(`[id="${NAV}"], ${NAV}`);
              if (found) handleRoot(found);
            }
          }
        }
      }
      scheduleApply();
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {
    /* ignore */
  }
  window.addEventListener('popstate', scheduleApply);
  window.addEventListener('hashchange', scheduleApply);
  window.addEventListener('resize', scheduleApply);
  setInterval(scheduleApply, 2000);
})();
