// 样品页达人数据：MAIN world 代发接口请求（避开隔离世界的风控/跨域限制）
(() => {
  if (window.__ttsSampleMain) return;
  window.__ttsSampleMain = true;

  window.addEventListener('message', async (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d || d.__tts !== 'tts-sample-api') return;
    try {
      const r = await fetch(d.url, {
        method: d.method || 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: d.body == null ? undefined : JSON.stringify(d.body),
      });
      const j = await r.json();
      window.postMessage({ __tts: 'tts-sample-api-result', reqId: d.reqId, ok: true, json: j }, '*');
    } catch (e) {
      window.postMessage(
        { __tts: 'tts-sample-api-result', reqId: d.reqId, ok: false, error: String((e && e.message) || e) },
        '*'
      );
    }
  });
})();
