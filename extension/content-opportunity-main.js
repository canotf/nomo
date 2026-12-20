// 商机中心表格视图：MAIN world 代发接口请求（避开隔离世界的风控/跨域限制）
// 与 content-sample-main.js 同模式；免签名即可调用，签名参数失败时由页面上下文兜底
(() => {
  if (window.__ttsOpportunityMain) return;
  window.__ttsOpportunityMain = true;

  window.addEventListener('message', async (ev) => {
    if (ev.source !== window) return;
    const d = ev.data;
    if (!d || d.__tts !== 'tts-opportunity-api') return;
    try {
      const r = await fetch(d.url, {
        method: d.method || 'POST',
        credentials: 'include',
        headers: Object.assign(
          { 'content-type': 'application/json', accept: 'application/json' },
          d.headers || {}
        ),
        body: d.body == null ? undefined : (typeof d.body === 'string' ? d.body : JSON.stringify(d.body)),
      });
      const text = await r.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch (e) {
        /* 非 JSON 原样带回 */
      }
      window.postMessage(
        { __tts: 'tts-opportunity-api-result', reqId: d.reqId, ok: r.ok, status: r.status, json, text: json ? undefined : text.slice(0, 500) },
        '*'
      );
    } catch (e) {
      window.postMessage(
        { __tts: 'tts-opportunity-api-result', reqId: d.reqId, ok: false, error: String((e && e.message) || e) },
        '*'
      );
    }
  });
})();
