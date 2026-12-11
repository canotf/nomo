// 在卖家后台页面内转发售后查询（同源请求，避开 CORS）
// 返回两个 tab 的售后 ID 列表
(() => {
  if (window.__ttsRelay) return;
  window.__ttsRelay = true;

  const TAB_MERCHANT = '800'; // 等待商家处理
  const TAB_PLATFORM = '900'; // 等待客户/TikTok 处理

  async function fetchIds(seller, tab) {
    const base = 'https://api16-normal-sg.tiktokshopglobalselling.com/api/v1/reverse';
    const qs = `locale=zh-CN&language=zh-CN&oec_seller_id=${seller}&aid=6556&app_name=i18n_ecom_shop`;
    const ids = [];
    const aliases = [];
    let total = 0;
    for (let page = 0; page < 10; page++) {
      const r = await fetch(`${base}/component/orders/list?${qs}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          search_condition: { tab: { str_value_list: [tab] } },
          pagination_type: 0,
          offset: page * 50,
          count: 50,
          component_version: 'hit_ui_opt',
        }),
      });
      const j = await r.json();
      if (!j || j.code !== 0) throw new Error('API_' + ((j && j.code) || 'ERR'));
      const d = j.data || {};
      total = Number(d.total || 0);
      const cards = d.cards || [];
      for (const c of cards) {
        const biz = c.biz_data || {};
        // 同一个订单在不同状态下可能只给 reverse_main_order_id 或 main_order_id，
        // 两个都当别名记录，避免状态变化后被当成「新售后」重复提醒
        const rev = biz.reverse_main_order_id ? String(biz.reverse_main_order_id) : '';
        const main = biz.main_order_id ? String(biz.main_order_id) : '';
        if (rev) aliases.push(rev);
        if (main) aliases.push(main);
        const id = rev || main;
        if (id) ids.push(id);
      }
      if (!cards.length || ids.length >= total) break;
    }
    return { ids: [...new Set(ids)], aliases: [...new Set(aliases)], total };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'returns-counts') return false;

    (async () => {
      try {
        const [merchant, platform] = await Promise.all([
          fetchIds(msg.seller, TAB_MERCHANT),
          fetchIds(msg.seller, TAB_PLATFORM),
        ]);
        sendResponse({ ok: true, merchant, platform });
      } catch (e) {
        sendResponse({ ok: false, error: String(e.message || e) });
      }
    })();

    return true;
  });
})();
