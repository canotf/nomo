// 桥接层（ISOLATED world）：把面单 base64 交给后台（后台内置 pdf-lib 标注）
(() => {
  // 版本标记写进 DOM，供后台判断页面里的钩子/桥接是否是最新的
  try {
    document.documentElement.setAttribute('data-tts-ext-ver', chrome.runtime.getManifest().version);
  } catch (e) {
    /* ignore */
  }
  if (window.__ttsBridge) return;
  window.__ttsBridge = true;

  // 打开妙手页面时把 ERP Cookie 交给中台（商品列表/店铺列表直连用）
  try {
    chrome.runtime.sendMessage({ type: 'erp-auth-push' }, () => void chrome.runtime.lastError);
  } catch (e) {
    /* ignore */
  }

  /* 妙手功能开关：写进 DOM 属性，MAIN world 的页面脚本直接读 */
  const DEFAULT_FEATURES = { annotate: true, applyAll: true, moveBtn: true, idSearch: true };
  async function applyErpFeatures() {
    let f = DEFAULT_FEATURES;
    try {
      const { erpFeatures } = await chrome.storage.local.get('erpFeatures');
      f = Object.assign({}, DEFAULT_FEATURES, erpFeatures || {});
    } catch (e) {
      /* 读不到就按默认（全开） */
    }
    const el = document.documentElement;
    el.setAttribute('data-tts-annotate', f.annotate !== false ? '1' : '0');
    el.setAttribute('data-tts-apply-all', f.applyAll !== false ? '1' : '0');
    el.setAttribute('data-tts-move-btn', f.moveBtn !== false ? '1' : '0');
    el.setAttribute('data-tts-id-search', f.idSearch !== false ? '1' : '0');
  }
  applyErpFeatures();
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.erpFeatures) applyErpFeatures();
    });
  } catch (e) {
    /* ignore */
  }

  window.addEventListener('message', async (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d || d.__tts !== 'annotate-request') return;

    let resp = null;
    try {
      // MV3 后台 worker 偶发重启会丢一次消息，通道失败退避重试最多 3 次
      resp = await new Promise((resolve) => {
        let attempt = 0;
        const send = () => {
          attempt += 1;
          try {
            chrome.runtime.sendMessage({ type: 'annotate-pdf', pdfBase64: d.pdfBase64, markers: d.markers }, (r) => {
              const err = chrome.runtime.lastError ? chrome.runtime.lastError.message : null;
              if (!r && attempt < 3) {
                setTimeout(send, 400 * attempt);
                return;
              }
              resolve(r || { ok: false, error: err || 'NO_RESPONSE' });
            });
          } catch (e) {
            if (attempt < 3) {
              setTimeout(send, 400 * attempt);
              return;
            }
            resolve({ ok: false, error: String(e.message || e) });
          }
        };
        send();
      });
    } catch (e) {
      resp = { ok: false, error: String(e.message || e) };
    }

    const ok = !!(resp && resp.ok && resp.pdfBase64);
    window.postMessage(
      {
        __tts: 'annotate-result',
        id: d.id,
        ok,
        pdfBase64: ok ? resp.pdfBase64 : null,
        marked: resp && resp.marked,
        pages: resp && resp.pages,
        error: (resp && resp.error) || null,
      },
      '*'
    );
  });
})();
