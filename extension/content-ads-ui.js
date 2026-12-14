// 广告后台「简洁模式」：直接隐藏原有导航里不需要的项，保留 GMV Max 和账单
// 兼容两种布局：左侧图标栏（旧版 Ads Manager）与顶部导航（新版）
(() => {
  if (window.__ttsAdsUi) return;
  window.__ttsAdsUi = true;

  /* 记录当前广告账号（adv_id / bc_id），供店铺识别与报表使用
     来源优先级：GMV Max 的 localStorage → 页面请求 → TT4B 账号表 */
  (function captureAdsIds() {
    if (window.__ttsAdsIds) return;
    window.__ttsAdsIds = true;
    let last = '';
    const save = (advId, bcId, sellerId) => {
      if (!advId) return;
      const sig = advId + '|' + bcId + '|' + (sellerId || '');
      if (sig === last) return;
      last = sig;
      try {
        chrome.storage.local.get('adsProfile', (r) => {
          const cur = (r && r.adsProfile) || {};
          if (cur.advId === advId && cur.bcId === bcId && (cur.sellerId || '') === (sellerId || '')) return;
          chrome.storage.local.set({
            adsProfile: { advId, bcId: bcId || '', sellerId: sellerId || '', at: Date.now() },
          });
        });
      } catch (e) {
        /* ignore */
      }
    };

    // 广告后台读 localStorage（首页不发带 bc_id 的请求，但这里一定有）
    const readGmv = () => {
      try {
        let adv = localStorage.getItem('gmv-max-adv_id') || '';
        let sellerId = '';
        let bcId = '';
        const m = /^(\d{8,})_(\d{8,})$/.exec(localStorage.getItem('gmv-max-shop_key') || '');
        if (m) {
          sellerId = m[1];
          bcId = m[2];
        }
        if (!adv) {
          const map = JSON.parse(localStorage.getItem('TT4B-AccountType') || '{}');
          const keys = Object.keys(map).filter((k) => /^\d{8,}$/.test(k));
          if (keys.length === 1) adv = keys[0];
        }
        if (adv) save(adv, bcId, sellerId);
      } catch (e) {
        /* ignore */
      }
    };
    readGmv();
    setInterval(readGmv, 5000);

    const scan = (s) => {
      if (!s) return;
      let text;
      try {
        text = decodeURIComponent(String(s));
      } catch (e) {
        text = String(s);
      }
      const adv = /(?:adv_id|aadvid|advertiser_id)["']?\s*[=:]\s*"?(\d{8,})/.exec(text);
      const bc = /(?:bc_id|bcId)["']?\s*[=:]\s*"?(\d{8,})/.exec(text);
      if (adv) save(adv[1], bc ? bc[1] : '');
    };
    const of = window.fetch;
    window.fetch = function (input, init) {
      try {
        scan(input && input.url ? input.url : input);
        if (init && init.body) scan(init.body);
      } catch (e) {
        /* ignore */
      }
      return of.apply(this, arguments);
    };
    const oo = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u) {
      try {
        scan(u);
      } catch (e) {
        /* ignore */
      }
      return oo.call(this, m, u);
    };
    const os = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (b) {
      try {
        scan(b);
      } catch (e) {
        /* ignore */
      }
      return os.call(this, b);
    };
  })();

  const KEY = 'adsSimpleMode';
  const KEEP_RE =
    /(gmv[\s-]?max)|(\/gmv-max)|(billing)|(\/billing)|(\/account\/payment)|(账单)|(结算)|(付款)|(dashboard)|(overview)|(概览)|(仪表盘)|(\bhome\b)|(\/i18n\/?$)/i;
  const NAV_LABEL_RE =
    /^(Dashboard|仪表盘|Campaigns|广告计划|Tools|工具|Analytics|数据分析|Assets|资产|Custom reports|自定义报表|Billing|账单|Account settings|账号设置|GMV Max|More tools|更多工具|Events Manager|事件管理工具|Creative Library|创意素材库|Catalog Manager|Audience|受众|概览|主页|Home)$/i;

  let simple = true;

  const css = document.createElement('style');
  css.textContent = `
    #tts-mode-toggle {
      position: fixed; top: 8px; left: 210px; z-index: 2147483000;
      height: 24px; padding: 0 10px; border-radius: 12px; border: 1px solid #e5e0f0;
      background: #fff; color: #4b4356; font: 12px/22px -apple-system,"Microsoft YaHei",sans-serif;
      cursor: pointer; box-shadow: 0 1px 3px rgba(0,0,0,.08);
    }
    #tts-mode-toggle:hover { border-color: #7c3aed; color: #7c3aed; }
    .tts-nav-hidden { display: none !important; }
  `;
  document.documentElement.appendChild(css);

  function buildToggle() {
    if (document.getElementById('tts-mode-toggle')) return;
    const btn = document.createElement('button');
    btn.id = 'tts-mode-toggle';
    btn.addEventListener('click', () => setMode(!simple));
    document.documentElement.appendChild(btn);
    paint();
  }

  function paint() {
    const btn = document.getElementById('tts-mode-toggle');
    if (btn) btn.textContent = simple ? '简洁模式' : '默认模式';
  }

  // 找到真正可点击的导航项
  function clickableOf(el) {
    return el.closest('a, button, li, [role="menuitem"], [role="tab"], [role="button"]') || el;
  }

  function navHref(el) {
    if (!el) return '';
    const a = el.closest ? el.closest('a[href]') : null;
    const inner = el.querySelector ? el.querySelector('a[href]') : null;
    return (
      (a && a.getAttribute('href')) ||
      (inner && inner.getAttribute('href')) ||
      (el.getAttribute && el.getAttribute('href')) ||
      ''
    );
  }

  function navLabel(el) {
    if (!el) return '';
    const a = el.closest ? el.closest('a[href]') : null;
    const inner = el.querySelector ? el.querySelector('a[href]') : null;
    return [
      el.innerText,
      el.textContent,
      el.getAttribute && el.getAttribute('aria-label'),
      el.getAttribute && el.getAttribute('title'),
      el.getAttribute && el.getAttribute('data-testid'),
      navHref(el),
      a && a.getAttribute('href'),
      inner && inner.getAttribute('href'),
    ]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function addCandidate(out, el) {
    if (!el || el.closest('#tts-mode-toggle')) return;
    if (!out.includes(el)) out.push(el);
  }

  function candidates() {
    const out = [];
    const visible = (el) => {
      if (el.classList && el.classList.contains('tts-nav-hidden')) return true;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 10 && r.height > 10 && cs.display !== 'none' && cs.visibility !== 'hidden';
    };
    const inNavArea = (r) => (r.left < 140 && r.top > 20) || r.top < 95;

    // 1) 可点击节点：左侧图标栏通常是 <a href> / button，文字可能被折叠掉
    for (const el of document.querySelectorAll(
      'a[href],button,[role="menuitem"],[role="tab"],[role="button"]'
    )) {
      if (!visible(el)) continue;
      const ours = el.classList.contains('tts-nav-hidden');
      const r = el.getBoundingClientRect();
      if (!ours && !inNavArea(r)) continue;
      const href = navHref(el);
      const text = (el.innerText || '').trim();
      const role = String(el.getAttribute('role') || '').toLowerCase();
      const hasIcon = !!(el.querySelector('svg') || el.querySelector('img'));
      const inLeft = r.left < 140 && r.top > 20;
      const looksNav =
        /\/i18n\//.test(href) ||
        /\/account\//.test(href) ||
        role === 'menuitem' ||
        role === 'tab' ||
        NAV_LABEL_RE.test(text) ||
        (inLeft && hasIcon && (href || el.getAttribute('aria-label') || el.getAttribute('title')));
      if (!looksNav) continue;
      addCandidate(out, clickableOf(el));
    }

    // 2) 顶部导航可能是 span/div 文本，没有 href
    for (const el of document.querySelectorAll('span,div')) {
      if (el.closest('#tts-mode-toggle')) continue;
      const text = (el.innerText || '').trim();
      if (!text || text.length > 20 || !NAV_LABEL_RE.test(text)) continue;
      if (!visible(el)) continue;
      const ours = el.classList.contains('tts-nav-hidden');
      const r = el.getBoundingClientRect();
      if (!ours && !inNavArea(r)) continue;
      addCandidate(out, clickableOf(el));
    }
    // 3) 左侧纯图标分组（例如「工具」分组）：图标 + 展开箭头，通常没有文字
    for (const el of document.querySelectorAll('div,button,a')) {
      if (el.closest('#tts-mode-toggle')) continue;
      if (!visible(el)) continue;
      const ours = el.classList.contains('tts-nav-hidden');
      const r = el.getBoundingClientRect();
      if (!ours && (r.left >= 90 || r.top <= 100)) continue;
      if (!(el.querySelector('svg') || el.querySelector('img'))) continue;
      if ((el.innerText || '').trim()) continue; // 有文字的交给前两步
      const item = clickableOf(el);
      if (!item) continue;
      // 不要误把整个侧栏容器当成一个分组
      if (item === el && el.querySelectorAll('a,button').length > 1) continue;
      addCandidate(out, item);
    }
    return out;
  }

  function apply() {
    const items = candidates();
    for (const it of items) it.classList.remove('tts-nav-hidden');
    if (!simple) return;

    for (const it of items) {
      const label = navLabel(it);
      if (KEEP_RE.test(label)) continue;
      it.classList.add('tts-nav-hidden');
    }
  }

  function setMode(next) {
    simple = !!next;
    try {
      chrome.storage.local.set({ [KEY]: simple });
    } catch (e) {
      /* ignore */
    }
    paint();
    apply();
  }

  try {
    chrome.storage.local.get(KEY, (r) => {
      if (r && r[KEY] === false) simple = false;
      buildToggle();
      apply();
    });
  } catch (e) {
    buildToggle();
    apply();
  }

  let applyTimer = null;
  const scheduleApply = () => {
    if (applyTimer) return;
    applyTimer = setTimeout(() => {
      applyTimer = null;
      if (!document.getElementById('tts-mode-toggle')) buildToggle();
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
  window.addEventListener('hashchange', scheduleApply);
  setInterval(scheduleApply, 2000);
})();
