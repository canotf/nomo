// 广告后台账号采集：记录当前广告账号（adv_id / bc_id），供店铺识别与报表使用
// 来源优先级：GMV Max 的 localStorage → 页面请求 → TT4B 账号表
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
})();
