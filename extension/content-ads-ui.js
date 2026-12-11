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
  const KEEP_RE = /(gmv[\s-]?max)|(\/i18n\/gmv-max)|(\/i18n\/billing)|账单|billing/i;
  const LABEL_RE =
    /^(Dashboard|仪表盘|Campaigns|广告计划|Tools|工具|Analytics|数据分析|Assets|资产|Custom reports|自定义报表|Billing|账单|Account settings|账号设置|GMV Max|More tools|更多工具|Events Manager|Catalog Manager|Creative Library|Audience|受众)$/i;

  let simple = true;

  const css = document.createElement('style');
  css.textContent = `
    #tts-mode-toggle {
      position: fixed; top: 8px; left: 210px; z-index: 2147483000;
      height: 24px; padding: 0 10px; border-radius: 12px; border: 1px solid #d9d9d9;
      background: #fff; color: #333; font: 12px/22px -apple-system,"Microsoft YaHei",sans-serif;
      cursor: pointer; box-shadow: 0 1px 3px rgba(0,0,0,.08);
    }
    #tts-mode-toggle:hover { border-color: #1677ff; color: #1677ff; }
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
    return el.closest('a, button, li, [role="menuitem"], [role="tab"]') || el;
  }

  function candidates() {
    const out = [];
    for (const el of document.querySelectorAll('a, button, [role="menuitem"], [role="tab"], span, div')) {
      const t = (el.innerText || '').trim();
      if (!t || t.length > 20) continue;
      if (!LABEL_RE.test(t)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 12) continue;
      // 只处理顶部导航条或左侧栏
      const inTop = r.y < 90 && r.x < window.innerWidth * 0.95;
      const inLeft = r.x < 90 && r.y > 60;
      if (!inTop && !inLeft) continue;
      const item = clickableOf(el);
      if (!out.includes(item)) out.push(item);
    }
    return out;
  }

  function apply() {
    const items = candidates();
    for (const it of items) it.classList.remove('tts-nav-hidden');
    if (!simple) return;

    for (const it of items) {
      const text = (it.innerText || '').trim();
      const href = (it.querySelector('a') && it.querySelector('a').getAttribute('href')) || (it.getAttribute && it.getAttribute('href')) || '';
      if (KEEP_RE.test(text) || KEEP_RE.test(href)) continue;
      it.classList.add('tts-nav-hidden');
    }
  }

  function setMode(next) {
    simple = !!next;
    if (!simple) {
      // 切回默认模式：先把状态落库，再刷新页面让平台自己重新渲染
      chrome.storage.local.set({ [KEY]: false }, () => setTimeout(() => location.reload(), 100));
      paint();
      return;
    }
    chrome.storage.local.set({ [KEY]: true });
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

  let timer = null;
  const reapply = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (!document.getElementById('tts-mode-toggle')) buildToggle();
      apply();
    }, 800);
  };
  window.addEventListener('popstate', reapply);
  setInterval(reapply, 2000);
})();
